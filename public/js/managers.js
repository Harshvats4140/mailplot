/* ══════════════════════════════════════════════════════════
   MAILPILOT — Per-User / Per-Campaign Managers UI
   Any user can add/remove Managers for a specific campaign
   (or all of their campaigns) without affecting other users.
   ══════════════════════════════════════════════════════════ */
(() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  let ownCampaigns = [];

  async function apiHeaders(extra = {}) {
    if (typeof window.getAuthHeaders === 'function') {
      return window.getAuthHeaders(extra);
    }
    const client = typeof window.initSupabaseClient === 'function' ? window.initSupabaseClient() : null;
    const { data } = client ? await client.auth.getSession() : { data: {} };
    const token = data?.session?.access_token;
    return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
  }

  function notify(msg, type = 'ok') {
    if (typeof window.showToast === 'function') return window.showToast(msg, type);
    const toast = document.getElementById('toast');
    const txt = document.getElementById('toast-msg');
    if (toast && txt) {
      txt.textContent = msg;
      toast.classList.add('show');
      setTimeout(() => toast.classList.remove('show'), 3200);
    }
  }

  async function loadCampaignOptions() {
    const sel = document.getElementById('mgr-scope-select');
    if (!sel) return;
    try {
      const headers = await apiHeaders();
      const res = await fetchAllPages(`${window.API_BASE_URL}/api/campaigns`, { headers });
      const data = await res.json().catch(() => ({}));
      ownCampaigns = (data?.data || []).filter(c => c.accessRole !== 'manager');
    } catch {
      ownCampaigns = [];
    }
    sel.innerHTML = `<option value="__all__">All my campaigns</option>` +
      ownCampaigns.map(c => `<option value="${esc(c.id)}">${esc(c.name || c.subject || c.id)}</option>`).join('');
  }

  function renderMyGrants(grants) {
    const body = document.getElementById('mgr-my-list');
    if (!body) return;
    if (!grants.length) {
      body.innerHTML = '<div style="font-size:0.82rem;color:var(--text2);padding:0.75rem 0">No managers added yet. Invite a teammate above to collaborate on a campaign.</div>';
      return;
    }
    body.innerHTML = grants.map(g => {
      const scopeBadge = g.scope === 'all'
        ? '<span class="badge" style="background:rgba(79,142,247,0.14);color:var(--accent);font-size:0.7rem;padding:2px 8px;border-radius:99px">All campaigns</span>'
        : `<span class="badge" style="background:rgba(34,211,163,0.14);color:var(--green,#22d3a3);font-size:0.7rem;padding:2px 8px;border-radius:99px">${esc(g.campaignName || g.campaignId)}</span>`;
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;padding:0.65rem 0;border-bottom:1px solid var(--border);flex-wrap:wrap">
          <div>
            <div style="font-size:0.86rem;font-weight:600">${esc(g.managerEmail)}</div>
            <div style="margin-top:0.2rem;display:flex;align-items:center;gap:0.45rem;font-size:0.74rem;color:var(--text2)">${scopeBadge}<span>Can edit &amp; manage</span></div>
          </div>
          <button type="button" class="btn btn-danger btn-sm" data-mgr-remove="${esc(g.id)}"><i class="fa-solid fa-user-minus"></i> Remove</button>
        </div>`;
    }).join('');
  }

  function renderManagedByMe(grants) {
    const body = document.getElementById('mgr-shared-list');
    if (!body) return;
    if (!grants.length) {
      body.innerHTML = '<div style="font-size:0.82rem;color:var(--text2);padding:0.75rem 0">You are not currently assigned as Manager on anyone else’s campaign.</div>';
      return;
    }
    body.innerHTML = grants.map(g => {
      const scopeLabel = g.scope === 'all' ? 'All campaigns' : esc(g.campaignName || g.campaignId);
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:0.75rem;padding:0.65rem 0;border-bottom:1px solid var(--border);flex-wrap:wrap">
          <div>
            <div style="font-size:0.86rem;font-weight:600">${scopeLabel}</div>
            <div style="font-size:0.74rem;color:var(--text2)">Owned by ${esc(g.ownerName || g.ownerEmail)} (${esc(g.ownerEmail)})</div>
          </div>
          <div style="display:flex;gap:0.4rem">
            <a href="composer.html" class="btn btn-outline btn-sm">Open</a>
            <button type="button" class="btn btn-outline btn-sm" data-mgr-leave="${esc(g.id)}">Leave</button>
          </div>
        </div>`;
    }).join('');
  }

  async function refreshManagers() {
    try {
      const headers = await apiHeaders();
      const res = await fetchAllPages(`${window.API_BASE_URL}/api/managers`, { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || 'Could not load managers.');
      renderMyGrants(data.myGrants || []);
      renderManagedByMe(data.managedByMe || []);
    } catch (err) {
      const el = document.getElementById('mgr-my-list');
      if (el) el.innerHTML = `<div style="font-size:0.8rem;color:var(--red2,#f25c6e)">${esc(err.message)}</div>`;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('form-add-manager');
    if (!form) return;

    loadCampaignOptions();
    refreshManagers();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const emailInput = document.getElementById('mgr-email-input');
      const scopeSel = document.getElementById('mgr-scope-select');
      const submitBtn = document.getElementById('mgr-add-btn');
      const email = (emailInput?.value || '').trim().toLowerCase();
      const val = scopeSel?.value || '__all__';
      const scope = val === '__all__' ? 'all' : 'campaign';
      const campaign = ownCampaigns.find(c => c.id === val);
      if (!email) return;
      if (submitBtn) submitBtn.disabled = true;
      try {
        const headers = await apiHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch(`${window.API_BASE_URL}/api/managers`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            email,
            scope,
            campaignId: scope === 'campaign' ? val : '',
            campaignName: scope === 'campaign' ? (campaign?.name || val) : ''
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          notify(data.error || 'Failed to add manager.', 'err');
          return;
        }
        if (emailInput) emailInput.value = '';
        notify(`Added ${email} as Manager`);
        refreshManagers();
      } catch (err) {
        notify(err.message || 'Network error', 'err');
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });

    document.getElementById('card-campaign-managers')?.addEventListener('click', async (event) => {
      const remBtn = event.target.closest('[data-mgr-remove]');
      const leaveBtn = event.target.closest('[data-mgr-leave]');
      if (!remBtn && !leaveBtn) return;
      const headers = await apiHeaders();
      try {
        if (remBtn) {
          const id = remBtn.dataset.mgrRemove;
          const res = await fetch(`${window.API_BASE_URL}/api/managers/${encodeURIComponent(id)}`, { method: 'DELETE', headers });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.success) throw new Error(data.error || 'Could not remove manager.');
          notify('Manager removed');
        } else if (leaveBtn) {
          const id = leaveBtn.dataset.mgrLeave;
          const res = await fetch(`${window.API_BASE_URL}/api/managers/${encodeURIComponent(id)}/leave`, { method: 'POST', headers });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.success) throw new Error(data.error || 'Could not leave campaign.');
          notify('Left Manager role');
        }
        refreshManagers();
      } catch (err) {
        notify(err.message || 'Action failed', 'err');
      }
    });
  });
})();
