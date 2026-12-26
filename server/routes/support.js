const express = require('express');
const crypto = require('node:crypto');
const { isAdminUser } = require('../middleware/auth');
const { getPage, pageMeta } = require('../lib/pagination');
const { createIdempotencyMiddleware } = require('../middleware/idempotency');

function createSupportRouter(store, requireAuth, writeLimiter = (_req, _res, next) => next()) {
  const router = express.Router();
  const idempotency = createIdempotencyMiddleware();

  router.get('/api/support/tickets', requireAuth, (req, res) => {
    try {
      const getAll = req.query.all === 'true' && isAdminUser(req);
      const page = getPage(req);
      const result = store.itemsPage(getAll ? null : req.user.id, 'support_ticket', page.limit, page.offset, 'createdAt', true);
      res.json({ success: true, data: result.data, pagination: pageMeta(result.total, page) });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to load support tickets.' });
    }
  });

  router.post('/api/support/tickets', requireAuth, writeLimiter, idempotency, (req, res) => {
    try {
      const existingCount = store.items(req.user.id, 'support_ticket').length;
      if (existingCount >= 50) {
        return res.status(429).json({ success: false, error: 'Support ticket limit reached (50 max per account).' });
      }
      const subject = String(req.body?.subject || '').trim().slice(0, 140);
      const category = String(req.body?.category || 'General').trim().slice(0, 40);
      const message = String(req.body?.message || '').trim().slice(0, 4000);
      if (!subject || !message) {
        return res.status(400).json({ success: false, error: 'Please enter a subject and message.' });
      }
      const id = 'sup_' + crypto.randomBytes(6).toString('hex');
      const now = new Date().toISOString();
      const userName = String(
        req.user.user_metadata?.full_name ||
        req.user.user_metadata?.name ||
        req.user.email.split('@')[0]
      ).trim();
      const ticket = {
        id,
        owner: req.user.id,
        userEmail: req.user.email,
        userName,
        category,
        subject,
        message,
        status: 'open',
        adminReply: '',
        createdAt: now,
        updatedAt: now
      };
      store.write(req.user.id, 'support_ticket', ticket, id);
      res.json({ success: true, ticket });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to submit support ticket.' });
    }
  });

  router.patch('/api/support/tickets/:id', requireAuth, (req, res) => {
    if (!isAdminUser(req)) {
      return res.status(403).json({ success: false, error: 'Admin access required.' });
    }
    const id = String(req.params.id || '');
    const match = store.items(null, 'support_ticket').find(t => t.id === id);
    if (!match) {
      return res.status(404).json({ success: false, error: 'Ticket not found.' });
    }
    const allowedStatus = new Set(['open', 'in_progress', 'resolved']);
    const nextStatus = allowedStatus.has(req.body?.status) ? req.body.status : match.status;
    const updated = {
      ...match,
      status: nextStatus,
      adminReply: req.body?.adminReply !== undefined
        ? String(req.body.adminReply).trim().slice(0, 2000)
        : (match.adminReply || ''),
      updatedAt: new Date().toISOString()
    };
    store.write(match.owner, 'support_ticket', updated, id);
    res.json({ success: true, ticket: updated });
  });

  return router;
}

module.exports = { createSupportRouter };
