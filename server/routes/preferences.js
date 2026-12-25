const express = require('express');
const { SUPABASE_URL } = require('../lib/config');
const { verifyPreferenceToken } = require('../lib/crypto');
const { serviceHeaders } = require('../middleware/auth');

function createPreferencesRouter(store, authLimiter) {
  const router = express.Router();

  async function updatePreference(req, res, unsubscribe) {
    try {
      const rawToken = req.body?.token || req.query?.token || '';
      const preference = verifyPreferenceToken(String(rawToken), 'unsubscribe');
      if (!preference) {
        return res.status(400).json({
          success: false,
          error: 'This unsubscribe link is invalid or expired. Please use the link from your latest email.'
        });
      }
      const email = String(preference.email || '').trim().toLowerCase();
      const table = req.body?.table || req.query?.table || 'users';
      if (!email) {
        return res.status(400).json({ success: false, error: 'Email is required' });
      }
      if (table !== 'users') {
        return res.status(400).json({ success: false, error: 'Invalid table name' });
      }

      const id = String(preference.id || '').trim();

      // Handle test emails sent from Composer/Broadcast cleanly
      if (id === 'test') {
        return res.json({
          success: true,
          message: unsubscribe
            ? 'Test unsubscribe link verified (no member list record was changed).'
            : 'Test resubscribe link verified.'
        });
      }

      // 1) Update local SQLite store (by ID first, then by email fallback across restarts)
      let updatedLocal = false;
      if (!id || id.startsWith('mp_')) {
        updatedLocal = store.setPreference(email, unsubscribe, id || undefined) ||
          (id ? store.setPreference(email, unsubscribe) : false);
      } else {
        updatedLocal = store.setPreference(email, unsubscribe);
      }

      // 2) Always check Supabase users (case-insensitive) so Render restarts or dual records never cause 404s
      let updatedRemote = false;
      try {
        const fetchResponse = await fetch(
          `${SUPABASE_URL}/rest/v1/${table}?email=ilike.${encodeURIComponent(email)}&select=id,email,custom`,
          { headers: serviceHeaders() }
        );
        if (fetchResponse.ok) {
          const users = await fetchResponse.json();
          if (Array.isArray(users) && users.length > 0) {
            const exact = id && !id.startsWith('mp_') ? users.filter(u => u.id === id) : [];
            const targets = exact.length ? exact : users;
            for (const user of targets) {
              const custom = { ...(user.custom || {}) };
              if (unsubscribe) custom.unsubscribed = true;
              else delete custom.unsubscribed;
              const updateResponse = await fetch(
                `${SUPABASE_URL}/rest/v1/${table}?id=eq.${encodeURIComponent(user.id)}`,
                {
                  method: 'PATCH',
                  headers: serviceHeaders({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
                  body: JSON.stringify({ custom })
                }
              );
              if (updateResponse.ok) updatedRemote = true;
            }
          }
        }
      } catch (remoteErr) {
        console.warn('Supabase preference update warning:', remoteErr.message);
      }

      if (!updatedLocal && !updatedRemote) {
        return res.status(404).json({
          success: false,
          error: 'This email address is no longer on the sender’s list.'
        });
      }

      res.json({
        success: true,
        message: unsubscribe ? 'Successfully unsubscribed' : 'Successfully resubscribed'
      });
    } catch (err) {
      console.error(`Error in ${unsubscribe ? '/api/unsubscribe' : '/api/resubscribe'}:`, err.message);
      res.status(500).json({ success: false, error: 'Unable to update email preference.' });
    }
  }

  router.post('/api/unsubscribe', authLimiter, (req, res) => updatePreference(req, res, true));
  router.post('/api/resubscribe', authLimiter, (req, res) => updatePreference(req, res, false));

  // RFC 8058 one-click unsubscribe POST directly from email clients (Gmail/Yahoo)
  router.post('/unsubscribe.html', authLimiter, (req, res) => {
    req.body = {
      ...req.body,
      token: req.query.token || req.body?.token,
      table: req.query.table || req.body?.table || 'users'
    };
    return updatePreference(req, res, true);
  });

  return router;
}

module.exports = { createPreferencesRouter };
