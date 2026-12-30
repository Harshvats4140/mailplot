const express = require('express');
const crypto = require('node:crypto');
const { isAdminUser } = require('../middleware/auth');
const { getPage, pageMeta } = require('../lib/pagination');
const { createIdempotencyMiddleware } = require('../middleware/idempotency');
const { sendOwnerNotification } = require('../lib/welcomeEmail');

function escHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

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
      void sendOwnerNotification(store, {
        subject: `[MailPilot Support] ${subject}`,
        html: `<h2>New Support Ticket</h2><p><strong>From:</strong> ${escHtml(userName)} (${escHtml(req.user.email)})</p><p><strong>Category:</strong> ${escHtml(category)}</p><p><strong>Subject:</strong> ${escHtml(subject)}</p><p>${escHtml(message).replace(/\n/g, '<br>')}</p>`,
        replyTo: req.user.email
      });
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

  router.post('/api/inquiries', writeLimiter, (req, res) => {
    try {
      const type = String(req.body?.type || 'custom-plan').trim().toLowerCase() === 'sponsorship' ? 'sponsorship' : 'custom-plan';
      const name = String(req.body?.name || '').trim().slice(0, 100);
      const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 160);
      const phone = String(req.body?.phone || '').trim().slice(0, 30);
      const org = String(req.body?.org || '').trim().slice(0, 140);
      const message = String(req.body?.message || '').trim().slice(0, 3000);
      if (!name || !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(email) || !message) {
        return res.status(400).json({ success: false, error: 'Please enter your name, a valid email, and details.' });
      }
      const id = 'inq_' + crypto.randomBytes(6).toString('hex');
      const now = new Date().toISOString();
      const record = { id, type, name, email, phone, org, message, createdAt: now };
      store.write('__system__', 'inquiry', record, id);

      const label = type === 'sponsorship' ? 'Event Sponsorship Request' : 'Custom Plan & Service Inquiry';
      void sendOwnerNotification(store, {
        subject: `[MailPilot] ${label} — ${name}`,
        html: `<h2>${escHtml(label)}</h2>
          <p><strong>Name:</strong> ${escHtml(name)}</p>
          <p><strong>Email:</strong> ${escHtml(email)}</p>
          ${phone ? `<p><strong>Phone:</strong> ${escHtml(phone)}</p>` : ''}
          ${org ? `<p><strong>Organization / Event:</strong> ${escHtml(org)}</p>` : ''}
          <p><strong>Details:</strong><br>${escHtml(message).replace(/\n/g, '<br>')}</p>
          <p style="color:#6b7280;font-size:12px">Received: ${escHtml(now)} · ID: ${escHtml(id)}</p>`,
        replyTo: email
      });
      res.json({ success: true, id, message: 'Thank you! Your request has been sent.' });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to submit your request right now.' });
    }
  });

  return router;
}

module.exports = { createSupportRouter };
