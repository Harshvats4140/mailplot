const express = require('express');
const { SUPABASE_URL } = require('../lib/config');
const { getJSON, setJSON, memberKey, invalidateMemberCache } = require('../lib/cache');
const { getPage, pageArray } = require('../lib/pagination');
const { createIdempotencyMiddleware } = require('../middleware/idempotency');
const { logger } = require('../lib/logger');
const {
  serviceHeaders,
  isAdminUser,
  isAdminEmail,
  fetchAuthOwnerDirectory,
  insertAuditLog
} = require('../middleware/auth');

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

async function legacyMembers(req, filters = {}, single = false, allowAll = false) {
  const rows = [];
  const allScope = allowAll && isAdminUser(req);
  const myEmail = String(req.user.email || '').trim().toLowerCase();
  const query = new URLSearchParams({
    select: 'id,name,email,phone,college,group,custom,is_deleted',
    order: 'id',
    limit: 500,
    ...filters
  });
  if (!allScope) {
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
  return rows.filter(row =>
    row.email && (allScope || (!row.is_deleted && String(row.custom?.created_by || '').trim().toLowerCase() === myEmail))
  );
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
    await response.text().catch(() => '');
    logger.error('supabase_user_directory_request_failed', { method, http_status: response.status });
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
  if (!error.status) logger.error('directory_request_failed', { error_name: error?.name || 'Error', error_code: error?.code });
  return res.status(error.status || 503).json({
    success: false,
    error: error.status ? error.message : 'Unable to reach the member database.'
  });
}

function createMembersRouter(store, requireAuth) {
  const router = express.Router();
  const idempotency = createIdempotencyMiddleware();
  // Allow larger payloads specifically for bulk CSV/XLSX member imports
  const bulkParser = express.json({ limit: '15mb' });

  router.get('/api/members', requireAuth, async (req, res) => {
    if (req.query.table && req.query.table !== 'users') {
      return res.status(400).json({ success: false, error: 'Invalid table.' });
    }
    try {
      const page = getPage(req);
      const admin = isAdminUser(req);
      // Strict user isolation: User Portal pages ALWAYS receive only the signed-in user's own members.
      // Only the Admin Panel explicitly passes ?all=true.
      const getAll = req.query.all === 'true' && admin;
      const cacheKey = memberKey(req.user.id, getAll ? 'all' : 'self');
      const cached = await getJSON(cacheKey);
      if (cached) {
        const paged = pageArray(cached.data, page);
        return res.json({ ...cached, ...paged });
      }
      const ownerNames = getAll ? (await fetchAuthOwnerDirectory()).byEmail : {};
      const contacts = store.contacts(req.user, getAll).map(row => publicMember(row, ownerNames));
      let legacy = [];
      let warning;
      try {
        const leg = (await legacyMembers(req, {}, false, getAll)).map(row => publicMember(row, ownerNames));
        legacy = getAll ? leg : leg.filter(row => !row.custom?.user_hidden);
      } catch {
        warning = 'Supabase contacts are unavailable. Showing server contacts only.';
      }
      const result = { success: true, data: [...contacts, ...legacy], warning, ownerNames };
      await setJSON(cacheKey, result, 20);
      res.json({ ...result, ...pageArray(result.data, page) });
    } catch (error) {
      directoryError(res, error);
    }
  });

  router.post('/api/members', bulkParser, requireAuth, idempotency, async (req, res) => {
    try {
      const members = Array.isArray(req.body) ? req.body : [req.body];
      if ((req.query.table && req.query.table !== 'users') || !members.length || members.length > 10000 || members.some(m =>
        !m || typeof m.email !== 'string' || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(m.email) ||
        ['id', 'name', 'phone', 'college', 'group'].some(key => m[key] != null && typeof m[key] !== 'string') ||
        (m.email.length > 254 || (m.id && m.id.length > 120) || (m.name && m.name.length > 120) ||
          (m.phone && m.phone.length > 40) || (m.college && m.college.length > 200) || (m.group && m.group.length > 100)) ||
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
      await invalidateMemberCache(req.user.id);
      await insertAuditLog(req, 'member_upsert', `Saved ${data.length} member(s).`);
      res.json({ success: true, data, count: data.length });
    } catch (error) {
      directoryError(res, error);
    }
  });

  router.post('/api/members/bulk-delete', bulkParser, requireAuth, idempotency, async (req, res) => {
    try {
      const admin = isAdminUser(req);
      const hard = req.body?.hard === true;
      const userScope = !hard && req.body?.scope === 'user';
      const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
      const ids = [...new Set(rawIds.map(id => String(id || '').trim()).filter(id => /^[a-zA-Z0-9_-]{1,120}$/.test(id)))];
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

      if (localIds.length) {
        deleted += userScope
          ? store.hideContactsForUser(req.user, localIds)
          : store.removeContacts(req.user, admin, localIds, hard);
      }

      if (userScope && legacyIds.length) {
        // Hide only from user's list by setting custom.user_hidden = true (stays normal/active in Admin!)
        const rows = [];
        const CHUNK = 150;
        for (let i = 0; i < legacyIds.length; i += CHUNK) {
          const chunk = legacyIds.slice(i, i + CHUNK);
          const safeList = chunk.map(id => `"${id.replace(/"/g, '""')}"`).join(',');
          const filter = `id=in.(${encodeURIComponent(safeList)})` +
            `&custom->>created_by=eq.${encodeURIComponent(req.user.email)}`;
          const fetchRes = await fetch(`${SUPABASE_URL}/rest/v1/users?select=id,custom&${filter}`, {
            headers: serviceHeaders()
          });
          if (!fetchRes.ok) throw new Error(`Failed reading members batch (HTTP ${fetchRes.status}).`);
          rows.push(...await fetchRes.json());
        }
        for (let i = 0; i < rows.length; i += 20) {
          const results = await Promise.all(rows.slice(i, i + 20).map(r => {
            const nextCustom = { ...(r.custom || {}), user_hidden: true };
            return fetch(`${SUPABASE_URL}/rest/v1/users?id=eq.${encodeURIComponent(r.id)}`, {
              method: 'PATCH',
              headers: serviceHeaders({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
              body: JSON.stringify({ custom: nextCustom })
            });
          }));
          if (results.some(result => !result.ok)) throw new Error('Member update failed.');
          deleted += results.length;
        }
      } else {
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
            await response.text().catch(() => '');
            logger.error('bulk_directory_update_failed', { method: hard ? 'DELETE' : 'PATCH', http_status: response.status });
            throw new Error(`Bulk delete failed at batch ${Math.floor(i / CHUNK) + 1} (HTTP ${response.status}).`);
          }
          deleted += chunk.length;
        }
      }

      await invalidateMemberCache(req.user.id);
      await insertAuditLog(req, hard ? 'member_bulk_hard_delete' : (userScope ? 'member_bulk_user_hide' : 'member_bulk_soft_delete'), `${hard ? 'Deleted' : (userScope ? 'Removed from user list:' : 'Moved to Trash:')} ${deleted} member(s).`);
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
      const userScope = !hard && req.query.scope === 'user';
      if (hard && !admin) {
        return res.status(403).json({ success: false, error: 'Only admins can permanently delete members.' });
      }
      if (id.startsWith('mp_')) {
        if (userScope) store.hideContactForUser(req.user, false, id);
        else store.removeContact(req.user, admin, id, hard);
      } else {
        const [row] = await legacyMembers(req, { id: 'eq.' + id }, true);
        if (!row) return res.status(404).json({ success: false, error: 'Member not found.' });
        if (userScope) {
          await changeLegacy(id, 'PATCH', { custom: { ...(row.custom || {}), user_hidden: true } });
        } else {
          await changeLegacy(id, hard ? 'DELETE' : 'PATCH', hard ? undefined : { is_deleted: true });
        }
      }
      await invalidateMemberCache(req.user.id);
      await insertAuditLog(req, hard ? 'member_hard_delete' : (userScope ? 'member_user_hide' : 'member_soft_delete'), (hard ? 'Deleted ' : (userScope ? 'Removed from user list: ' : 'Moved to Trash: ')) + id);
      res.json({ success: true });
    } catch (error) {
      directoryError(res, error);
    }
  });

  return router;
}

module.exports = { createMembersRouter, legacyMembers, publicMember };
