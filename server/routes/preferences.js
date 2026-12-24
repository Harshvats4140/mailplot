const express = require('express');
const { SUPABASE_URL } = require('../lib/config');
const { verifyPreferenceToken } = require('../lib/crypto');
const { serviceHeaders } = require('../middleware/auth');

function createPreferencesRouter(store, authLimiter) {
  const router = express.Router();

  async function updatePreference(req, res, unsubscribe) {
    try {
      const preference = verifyPreferenceToken(req.body.token, 'unsubscribe');
      if (!preference) {
        return res.status(400).json({ success: false, error: 'A valid preference link is required.' });
      }
      const email = preference.email;
      const table = req.body.table || 'users';
      if (!email) {
        return res.status(400).json({ success: false, error: 'Email is required' });
      }
      if (table !== 'users') {
        return res.status(400).json({ success: false, error: 'Invalid table name' });
      }

      const id = preference.id;
      if (typeof email !== 'string' || (id && typeof id !== 'string')) {
        return res.status(400).json({ success: false, error: 'Invalid address.' });
      }
      if (!id || id.startsWith('mp_')) {
        if (store.setPreference(email, unsubscribe, id)) return res.json({ success: true });
        if (id) return res.status(404).json({ success: false, error: 'Recipient not found.' });
      }

      const fetchResponse = await fetch(
        `${SUPABASE_URL}/rest/v1/${table}?email=eq.${encodeURIComponent(email)}&select=id,custom`,
        { headers: serviceHeaders() }
      );
      if (!fetchResponse.ok) {
        throw new Error(`Failed to fetch user: ${fetchResponse.statusText}`);
      }

      const users = await fetchResponse.json();
      if (!users || users.length === 0) {
        return res.status(404).json({ success: false, error: 'Recipient not found' });
      }

      const user = users[0];
      const custom = { ...(user.custom || {}) };
      if (unsubscribe) custom.unsubscribed = true;
      else delete custom.unsubscribed;

      const updateResponse = await fetch(
        `${SUPABASE_URL}/rest/v1/${table}?id=eq.${encodeURIComponent(user.id)}`,
        {
          method: 'PATCH',
          headers: serviceHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ custom })
        }
      );

      if (!updateResponse.ok) {
        const errText = await updateResponse.text();
        throw new Error(`Failed to update preference status: ${errText}`);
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
