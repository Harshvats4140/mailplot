const express = require('express');
const { SUPABASE_URL } = require('../lib/config');
const {
  serviceHeaders,
  isAdminUser,
  isAdminEmail,
  insertAuditLog
} = require('../middleware/auth');

const OWNER_CACHE_TTL_MS = 5 * 60 * 1000;
let _ownerNameCache = { map: {}, expiresAt: 0 };

async function fetchAuthOwnerNames() {
  if (_ownerNameCache.expiresAt > Date.now()) return _ownerNameCache.map;
  const map = {};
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
        if (!email) continue;
        const name = String(u.user_metadata?.full_name || u.user_metadata?.name || '').trim();
        if (name) map[email] = name;
      }
      if (users.length < 200) break;
      page++;
    }
  } catch (err) {
    console.warn('Could not load Supabase owner display names:', err.message);
  }
  _ownerNameCache = { map, expiresAt: Date.now() + OWNER_CACHE_TTL_MS };
  return map;
}

function publicMember(row, ownerNames = {}) {
  const custom = { ...row.custom };
  delete custom.settings;
  const rawCreator = String(custom.created_by || '').trim();
  const creatorKey = rawCreator && rawCreator.toLowerCase() !== 'unknown' ? rawCreator.toLowerCase() : '';
  const ownerName = creatorKey
    ? (ownerNames[creatorKey] || custom.created_by_name || creatorKey.split('@')[0])
    : '';
  return {
    ...row,
    custom: {
      ...custom,
      ...(creatorKey ? { created_by: creatorKey, created_by_name: ownerName } : {})
    },
    is_protected: isAdminEmail(row.email)
  };
}

async function legacyMembers(req, filters = {}, single = false) {
  const rows = [];
  const admin = isAdminUser(req);
  const query = new URLSearchParams({
    select: 'id,name,email,phone,college,group,custom,is_deleted',
    order: 'id',
    limit: 500,
    ...filters
  });
  if (!admin) {
    query.set('custom->>created_by', 'eq.' + req.user.email);
    query.set('is_deleted', 'eq.false');
  }
  do {
    query.set('offset', rows.length);
    const response = await fetch(`${SUPABASE_URL}/rest/v1/users?${query}`, {
      headers: serviceHeaders()
    });
    if (!response.ok) throw new Error('Supabase directory unavailable.');
    const page = await response.json();
    rows.push(...page);
    if (single || page.length < 500) break;
  } while (true);
  return rows.filter(row => row.email && (admin || (!row.is_deleted && row.custom?.created_by === req.user.email)));
}

async function changeLegacy(id, method, payload) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(id)}`, {
    method,
    headers: serviceHeaders({
      ...(payload ? { 'Content-Type': 'application/json' } : {}),
      Prefer: 'return=representation'
    }),
    body: payload ? JSON.stringify(payload) : undefined
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    console.error(`Supabase ${method} /users failed (${response.status}):`, detail.slice(0, 300));
    throw new Error(`Database ${method} failed (HTTP ${response.status}).`);
  }
  if (response.status === 204) return { id };
  const text = await response.text();
  if (!text) return { id };
  const [row] = JSON.parse(text);
  if (!row) throw new Error('Member not found in database.');
  return publicMember(row);
}

function directoryError(res, error) {
  if (!error.status) console.error('Directory error:', error.message);
  return res.status(error.status || 503).json({
    success: false,
    error: error.status ? error.message : 'Unable to reach the member database.'
  });
}

function createMembersRouter(store, requireAuth) {
  const router = express.Router();
  // Allow larger payloads specifically for bulk CSV/XLSX member imports
  const bulkParser = express.json({ limit: '15mb' });

  router.get('/api/members', requireAuth, async (req, res) => {
    if (req.query.table && req.query.table !== 'users') {
      return res.status(400).json({ success: false, error: 'Invalid table.' });
    }
    try {
      const admin = isAdminUser(req);
      const ownerNames = admin ? await fetchAuthOwnerNames() : {};
      const contacts = store.contacts(req.user, admin).map(row => publicMember(row, ownerNames));
      let legacy = [];
      let warning;
      try {
        legacy = (await legacyMembers(req)).map(row => publicMember(row, ownerNames));
      } catch {
        warning = 'Supabase contacts are unavailable. Showing server contacts only.';
      }
      res.json({ success: true, data: [...contacts, ...legacy], warning, ownerNames });
    } catch (error) {
      directoryError(res, error);
    }
  });

  router.post('/api/members', bulkParser, requireAuth, async (req, res) => {
    try {
      const members = Array.isArray(req.body) ? req.body : [req.body];
      if ((req.query.table && req.query.table !== 'users') || !members.length || members.length > 10000 || members.some(m =>
        !m || typeof m.email !== 'string' || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(m.email) ||
        ['id', 'name', 'phone', 'college', 'group'].some(key => m[key] != null && typeof m[key] !== 'string') ||
        (m.custom && (typeof m.custom !== 'object' || Array.isArray(m.custom))))) {
        return res.status(400).json({ success: false, error: 'Check member details and email addresses.' });
      }
      const admin = isAdminUser(req);
      const preference = req.query.preference === 'true';
      let data;
      if (members.some(m => m.id && !m.id.startsWith('mp_'))) {
        if (members.length !== 1) {
          return res.status(400).json({ success: false, error: 'Edit existing contacts individually.' });
        }
        const [m] = members;
        const [previous] = await legacyMembers(req, { id: 'eq.' + m.id }, true);
        if (!previous) return res.status(404).json({ success: false, error: 'Member not found.' });
        if (previous.email.toLowerCase() !== m.email.toLowerCase()) {
          return res.status(409).json({ success: false, error: 'Add the new address separately, then remove the old one from your list.' });
        }
        const custom = { ...previous.custom, ...m.custom };
        for (const key of ['created_by', 'settings', 'unsubscribed']) custom[key] = previous.custom?.[key];
        delete custom.role;
        delete custom.owner;
        if (preference) custom.unsubscribed = !!m.custom?.unsubscribed;
        data = [await changeLegacy(m.id, 'PATCH', {
          name: m.name,
          phone: m.phone,
          college: m.college,
          group: m.group,
          custom,
          is_deleted: false
        })];
      } else {
        data = store.saveContacts(req.user, admin, members, preference);
      }
      await insertAuditLog(req, 'member_upsert', `Saved ${data.length} member(s).`);
      res.json({ success: true, data, count: data.length });
    } catch (error) {
      directoryError(res, error);
    }
  });

  router.post('/api/members/bulk-delete', requireAuth, async (req, res) => {
    try {
      const admin = isAdminUser(req);
      const hard = req.body?.hard === true;
      const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
      const ids = [...new Set(rawIds.map(id => String(id || '').trim()).filter(Boolean))];
      if (!ids.length) {
        return res.status(400).json({ success: false, error: 'No member IDs provided.' });
      }
      if (ids.length > 10000) {
        return res.status(400).json({ success: false, error: 'Maximum 10,000 members per bulk delete.' });
      }
      if (hard && !admin) {
        return res.status(403).json({ success: false, error: 'Only admins can permanently delete members.' });
      }

      const localIds = ids.filter(id => id.startsWith('mp_'));
      const legacyIds = ids.filter(id => !id.startsWith('mp_'));
      let deleted = 0;

      for (const id of localIds) {
        try {
          store.removeContact(req.user, admin, id, hard);
          deleted++;
        } catch { /* skip missing/unauthorized */ }
      }

      const CHUNK = 150;
      for (let i = 0; i < legacyIds.length; i += CHUNK) {
        const chunk = legacyIds.slice(i, i + CHUNK);
        const safeList = chunk.map(id => `"${id.replace(/"/g, '""')}"`).join(',');
        const filter = `id=in.(${encodeURIComponent(safeList)})` +
          (admin ? '' : `&custom->>created_by=eq.${encodeURIComponent(req.user.email)}`);
        const response = await fetch(`${SUPABASE_URL}/rest/v1/users?${filter}`, {
          method: hard ? 'DELETE' : 'PATCH',
          headers: serviceHeaders({
            ...(hard ? {} : { 'Content-Type': 'application/json' }),
            Prefer: 'return=minimal'
          }),
          body: hard ? undefined : JSON.stringify({ is_deleted: true })
        });
        if (!response.ok) {
          const detail = await response.text().catch(() => '');
          console.error(`Bulk ${hard ? 'DELETE' : 'PATCH'} failed (${response.status}):`, detail.slice(0, 300));
          throw new Error(`Bulk delete failed at batch ${Math.floor(i / CHUNK) + 1} (HTTP ${response.status}).`);
        }
        deleted += chunk.length;
      }

      await insertAuditLog(req, hard ? 'member_bulk_hard_delete' : 'member_bulk_soft_delete', `${hard ? 'Deleted' : 'Hidden'} ${deleted} member(s).`);
      res.json({ success: true, deleted });
    } catch (error) {
      directoryError(res, error);
    }
  });

  router.delete('/api/members/:id', requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      const admin = isAdminUser(req);
      const hard = req.query.hard === 'true';
      if (hard && !admin) {
        return res.status(403).json({ success: false, error: 'Only admins can permanently delete members.' });
      }
      if (id.startsWith('mp_')) {
        store.removeContact(req.user, admin, id, hard);
      } else {
        const [row] = await legacyMembers(req, { id: 'eq.' + id }, true);
        if (!row) return res.status(404).json({ success: false, error: 'Member not found.' });
        await changeLegacy(id, hard ? 'DELETE' : 'PATCH', hard ? undefined : { is_deleted: true });
      }
      await insertAuditLog(req, hard ? 'member_hard_delete' : 'member_soft_delete', (hard ? 'Deleted ' : 'Hidden ') + id);
      res.json({ success: true });
    } catch (error) {
      directoryError(res, error);
    }
  });

  return router;
}

module.exports = { createMembersRouter, legacyMembers, publicMember };
