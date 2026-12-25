const express = require('express');
const { ADMIN_EMAILS, SUPABASE_URL } = require('../lib/config');
const {
  serviceHeaders,
  getIamRoleMap,
  getDynamicAdminEmails,
  getUserRole,
  ASSIGNABLE_ROLES,
  isProtectedAdminEmail,
  isAdminUser,
  insertAuditLog
} = require('../middleware/auth');

const SYSTEM_OWNER = '__system__';
const SYSTEM_ADMINS_KIND = 'admins';
const SYSTEM_IAM_KIND = 'iam_roles';
const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

const ROLE_DEFS = [
  { id: 'owner', label: 'Owner', desc: 'Immutable server admin defined in ADMIN_EMAILS', perms: { members: true, campaigns: true, plans: true, ai: true, iam: true, support: true } },
  { id: 'admin', label: 'Admin', desc: 'Full workspace, plans, AI key, support & IAM control', perms: { members: true, campaigns: true, plans: true, ai: true, iam: true, support: true } },
  { id: 'manager', label: 'Manager', desc: 'Manage campaigns, templates, members & support tickets', perms: { members: true, campaigns: true, plans: false, ai: false, iam: false, support: true } },
  { id: 'viewer', label: 'Viewer', desc: 'Read-only access to oversight dashboards & logs', perms: { members: false, campaigns: false, plans: false, ai: false, iam: false, support: false } },
  { id: 'member', label: 'Member', desc: 'Standard user with private workspace only', perms: { members: false, campaigns: false, plans: false, ai: false, iam: false, support: false } }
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
  const map = { ...getIamRoleMap() };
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

async function buildIamDirectory() {
  const roleList = buildRoleList();
  const byEmail = new Map(roleList.map(r => [r.email, { ...r, name: r.email.split('@')[0], verified: true, lastSignIn: '' }]));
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
        lastSignIn: u.lastSignIn
      });
    }
  }
  const rank = { owner: 0, admin: 1, manager: 2, viewer: 3, member: 4 };
  return [...byEmail.values()].sort((a, b) => (rank[a.role] ?? 9) - (rank[b.role] ?? 9) || a.email.localeCompare(b.email));
}

function createAdminsRouter(store, requireAuth) {
  const router = express.Router();

  router.get('/api/admin/roles', requireAuth, async (req, res) => {
    if (!isAdminUser(req)) {
      return res.status(403).json({ success: false, error: 'Admin access required.' });
    }
    const members = await buildIamDirectory();
    res.json({
      success: true,
      currentEmail: req.user.email.toLowerCase(),
      roles: ROLE_DEFS,
      admins: buildRoleList(),
      members
    });
  });

  router.post('/api/admin/roles', requireAuth, async (req, res) => {
    if (!isAdminUser(req)) {
      return res.status(403).json({ success: false, error: 'Admin access required.' });
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    const role = String(req.body?.role || 'admin').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ success: false, error: 'Enter a valid email address.' });
    }
    if (!ASSIGNABLE_ROLES.has(role)) {
      return res.status(400).json({ success: false, error: 'Role must be admin, manager, or viewer.' });
    }
    if (isProtectedAdminEmail(email)) {
      return res.status(409).json({ success: false, error: 'This email is already an owner admin in ADMIN_EMAILS.' });
    }
    const next = mergedRoleMap();
    next[email] = role;
    saveIamState(store, next);
    await insertAuditLog(req, 'iam_role_assigned', `Assigned ${role.toUpperCase()} role to ${email}`);
    res.json({ success: true, admins: buildRoleList(), members: await buildIamDirectory() });
  });

  router.patch('/api/admin/roles/:email', requireAuth, async (req, res) => {
    if (!isAdminUser(req)) {
      return res.status(403).json({ success: false, error: 'Admin access required.' });
    }
    const email = decodeURIComponent(String(req.params.email || '')).trim().toLowerCase();
    const role = String(req.body?.role || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) return res.status(400).json({ success: false, error: 'Invalid email.' });
    if (isProtectedAdminEmail(email)) return res.status(400).json({ success: false, error: 'Owner roles cannot be changed here.' });
    if (email === req.user.email.toLowerCase() && role !== 'admin') {
      return res.status(400).json({ success: false, error: 'You cannot downgrade your own admin role.' });
    }
    const next = mergedRoleMap();
    if (role === 'member') {
      delete next[email];
    } else if (ASSIGNABLE_ROLES.has(role)) {
      next[email] = role;
    } else {
      return res.status(400).json({ success: false, error: 'Invalid role.' });
    }
    saveIamState(store, next);
    await insertAuditLog(req, 'iam_role_updated', `Changed ${email} role to ${role.toUpperCase()}`);
    res.json({ success: true, admins: buildRoleList(), members: await buildIamDirectory() });
  });

  router.delete('/api/admin/roles/:email', requireAuth, async (req, res) => {
    if (!isAdminUser(req)) {
      return res.status(403).json({ success: false, error: 'Admin access required.' });
    }
    const email = decodeURIComponent(String(req.params.email || '')).trim().toLowerCase();
    if (!email) return res.status(400).json({ success: false, error: 'Email is required.' });
    if (isProtectedAdminEmail(email)) {
      return res.status(400).json({ success: false, error: 'Owner admins configured in ADMIN_EMAILS cannot be removed here.' });
    }
    if (email === req.user.email.toLowerCase()) {
      return res.status(400).json({ success: false, error: 'You cannot revoke your own admin access.' });
    }
    const next = mergedRoleMap();
    if (!next[email]) return res.status(404).json({ success: false, error: 'Role assignment not found.' });
    delete next[email];
    saveIamState(store, next);
    await insertAuditLog(req, 'admin_removed', `Revoked elevated role from ${email}`);
    res.json({ success: true, admins: buildRoleList(), members: await buildIamDirectory() });
  });

  return router;
}

module.exports = { createAdminsRouter, buildRoleList };
