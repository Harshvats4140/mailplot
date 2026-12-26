const {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY,
  ADMIN_EMAILS
} = require('../lib/config');

function serviceHeaders(extra = {}) {
  return {
    apikey: SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    ...extra
  };
}

function getSupabaseHeaders(req) {
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];
  if (authHeader) {
    return {
      apikey: SUPABASE_ANON_KEY,
      Authorization: authHeader
    };
  }
  return serviceHeaders();
}

async function authenticateUser(req) {
  const authHeader = req.headers['authorization'] || req.headers['Authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  try {
    const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: authHeader
      }
    });
    if (!response.ok) return null;
    return await response.json();
  } catch (e) {
    console.error('Error authenticating user:', e.message);
    return null;
  }
}

function createRequireAuth(store) {
  return async function requireAuth(req, res, next) {
    const user = await authenticateUser(req);
    if (!user?.id || !user?.email) {
      return res.status(401).json({
        success: false,
        error: 'Unauthorized. Valid authentication session required.'
      });
    }
    store.identify(user);
    req.user = user;
    try {
      const { maybeSendWelcomeEmail } = require('../lib/welcomeEmail');
      maybeSendWelcomeEmail(store, user);
    } catch { /* non-blocking */ }
    next();
  };
}

const SYSTEM_OWNER = '__system__';
const SYSTEM_ADMINS_KIND = 'admins';
const SYSTEM_IAM_KIND = 'iam_roles';
const CAMPAIGN_MANAGER_KIND = 'campaign_manager';
let _authStore = null;

// Global hierarchy: owner (env ADMIN_EMAILS) > admin (assigned by owner) > user (default).
// 'manager' is a delegated per-campaign/per-workspace role, never a global Admin Panel role.
const ROLE_LEVEL = { user: 0, manager: 1, admin: 2, owner: 3 };
const ASSIGNABLE_ROLES = new Set(['admin']);

function attachAdminStore(store) {
  _authStore = store;
}

function getIamRoleMap() {
  if (!_authStore) return {};
  const map = _authStore.read(SYSTEM_OWNER, SYSTEM_IAM_KIND);
  if (map && typeof map === 'object' && !Array.isArray(map)) {
    const out = {};
    for (const [k, v] of Object.entries(map)) {
      const email = String(k || '').trim().toLowerCase();
      const role = String(v || '').trim().toLowerCase();
      if (email && ASSIGNABLE_ROLES.has(role)) out[email] = role;
    }
    return out;
  }
  return {};
}

function getDynamicAdminEmails() {
  if (!_authStore) return [];
  const legacyList = _authStore.read(SYSTEM_OWNER, SYSTEM_ADMINS_KIND);
  const fromLegacy = Array.isArray(legacyList)
    ? legacyList.map(e => String(e || '').trim().toLowerCase()).filter(Boolean)
    : [];
  const fromIam = Object.entries(getIamRoleMap())
    .filter(([, role]) => role === 'admin')
    .map(([email]) => email);
  return [...new Set([...fromLegacy, ...fromIam])];
}

function getUserRole(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return 'user';
  if (ADMIN_EMAILS.includes(normalized)) return 'owner';
  const iamRole = getIamRoleMap()[normalized];
  if (iamRole === 'admin') return 'admin';
  if (getDynamicAdminEmails().includes(normalized)) return 'admin';
  return 'user';
}

function hasRole(req, minRole = 'admin') {
  const email = req.user?.email?.toLowerCase();
  if (!email || !req.user.email_confirmed_at) return false;
  if (req.user.app_metadata?.role === 'admin' && (ROLE_LEVEL[minRole] ?? 99) <= ROLE_LEVEL.admin) return true;
  const role = getUserRole(email);
  return (ROLE_LEVEL[role] ?? 0) >= (ROLE_LEVEL[minRole] ?? 99);
}

function isProtectedAdminEmail(email) {
  return Boolean(email && ADMIN_EMAILS.includes(String(email).trim().toLowerCase()));
}

function isOwnerEmail(email) {
  return isProtectedAdminEmail(email);
}

function isOwnerUser(req) {
  const email = req.user?.email?.toLowerCase();
  return Boolean(email && req.user.email_confirmed_at && isProtectedAdminEmail(email));
}

function isAdminEmail(email) {
  return ['owner', 'admin'].includes(getUserRole(email));
}

function isAdminUser(req) {
  return hasRole(req, 'admin');
}

function getAllCampaignManagerGrants() {
  if (!_authStore) return [];
  return _authStore.items(null, CAMPAIGN_MANAGER_KIND);
}

function getCampaignManagerGrantsForUser(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return [];
  return getAllCampaignManagerGrants().filter(
    g => String(g.managerEmail || '').trim().toLowerCase() === normalized
  );
}

function isManagerForCampaign(req, ownerId, campaignId = '') {
  const email = req.user?.email?.toLowerCase();
  if (!email || !req.user.email_confirmed_at || !ownerId) return false;
  return getCampaignManagerGrantsForUser(email).some(g => {
    if (g.ownerId !== ownerId) return false;
    if (g.scope === 'all') return true;
    return Boolean(campaignId && g.scope === 'campaign' && g.campaignId === campaignId);
  });
}

async function lookupAuditProfile(user) {
  let userName = user.email.split('@')[0];
  let userRole = 'user';
  const usersResponse = await fetch(
    `${SUPABASE_URL}/rest/v1/users?email=eq.${encodeURIComponent(user.email)}&select=name,role`,
    { headers: serviceHeaders() }
  );
  if (usersResponse.ok) {
    const users = await usersResponse.json();
    if (Array.isArray(users) && users.length > 0) {
      userName = users[0].name || userName;
      userRole = users[0].role || userRole;
    }
  }
  return { userName, userRole };
}

const OWNER_CACHE_TTL_MS = 5 * 60 * 1000;
let _authDirCache = { byEmail: {}, byId: {}, expiresAt: 0 };

async function fetchAuthOwnerDirectory() {
  if (_authDirCache.expiresAt > Date.now()) {
    return { byEmail: _authDirCache.byEmail, byId: _authDirCache.byId };
  }
  const byEmail = {};
  const byId = {};
  try {
    let page = 1;
    while (page <= 10) {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=${page}&per_page=200`, {
        headers: serviceHeaders()
      });
      if (!res.ok) break;
      const body = await res.json();
      const users = Array.isArray(body?.users) ? body.users : [];
      for (const u of users) {
        const email = String(u?.email || '').trim().toLowerCase();
        const id = String(u?.id || '').trim();
        const name = String(
          u?.user_metadata?.full_name ||
          u?.user_metadata?.name ||
          (email ? email.split('@')[0] : '')
        ).trim();
        if (email && name) byEmail[email] = name;
        if (id) byId[id] = { email, name: name || email || 'Unknown' };
      }
      if (users.length < 200) break;
      page++;
    }
  } catch (err) {
    console.warn('Could not load Supabase auth owner directory:', err.message);
  }
  _authDirCache = { byEmail, byId, expiresAt: Date.now() + OWNER_CACHE_TTL_MS };
  return { byEmail, byId };
}

async function insertAuditLog(req, actionType, details) {
  try {
    const user = req.user;
    if (!user) return;
    const { userName, userRole } = await lookupAuditProfile(user);
    const payload = {
      userId: user.id,
      userName,
      userRole,
      actionType: actionType || 'info',
      details: details || '',
      timestamp: new Date().toISOString()
    };
    await fetch(`${SUPABASE_URL}/rest/v1/auditlogs`, {
      method: 'POST',
      headers: serviceHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload)
    });
  } catch (e) {
    console.error('Error inserting audit log:', e.message);
  }
}

module.exports = {
  serviceHeaders,
  getSupabaseHeaders,
  authenticateUser,
  createRequireAuth,
  attachAdminStore,
  getIamRoleMap,
  getDynamicAdminEmails,
  getUserRole,
  hasRole,
  ASSIGNABLE_ROLES,
  isProtectedAdminEmail,
  isOwnerEmail,
  isOwnerUser,
  isAdminEmail,
  isAdminUser,
  CAMPAIGN_MANAGER_KIND,
  getAllCampaignManagerGrants,
  getCampaignManagerGrantsForUser,
  isManagerForCampaign,
  lookupAuditProfile,
  fetchAuthOwnerDirectory,
  insertAuditLog
};
