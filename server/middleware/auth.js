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
    next();
  };
}

const SYSTEM_OWNER = '__system__';
const SYSTEM_ADMINS_KIND = 'admins';
let _authStore = null;

function attachAdminStore(store) {
  _authStore = store;
}

function getDynamicAdminEmails() {
  if (!_authStore) return [];
  const list = _authStore.read(SYSTEM_OWNER, SYSTEM_ADMINS_KIND);
  return Array.isArray(list)
    ? list.map(e => String(e || '').trim().toLowerCase()).filter(Boolean)
    : [];
}

function isProtectedAdminEmail(email) {
  return Boolean(email && ADMIN_EMAILS.includes(String(email).trim().toLowerCase()));
}

function isAdminEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return false;
  return ADMIN_EMAILS.includes(normalized) || getDynamicAdminEmails().includes(normalized);
}

function isAdminUser(req) {
  const email = req.user?.email?.toLowerCase();
  return Boolean(
    email &&
    req.user.email_confirmed_at &&
    (isAdminEmail(email) || req.user.app_metadata?.role === 'admin')
  );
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
  getDynamicAdminEmails,
  isProtectedAdminEmail,
  isAdminEmail,
  isAdminUser,
  lookupAuditProfile,
  fetchAuthOwnerDirectory,
  insertAuditLog
};
