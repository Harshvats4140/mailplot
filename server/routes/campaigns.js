const express = require('express');
const { SUPABASE_URL, LOCAL_CAMPAIGNS } = require('../lib/config');
const { encrypt } = require('../lib/crypto');
const { serviceHeaders, isAdminUser, fetchAuthOwnerDirectory } = require('../middleware/auth');

const GENERIC_CAMPAIGN_NAMES = new Set(['', 'default campaign', 'untitled campaign', 'new email draft']);

function isGenericCampaignName(name) {
  return GENERIC_CAMPAIGN_NAMES.has(String(name || '').trim().toLowerCase());
}

function cleanCampaignLabel(raw, maxLen = 80) {
  let cleaned = String(raw || '')
    .replace(/\{\{[^}]+\}\}/g, '')
    .replace(/[|•·—–-]+\s*$/, '')
    .replace(/^\s*[|•·—–-]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Trim trailing dangling prepositions left behind after removing merge tags (e.g. "This Month at {{Org}}")
  cleaned = cleaned.replace(/\s+(?:at|in|on|for|of|with|from|to|by|the|a|an|&)$/i, '').trim();
  if (!cleaned) return '';
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen - 1).trimEnd() + '…' : cleaned;
}

function deriveCampaignName(name, subject, title, fallbackName = '') {
  if (!isGenericCampaignName(name)) return String(name).trim().slice(0, 120);
  const fromSubject = cleanCampaignLabel(subject);
  if (fromSubject) return fromSubject;
  const fromTitle = cleanCampaignLabel(title);
  if (fromTitle) return fromTitle;
  if (!isGenericCampaignName(fallbackName)) return String(fallbackName).trim().slice(0, 120);
  return 'Untitled Campaign';
}

function enrichCampaign(c, byId = {}, currentUser = null) {
  const copy = { ...c };
  if (copy.smtp_pass) copy.smtp_pass = '••••••••';
  const owner = copy.user_id && byId[copy.user_id] ? byId[copy.user_id] : null;
  const isSelf = currentUser && copy.user_id === currentUser.id;
  const selfName = isSelf
    ? String(currentUser.user_metadata?.full_name || currentUser.user_metadata?.name || currentUser.email.split('@')[0] || '').trim()
    : '';
  copy.created_by_email = owner?.email || (isSelf ? currentUser.email : '') || copy.created_by_email || '';
  copy.created_by_name = owner?.name || selfName || copy.created_by_name || (copy.created_by_email ? copy.created_by_email.split('@')[0] : 'Unknown');
  copy.name = deriveCampaignName(copy.name, copy.subject, copy.title);
  return copy;
}

function createCampaignsRouter(store, requireAuth) {
  const router = express.Router();

  router.get('/api/campaigns', requireAuth, async (req, res) => {
    try {
      const userId = req.user.id;
      const isAdmin = isAdminUser(req);
      const getAll = req.query.all === 'true' && isAdmin;
      const dir = isAdmin ? await fetchAuthOwnerDirectory() : { byId: {} };

      if (LOCAL_CAMPAIGNS) {
        const data = store.campaigns(getAll ? null : userId).map(c => enrichCampaign(c, dir.byId, req.user));
        return res.json({ success: true, data });
      }

      const headers = serviceHeaders();
      let url = `${SUPABASE_URL}/rest/v1/campaigns?select=*&order=created_at.desc`;
      if (!getAll) url += `&user_id=eq.${encodeURIComponent(userId)}`;

      const response = await fetch(url, { headers });
      if (!response.ok) {
        const errorText = await response.text();
        console.error(`Supabase REST campaigns error response: ${errorText}`);
        throw new Error(`Supabase REST error: ${response.status} ${response.statusText}`);
      }
      const raw = await response.json();
      const data = Array.isArray(raw) ? raw.map(c => enrichCampaign(c, dir.byId, req.user)) : [];

      res.json({ success: true, data });
    } catch (err) {
      console.error('Error fetching campaigns:', err.message);
      res.status(500).json({ success: false, error: 'Unable to load campaigns.' });
    }
  });

  router.post('/api/campaigns', requireAuth, async (req, res) => {
    try {
      const userId = req.user.id;
      const campaigns = Array.isArray(req.body) ? req.body : [req.body];
      if (!campaigns.length || campaigns.some(c => !c || typeof c !== 'object' ||
        (c.id != null && (typeof c.id !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(c.id))) ||
        (c.name != null && typeof c.name !== 'string') || (c.smtp_pass && typeof c.smtp_pass !== 'string'))) {
        return res.status(400).json({ success: false, error: 'Invalid campaign.' });
      }

      let existingCamps = [];
      let allExistingIds = new Map();
      if (LOCAL_CAMPAIGNS) {
        existingCamps = store.campaigns(userId);
      } else {
        try {
          const getRes = await fetch(`${SUPABASE_URL}/rest/v1/campaigns?select=id,user_id,name,smtp_pass`, {
            headers: serviceHeaders()
          });
          if (!getRes.ok) throw new Error('Unavailable');
          const rows = await getRes.json();
          for (const r of rows) allExistingIds.set(r.id, r);
          existingCamps = rows.filter(r => r.user_id === userId);
        } catch {
          return res.status(503).json({ success: false, error: 'Unable to verify campaign.' });
        }
      }

      const payload = campaigns.map(c => {
        let id = c.id || 'camp_' + Math.random().toString(36).substring(2, 11);
        const ownerRow = allExistingIds.get(id);
        // Prevent global primary-key collision on shared default IDs (e.g. camp_default) across users
        if (!LOCAL_CAMPAIGNS && ownerRow && ownerRow.user_id !== userId) {
          id = `${id}_${userId.slice(0, 8)}`;
        }
        const existing = existingCamps.find(ex => ex.id === id);

        let passVal = c.smtp_pass;
        if (passVal === '••••••••' && existing) {
          passVal = existing.smtp_pass;
        } else if (passVal && passVal !== '••••••••') {
          passVal = encrypt(passVal);
        } else {
          passVal = passVal === '••••••••' ? '' : passVal || '';
        }

        const smartName = deriveCampaignName(c.name, c.subject, c.title, existing?.name || '');

        return {
          id,
          user_id: userId,
          name: smartName,
          subject: c.subject || '',
          title: c.title || '',
          greeting: c.greeting || '',
          body: c.body || '',
          btn_text: c.btn_text || '',
          btn_url: c.btn_url || '',
          signature: c.signature || '',
          footer: c.footer || '',
          org_name: c.org_name || '',
          org_url: c.org_url || '',
          banner: c.banner || 'none',
          banner_url: c.banner_url || '',
          show_event_details: c.show_event_details || false,
          event_date: c.event_date || '',
          event_time: c.event_time || '',
          event_location: c.event_location || '',
          event_agenda: c.event_agenda || '',
          btn_color: c.btn_color || '#1f6feb',
          accent_color: c.accent_color || '#1f6feb',
          bg_color: c.bg_color || '#ffffff',
          font_family: c.font_family || 'Arial, sans-serif',
          email_width: c.email_width || 600,
          custom_html: c.custom_html || '',
          template: c.template || 'event',
          code_edited: c.code_edited || false,
          smtp_host: c.smtp_host || '',
          smtp_port: c.smtp_port || '',
          smtp_secure: c.smtp_secure || '',
          smtp_from_name: c.smtp_from_name || '',
          smtp_from_email: c.smtp_from_email || '',
          smtp_user: c.smtp_user || '',
          smtp_pass: passVal,
          smtp_delay: c.smtp_delay || '300',
          smtp_batch_size: c.smtp_batch_size || '50',
          smtp_batch_pause: c.smtp_batch_pause || '10',
          audience_filter: c.audience_filter || 'all',
          audience_group: c.audience_group || '',
          audience_selected_ids: c.audience_selected_ids || [],
          status: c.status || 'draft',
          progress_index: c.progress_index || 0,
          total_members: c.total_members || 0,
          sent_count: c.sent_count || 0,
          failed_count: c.failed_count || 0,
          updated_at: new Date().toISOString()
        };
      });

      if (LOCAL_CAMPAIGNS) {
        for (const c of payload) {
          c.created_at = existingCamps.find(old => old.id === c.id)?.created_at || c.updated_at;
          store.write(userId, 'campaign', c, c.id);
        }
        return res.json({ success: true, count: payload.length, ids: payload.map(c => c.id), names: payload.map(c => c.name) });
      }

      const dedupedPayload = [...new Map(payload.map(item => [item.id, item])).values()];
      const response = await fetch(`${SUPABASE_URL}/rest/v1/campaigns?on_conflict=id`, {
        method: 'POST',
        headers: serviceHeaders({
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal'
        }),
        body: JSON.stringify(dedupedPayload)
      });

      if (!response.ok) {
        const errText = await response.text();
        console.error('Supabase campaigns upsert error:', response.status, errText);
        return res.status(502).json({
          success: false,
          error: `Campaign save failed (HTTP ${response.status}).`
        });
      }

      res.json({ success: true, count: dedupedPayload.length, ids: dedupedPayload.map(c => c.id), names: dedupedPayload.map(c => c.name) });
    } catch (err) {
      console.error('Error saving campaign:', err.message);
      res.status(500).json({ success: false, error: 'Unable to save campaign.' });
    }
  });

  router.delete('/api/campaigns/:id', requireAuth, async (req, res) => {
    try {
      const { id } = req.params;
      const userId = req.user.id;
      if (LOCAL_CAMPAIGNS) {
        if (!store.removeCampaign(userId, id)) {
          return res.status(404).json({ success: false, error: 'Campaign not found in your account.' });
        }
        return res.json({ success: true });
      }
      const response = await fetch(
        `${SUPABASE_URL}/rest/v1/campaigns?id=eq.${encodeURIComponent(id)}&user_id=eq.${encodeURIComponent(userId)}`,
        { method: 'DELETE', headers: serviceHeaders() }
      );

      if (!response.ok) {
        const errText = await response.text();
        console.error('Supabase campaign delete error:', errText);
        throw new Error('Supabase campaign delete failed');
      }

      res.json({ success: true, message: `Campaign ${id} deleted.` });
    } catch (err) {
      console.error('Error deleting campaign:', err.message);
      res.status(500).json({ success: false, error: 'Unable to delete campaign.' });
    }
  });

  return router;
}

module.exports = { createCampaignsRouter, deriveCampaignName, isGenericCampaignName };
