const express = require('express');
const crypto = require('node:crypto');
const { getDesignLimit } = require('./studio');
const { getPage, pageMeta } = require('../lib/pagination');
const { createIdempotencyMiddleware } = require('../middleware/idempotency');

function createTemplatesRouter(store, requireAuth) {
  const router = express.Router();
  const idempotency = createIdempotencyMiddleware();

  router.get('/api/templates', requireAuth, (req, res) => {
    try {
      const page = getPage(req);
      const result = store.itemsPage(req.user.id, 'template', page.limit, page.offset, 'updatedAt', true);
      const data = result.data;
      const { limit, planName } = getDesignLimit(store, req.user.id);
      const count = data.length + store.items(req.user.id, 'design').length;
      res.json({ success: true, data, pagination: pageMeta(result.total, page), designCount: count, designLimit: limit, planName });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to load templates.' });
    }
  });

  router.post('/api/templates', requireAuth, idempotency, (req, res) => {
    try {
      const name = String(req.body?.name || '').trim().slice(0, 80);
      const subject = String(req.body?.subject || '').trim().slice(0, 180);
      const html = String(req.body?.html || '');
      const category = String(req.body?.category || 'Custom').trim().slice(0, 40);
      if (!name || !html) {
        return res.status(400).json({ success: false, error: 'Template name and HTML content are required.' });
      }
      if (html.length > 500000) {
        return res.status(400).json({ success: false, error: 'Template HTML is too large (max 500 KB).' });
      }
      const id = (typeof req.body?.id === 'string' && /^tpl_[a-zA-Z0-9_-]{4,60}$/.test(req.body.id))
        ? req.body.id
        : 'tpl_' + crypto.randomBytes(8).toString('hex');
      const now = new Date().toISOString();
      const existing = store.read(req.user.id, 'template', id);
      if (!existing) {
        const { limit, planName } = getDesignLimit(store, req.user.id);
        const count = store.items(req.user.id, 'design').length + store.items(req.user.id, 'template').length;
        if (count >= limit) {
          return res.status(403).json({
            success: false,
            error: `Design limit reached (${count}/${limit} on ${planName} plan — Free / 100 emails: 5, Campaign tools: 10, Unlimited: 20). Remove an old design or upgrade your plan.`
          });
        }
      }
      const record = {
        id,
        name,
        subject,
        category,
        html,
        createdAt: existing?.createdAt || now,
        updatedAt: now
      };
      store.write(req.user.id, 'template', record, id);
      res.json({ success: true, template: record });
    } catch {
      res.status(500).json({ success: false, error: 'Unable to save template.' });
    }
  });

  router.delete('/api/templates/:id', requireAuth, (req, res) => {
    const id = String(req.params.id || '');
    if (!store.removeItem(req.user.id, 'template', id)) {
      return res.status(404).json({ success: false, error: 'Template not found.' });
    }
    res.json({ success: true });
  });

  return router;
}

module.exports = { createTemplatesRouter };
