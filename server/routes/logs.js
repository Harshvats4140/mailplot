const express = require('express');
const { SUPABASE_URL } = require('../lib/config');
const { serviceHeaders, isAdminUser, lookupAuditProfile } = require('../middleware/auth');

function createLogsRouter(requireAuth, writeLimiter = (_req, _res, next) => next()) {
  const router = express.Router();

  router.get('/api/logs', requireAuth, async (req, res) => {
    try {
      const getAll = req.query.all === 'true' && isAdminUser(req);
      const filter = getAll ? '' : '&userId=eq.' + encodeURIComponent(req.user.id);
      const response = await fetch(
        `${SUPABASE_URL}/rest/v1/auditlogs?select=*&order=timestamp.desc&limit=100${filter}`,
        { headers: serviceHeaders() }
      );
      if (!response.ok) {
        const errText = await response.text();
        console.error('Supabase select auditLogs error:', errText);
        throw new Error('Supabase select auditLogs failed');
      }
      const data = await response.json();
      res.json({ success: true, data });
    } catch (err) {
      console.error('Error fetching audit logs:', err.message);
      res.status(500).json({ success: false, error: 'Unable to load activity logs.' });
    }
  });

  router.post('/api/logs', requireAuth, writeLimiter, async (req, res) => {
    try {
      const actionType = String(req.body?.actionType || 'info').trim().slice(0, 60).replace(/[^a-zA-Z0-9_:-]/g, '_') || 'info';
      const details = String(req.body?.details || '').trim().slice(0, 1000);
      const user = req.user;
      const { userName, userRole } = await lookupAuditProfile(user);

      const payload = {
        userId: user.id,
        userName,
        userRole,
        actionType,
        details,
        timestamp: new Date().toISOString()
      };

      const response = await fetch(`${SUPABASE_URL}/rest/v1/auditlogs`, {
        method: 'POST',
        headers: serviceHeaders({
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        }),
        body: JSON.stringify(payload)
      });

      if (!response.ok) {
        const errText = await response.text();
        console.error('Supabase insert auditLogs error:', errText);
        throw new Error('Supabase insert auditLogs failed');
      }

      const data = await response.json();
      res.json({ success: true, data: data[0] });
    } catch (err) {
      console.error('Error inserting audit log:', err.message);
      res.status(500).json({ success: false, error: 'Unable to record activity log.' });
    }
  });

  return router;
}

module.exports = { createLogsRouter };
