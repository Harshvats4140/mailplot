const express = require('express');
const { logger } = require('../lib/logger');
const { SUPABASE_URL } = require('../lib/config');
const { verifyPreferenceToken } = require('../lib/crypto');
const { invalidateMemberCache } = require('../lib/cache');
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
      const ownerId = String(preference.ownerId || '').trim();
      const ownerEmail = String(preference.ownerEmail || '').trim().toLowerCase();

      // Handle test emails sent from Composer/Broadcast cleanly
      if (id === 'test') {
        return res.json({
          success: true,
          message: unsubscribe
            ? 'Test unsubscribe link verified (no member list record was changed).'
            : 'Test resubscribe link verified.'
        });
      }

      // 1) Update local SQLite store — STRICTLY scoped to the sending owner (never all users!)
      let updatedLocal = 0;
      if (ownerId) {
        updatedLocal = store.setPreference(email, unsubscribe, id || undefined, ownerId) ||
          (id ? store.setPreference(email, unsubscribe, undefined, ownerId) : 0);
      } else if (id && id.startsWith('mp_')) {
        // Legacy token without ownerId: only update the exact single record ID.
        updatedLocal = store.setPreference(email, unsubscribe, id);
      }

      // 2) Update Supabase users — STRICTLY scoped to the sending owner (or exact single row ID).
      let updatedRemote = false;
      try {
        const query = new URLSearchParams({
          select: 'id,email,custom',
          email: `ilike.${email}`
        });
        if (id && !id.startsWith('mp_')) {
          query.set('id', `eq.${id}`);
        } else if (ownerEmail) {
          query.set('custom->>created_by', `ilike.${ownerEmail}`);
        } else {
          // Legacy token missing both exact Supabase ID and ownerEmail: refuse to broadcast-unsubscribe across users.
          query.set('id', 'eq.__none__');
        }

        const fetchResponse = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
          headers: serviceHeaders()
        });
        if (fetchResponse.ok) {
          const users = await fetchResponse.json();
          if (Array.isArray(users) && users.length > 0) {
            const matching = users.filter(user =>
              String(user.email || '').trim().toLowerCase() === email &&
              (!ownerEmail || String(user.custom?.created_by || '').trim().toLowerCase() === ownerEmail)
            );
            for (let i = 0; i < matching.length; i += 20) {
              const results = await Promise.all(matching.slice(i, i + 20).map(user => {
                const custom = { ...(user.custom || {}) };
                if (unsubscribe) custom.unsubscribed = true;
                else delete custom.unsubscribed;
                return fetch(`${SUPABASE_URL}/rest/v1/${table}?id=eq.${encodeURIComponent(user.id)}`, {
                  method: 'PATCH',
                  headers: serviceHeaders({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
                  body: JSON.stringify({ custom })
                });
              }));
              if (results.some(response => response.ok)) updatedRemote = true;
            }
          }
        }
      } catch (remoteErr) {
        logger.warn('supabase_preference_update_failed', { error_name: remoteErr?.name || 'Error', error_code: remoteErr?.code });
      }

      if (!updatedLocal && !updatedRemote) {
        return res.status(404).json({
          success: false,
          error: 'This email address is no longer on this sender’s list.'
        });
      }

      await invalidateMemberCache(ownerId);

      res.json({
        success: true,
        message: unsubscribe ? 'Successfully unsubscribed from this sender' : 'Successfully resubscribed to this sender'
      });
    } catch (err) {
      logger.error('email_preference_update_failed', { action: unsubscribe ? 'unsubscribe' : 'resubscribe', error_name: err?.name || 'Error', error_code: err?.code });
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
