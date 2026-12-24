const express = require('express');
const { ADMIN_EMAILS } = require('../lib/config');
const {
  getDynamicAdminEmails,
  isProtectedAdminEmail,
  isAdminUser,
  insertAuditLog
} = require('../middleware/auth');

const SYSTEM_OWNER = '__system__';
const SYSTEM_ADMINS_KIND = 'admins';
const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

function buildRoleList() {
  const envSet = new Set(ADMIN_EMAILS);
  const envAdmins = ADMIN_EMAILS.map(email => ({
    email,
    source: 'env',
    protected: true
  }));
  const dynamicAdmins = getDynamicAdminEmails()
    .filter(email => !envSet.has(email))
    .map(email => ({
      email,
      source: 'panel',
      protected: false
    }));
  return [...envAdmins, ...dynamicAdmins];
}

function createAdminsRouter(store, requireAuth) {
  const router = express.Router();

  router.get('/api/admin/roles', requireAuth, (req, res) => {
    if (!isAdminUser(req)) {
      return res.status(403).json({ success: false, error: 'Admin access required.' });
    }
    res.json({
      success: true,
      currentEmail: req.user.email.toLowerCase(),
      admins: buildRoleList()
    });
  });

  router.post('/api/admin/roles', requireAuth, async (req, res) => {
    if (!isAdminUser(req)) {
      return res.status(403).json({ success: false, error: 'Admin access required.' });
    }
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ success: false, error: 'Enter a valid email address.' });
    }
    if (isProtectedAdminEmail(email)) {
      return res.status(409).json({ success: false, error: 'This email is already an owner admin in ADMIN_EMAILS.' });
    }
    const current = getDynamicAdminEmails();
    if (current.includes(email)) {
      return res.status(409).json({ success: false, error: 'This email is already an admin.' });
    }
    const updated = [...current, email];
    store.write(SYSTEM_OWNER, SYSTEM_ADMINS_KIND, updated);
    await insertAuditLog(req, 'admin_added', `Granted admin access to ${email}`);
    res.json({ success: true, admins: buildRoleList() });
  });

  router.delete('/api/admin/roles/:email', requireAuth, async (req, res) => {
    if (!isAdminUser(req)) {
      return res.status(403).json({ success: false, error: 'Admin access required.' });
    }
    const email = decodeURIComponent(String(req.params.email || '')).trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ success: false, error: 'Email is required.' });
    }
    if (isProtectedAdminEmail(email)) {
      return res.status(400).json({ success: false, error: 'Owner admins configured in ADMIN_EMAILS cannot be removed here.' });
    }
    if (email === req.user.email.toLowerCase()) {
      return res.status(400).json({ success: false, error: 'You cannot revoke your own admin access.' });
    }
    const current = getDynamicAdminEmails();
    if (!current.includes(email)) {
      return res.status(404).json({ success: false, error: 'Admin email not found.' });
    }
    const updated = current.filter(item => item !== email);
    store.write(SYSTEM_OWNER, SYSTEM_ADMINS_KIND, updated);
    await insertAuditLog(req, 'admin_removed', `Revoked admin access from ${email}`);
    res.json({ success: true, admins: buildRoleList() });
  });

  return router;
}

module.exports = { createAdminsRouter, buildRoleList };
