const express = require('express');
const { randomUUID } = require('node:crypto');
const { ADMIN_EMAILS, SUPABASE_URL } = require('../lib/config');
const { getPage, pageArray } = require('../lib/pagination');
const {
  serviceHeaders,
  getIamRoleMap,
  getDynamicAdminEmails,
  getUserRole,
  ASSIGNABLE_ROLES,
  CAMPAIGN_MANAGER_KIND,
  isProtectedAdminEmail,
  isOwnerUser,
  isAdminUser,
  getAllCampaignManagerGrants,
  getCampaignManagerGrantsForUser,
  insertAuditLog
} = require('../middleware/auth');

const SYSTEM_OWNER = '__system__';
const SYSTEM_ADMINS_KIND = 'admins';
const SYSTEM_IAM_KIND = 'iam_roles';
const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

const ROLE_DEFS = [
  {
    id: 'owner',
    label: 'Owner',
    desc: 'Immutable server owner (ADMIN_EMAILS). Full Admin Panel access & sole role editor.',
    perms: { ownWorkspace: true, managedCampaigns: true, adminPanel: true, changeRoles: true }
  },
  {
    id: 'admin',
    label: 'Admin',
    desc: 'Full Admin Panel access. Can view IAM & campaigns, but cannot change global roles.',
    perms: { ownWorkspace: true, managedCampaigns: true, adminPanel: true, changeRoles: false }
  },
  {
    id: 'manager',
    label: 'Manager',
    desc: 'Per-campaign role added by a User. Can manage assigned campaigns without Admin Panel access.',
    perms: { ownWorkspace: true, managedCampaigns: true, adminPanel: false, changeRoles: false }
  },
  {
    id: 'user',
    label: 'User',
    desc: 'Standard account. Manages only their own workspace & can add/remove Managers on their campaigns.',
    perms: { ownWorkspace: true, managedCampaigns: false, adminPanel: false, changeRoles: false }
  }
];

async function fetchAuthUsers() {
  const users = [];
  try {
    let page = 1;
    while (page <= 5) {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=${page}&per_page=200`, {
        headers: serviceHeaders()
      });
      if (!res.ok) break;
      const body = await res.json();
      const batch = Array.isArray(body?.users) ? body.users : [];
      for (const u of batch) {
        const email = String(u?.email || '').trim().toLowerCase();
        if (!email) continue;
        users.push({
          email,
          name: String(u.user_metadata?.full_name || u.user_metadata?.name || email.split('@')[0]).trim(),
          verified: Boolean(u.email_confirmed_at),
          lastSignIn: u.last_sign_in_at || '',
          createdAt: u.created_at || ''
        });
      }
      if (batch.length < 200) break;
      page++;
    }
  } catch { /* fallback to configured roles only */ }
  return users;
}

function saveIamState(store, nextMap) {
  store.write(SYSTEM_OWNER, SYSTEM_IAM_KIND, nextMap);
  const adminEmails = Object.entries(nextMap)
    .filter(([, role]) => role === 'admin')
    .map(([email]) => email);
  store.write(SYSTEM_OWNER, SYSTEM_ADMINS_KIND, adminEmails);
}

function mergedRoleMap() {
  const map = {};
  for (const [k, v] of Object.entries(getIamRoleMap())) {
    if (v === 'admin' && !isProtectedAdminEmail(k)) map[k] = 'admin';
  }
  for (const email of getDynamicAdminEmails()) {
    if (!map[email] && !isProtectedAdminEmail(email)) map[email] = 'admin';
  }
  return map;
}

function buildRoleList() {
  const envSet = new Set(ADMIN_EMAILS);
  const envAdmins = ADMIN_EMAILS.map(email => ({
    email,
    role: 'owner',
    source: 'env',
    protected: true
  }));
  const dynamic = Object.entries(mergedRoleMap())
    .filter(([email]) => !envSet.has(email))
    .map(([email, role]) => ({
      email,
      role,
      source: 'panel',
      protected: false
    }));
  return [...envAdmins, ...dynamic];
}

function countGrantsByEmail(grants) {
  const counts = {};
  for (const g of grants) {
    const email = String(g.managerEmail || '').trim().toLowerCase();
    if (!email) continue;
    counts[email] = (counts[email] || 0) + 1;
  }
  return counts;
}

async function buildIamDirectory() {
  const roleList = buildRoleList();
  const managerGrants = getAllCampaignManagerGrants()
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const grantCounts = countGrantsByEmail(managerGrants);

  const byEmail = new Map(roleList.map(r => [r.email, {
    ...r,
    name: r.email.split('@')[0],
    verified: true,
    lastSignIn: '',
    managedCampaignCount: grantCounts[r.email] || 0
  }]));

  const authUsers = await fetchAuthUsers();
  for (const u of authUsers) {
    const existing = byEmail.get(u.email);
    if (existing) {
      existing.name = u.name || existing.name;
      existing.verified = u.verified;
      existing.lastSignIn = u.lastSignIn;
    } else {
      byEmail.set(u.email, {
        email: u.email,
        name: u.name,
        role: getUserRole(u.email),
        source: 'auth',
        protected: false,
        verified: u.verified,
        lastSignIn: u.lastSignIn,
        managedCampaignCount: grantCounts[u.email] || 0
      });
    }
  }

  const rank = { owner: 0, admin: 1, user: 2 };
  const members = [...byEmail.values()].sort(
    (a, b) => (rank[a.role] ?? 9) - (rank[b.role] ?? 9) || a.email.localeCompare(b.email)
  );
  return { members, managerGrants };
}

function createAdminsRouter(store, requireAuth) {
  const router = express.Router();

  // ── GLOBAL IAM (OWNER + ADMIN can view; ONLY OWNER can change roles) ──
  router.get('/api/admin/roles', requireAuth, async (req, res) => {
    if (!isAdminUser(req)) {
      return res.status(403).json({ success: false, error: 'Admin access required.' });
    }
    const { members, managerGrants } = await buildIamDirectory();
    const page = getPage(req);
    const pagedMembers = pageArray(members, page);
    const pagedGrants = pageArray(managerGrants, page);
    const currentEmail = req.user.email.toLowerCase();
    res.json({
      success: true,
      currentEmail,
      currentRole: getUserRole(currentEmail),
      canEditRoles: isOwnerUser(req),
      roles: ROLE_DEFS,
      admins: buildRoleList(),
      members: pagedMembers.data,
      managerGrants: pagedGrants.data,
      pagination: { members: pagedMembers.pagination, managerGrants: pagedGrants.pagination }
    });
  });

  router.post('/api/admin/roles', requireAuth, async (req, res) => {
    if (!isOwnerUser(req)) {
      return res.status(403).json({ success: false, error: 'Only Owners can assign or change global IAM roles.' });
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    const role = String(req.body?.role || 'admin').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ success: false, error: 'Enter a valid email address.' });
    }
    if (!ASSIGNABLE_ROLES.has(role)) {
      return res.status(400).json({ success: false, error: 'Only Admin can be assigned globally. Managers are added per campaign by each user.' });
    }
    if (isProtectedAdminEmail(email)) {
      return res.status(409).json({ success: false, error: 'This email is already an Owner in ADMIN_EMAILS.' });
    }
    const next = mergedRoleMap();
    next[email] = 'admin';
    saveIamState(store, next);
    await insertAuditLog(req, 'iam_role_assigned', `Assigned ADMIN role to ${email}`);
    const { members, managerGrants } = await buildIamDirectory();
    res.json({ success: true, canEditRoles: true, admins: buildRoleList(), members, managerGrants });
  });

  router.patch('/api/admin/roles/:email', requireAuth, async (req, res) => {
    if (!isOwnerUser(req)) {
      return res.status(403).json({ success: false, error: 'Only Owners can change global IAM roles.' });
    }
    const email = decodeURIComponent(String(req.params.email || '')).trim().toLowerCase();
    const role = String(req.body?.role || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return res.status(400).json({ success: false, error: 'Invalid email.' });
    if (isProtectedAdminEmail(email)) {
      return res.status(400).json({ success: false, error: 'Owner roles cannot be changed here.' });
    }
    const next = mergedRoleMap();
    if (role === 'user') {
      delete next[email];
    } else if (role === 'admin') {
      next[email] = 'admin';
    } else {
      return res.status(400).json({ success: false, error: 'Global role must be Admin or User. Add Managers per campaign.' });
    }
    saveIamState(store, next);
    await insertAuditLog(req, 'iam_role_updated', `Changed ${email} global role to ${role.toUpperCase()}`);
    const { members, managerGrants } = await buildIamDirectory();
    res.json({ success: true, canEditRoles: true, admins: buildRoleList(), members, managerGrants });
  });

  router.delete('/api/admin/roles/:email', requireAuth, async (req, res) => {
    if (!isOwnerUser(req)) {
      return res.status(403).json({ success: false, error: 'Only Owners can revoke global IAM roles.' });
    }
    const email = decodeURIComponent(String(req.params.email || '')).trim().toLowerCase();
    if (!email) return res.status(400).json({ success: false, error: 'Email is required.' });
    if (isProtectedAdminEmail(email)) {
      return res.status(400).json({ success: false, error: 'Owner roles configured in ADMIN_EMAILS cannot be removed here.' });
    }
    const next = mergedRoleMap();
    if (!next[email]) return res.status(404).json({ success: false, error: 'Admin assignment not found.' });
    delete next[email];
    saveIamState(store, next);
    await insertAuditLog(req, 'admin_removed', `Revoked Admin role from ${email}`);
    const { members, managerGrants } = await buildIamDirectory();
    res.json({ success: true, canEditRoles: true, admins: buildRoleList(), members, managerGrants });
  });

  // ── PER-USER / PER-CAMPAIGN MANAGER DELEGATIONS ────────────────────────
  router.get('/api/managers', requireAuth, (req, res) => {
    const page = getPage(req);
    const mine = store.itemsPage(req.user.id, CAMPAIGN_MANAGER_KIND, page.limit, page.offset, 'createdAt', true);
    const managed = getCampaignManagerGrantsForUser(req.user.email)
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const managedByMe = pageArray(managed, page);
    res.json({ success: true, myGrants: mine.data, managedByMe: managedByMe.data,
      pagination: { myGrants: { total: mine.total, limit: page.limit, offset: page.offset, hasMore: page.offset + mine.data.length < mine.total, nextOffset: page.offset + mine.data.length < mine.total ? page.offset + page.limit : null }, managedByMe: managedByMe.pagination } });
  });

  router.post('/api/managers', requireAuth, async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const scope = req.body?.scope === 'all' ? 'all' : 'campaign';
    const campaignId = scope === 'campaign' ? String(req.body?.campaignId || '').trim().slice(0, 120) : '';
    const campaignName = scope === 'campaign' ? String(req.body?.campaignName || campaignId || 'Campaign').trim().slice(0, 120) : 'All my campaigns';

    if (!req.user.email_confirmed_at) {
      return res.status(403).json({ success: false, error: 'Verify your email before adding campaign managers.' });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ success: false, error: 'Enter a valid manager email address.' });
    }
    if (email === req.user.email.toLowerCase()) {
      return res.status(400).json({ success: false, error: 'You already own your campaigns.' });
    }
    if (scope === 'campaign' && !campaignId) {
      return res.status(400).json({ success: false, error: 'Select a campaign or choose All my campaigns.' });
    }

    const existing = store.items(req.user.id, CAMPAIGN_MANAGER_KIND);
    const duplicate = existing.find(g =>
      g.managerEmail === email &&
      g.scope === scope &&
      (scope === 'all' || g.campaignId === campaignId)
    );
    if (duplicate) {
      return res.status(409).json({ success: false, error: `${email} is already a manager for this scope.` });
    }

    const id = randomUUID();
    const ownerName = String(
      req.user.user_metadata?.full_name ||
      req.user.user_metadata?.name ||
      req.user.email.split('@')[0]
    ).trim();

    const grant = {
      id,
      ownerId: req.user.id,
      ownerEmail: req.user.email.toLowerCase(),
      ownerName,
      managerEmail: email,
      scope,
      campaignId,
      campaignName,
      createdAt: new Date().toISOString()
    };
    store.write(req.user.id, CAMPAIGN_MANAGER_KIND, grant, id);
    await insertAuditLog(req, 'manager_added', `Added ${email} as Manager for ${scope === 'all' ? 'all campaigns' : `campaign "${campaignName}"`}`);
    res.json({ success: true, grant });
  });

  router.delete('/api/managers/:id', requireAuth, async (req, res) => {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ success: false, error: 'Grant ID is required.' });

    // Owner can remove any grant globally by passing ?ownerId=<id>
    const ownerTarget = req.query.ownerId && isOwnerUser(req)
      ? String(req.query.ownerId).trim()
      : req.user.id;

    const existing = store.read(ownerTarget, CAMPAIGN_MANAGER_KIND, id);
    if (!existing) {
      return res.status(404).json({ success: false, error: 'Manager assignment not found.' });
    }
    store.removeItem(ownerTarget, CAMPAIGN_MANAGER_KIND, id);
    await insertAuditLog(req, 'manager_removed', `Removed ${existing.managerEmail} as Manager from ${existing.scope === 'all' ? 'all campaigns' : `campaign "${existing.campaignName}"`}`);
    res.json({ success: true });
  });

  router.post('/api/managers/:id/leave', requireAuth, async (req, res) => {
    const id = String(req.params.id || '').trim();
    const grant = getCampaignManagerGrantsForUser(req.user.email).find(g => g.id === id);
    if (!grant) {
      return res.status(404).json({ success: false, error: 'Manager assignment not found.' });
    }
    store.removeItem(grant.ownerId, CAMPAIGN_MANAGER_KIND, id);
    await insertAuditLog(req, 'manager_left', `Left Manager role for ${grant.ownerEmail} (${grant.scope === 'all' ? 'all campaigns' : grant.campaignName})`);
    res.json({ success: true });
  });

  return router;
}

module.exports = { createAdminsRouter, buildRoleList, ROLE_DEFS };
