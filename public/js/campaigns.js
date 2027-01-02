(() => {
  let allCampaigns = [];
  let activeStatus = 'all';

  function toast(msg, type = 'ok') {
    if (typeof showToast === 'function') { showToast(msg, type); return; }
    const t = document.getElementById('toast');
    if (!t) return;
    t.querySelector('#toast-msg').textContent = msg;
    t.querySelector('i').className = `fa-solid fa-${type === 'ok' ? 'circle-check' : type === 'err' ? 'circle-xmark' : 'triangle-exclamation'}`;
    t.className = `toast show ${type}`;
    clearTimeout(t._t);
    t._t = setTimeout(() => { t.className = 'toast'; }, 2800);
  }

  function normStatus(c) {
    const s = String(c?.status || 'draft').toLowerCase();
    if (s.includes('sched')) return 'scheduled';
    if (s.includes('fail') || s.includes('err')) return 'failed';
    if (s.includes('comp') || s.includes('sent') || s.includes('done')) return 'completed';
    if ((Number(c?.sent_count) || 0) > 0 && s === 'draft') return 'completed';
    return 'draft';
  }

  function statusBadge(status) {
    const map = {
      draft: ['badge-blue', 'Draft'],
      scheduled: ['badge-gold', 'Scheduled'],
      completed: ['badge-green', 'Completed'],
      failed: ['badge-red', 'Failed']
    };
    const [cls, label] = map[status] || map.draft;
    return `<span class="badge ${cls}">${label}</span>`;
  }

  function updateCounts() {
    const counts = { all: allCampaigns.length, draft: 0, scheduled: 0, completed: 0, failed: 0 };
    for (const c of allCampaigns) counts[normStatus(c)] = (counts[normStatus(c)] || 0) + 1;
    for (const [k, v] of Object.entries(counts)) {
      const el = document.getElementById('cnt-' + k);
      if (el) el.textContent = String(v);
    }
  }

  function renderTable() {
    const tbody = document.getElementById('cmp-table-body');
    if (!tbody) return;
    const q = (document.getElementById('cmp-search')?.value || '').trim().toLowerCase();
    const rows = allCampaigns.filter(c => {
      if (activeStatus !== 'all' && normStatus(c) !== activeStatus) return false;
      if (!q) return true;
      return String(c.name || '').toLowerCase().includes(q) || String(c.subject || '').toLowerCase().includes(q);
    });

    if (!rows.length) {
      tbody.innerHTML = `<tr><td colspan="6"><div class="cmp-empty">
        <i class="fa-solid fa-paper-plane"></i>
        <p>${allCampaigns.length ? 'No campaigns match your current filter.' : 'No campaigns yet. Create your first email campaign!'}</p>
        ${allCampaigns.length ? '' : '<a href="composer.html" class="btn btn-primary btn-sm" style="margin-top:0.6rem"><i class="fa-solid fa-plus"></i> New campaign</a>'}
      </div></td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map(c => {
      const st = normStatus(c);
      const sent = Number(c.sent_count) || 0;
      const failed = Number(c.failed_count) || 0;
      const when = c.updated_at || c.created_at || c.updatedAt || c.createdAt;
      const whenStr = when ? new Date(when).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
      return `<tr>
        <td><strong>${esc(c.name || 'Untitled campaign')}</strong></td>
        <td style="color:var(--text2)">${esc(c.subject || '—')}</td>
        <td>${statusBadge(st)}</td>
        <td style="white-space:nowrap"><strong>${sent}</strong> / <span style="color:${failed ? 'var(--red2)' : 'var(--text2)'}">${failed}</span></td>
        <td style="white-space:nowrap;color:var(--text2)">${esc(whenStr)}</td>
        <td>
          <div class="cmp-actions">
            <button type="button" class="btn btn-primary btn-sm" data-open-cmp="${esc(c.id)}">Open</button>
            <button type="button" class="btn btn-outline btn-sm" data-dup-cmp="${esc(c.id)}">Duplicate</button>
            <button type="button" class="btn btn-outline btn-sm" data-del-cmp="${esc(c.id)}" style="color:var(--red2)">Delete</button>
          </div>
        </td>
      </tr>`;
    }).join('');

    tbody.querySelectorAll('[data-open-cmp]').forEach(btn => {
      btn.addEventListener('click', () => {
        localStorage.setItem('mf_active_campaign_id', btn.dataset.openCmp);
        location.href = 'composer.html';
      });
    });

    tbody.querySelectorAll('[data-dup-cmp]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const src = allCampaigns.find(x => String(x.id) === btn.dataset.dupCmp);
        if (!src) return;
        try {
          const headers = { ...(await getAuthHeaders()), 'Content-Type': 'application/json' };
          const res = await fetch(`${window.API_BASE_URL}/api/campaigns`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              name: `${src.name || 'Campaign'} (Copy)`,
              subject: src.subject || '',
              html: src.html || src.body || '',
              status: 'draft'
            })
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.success) throw new Error(data.error || 'Could not duplicate campaign.');
          toast('Campaign duplicated');
          loadCampaigns();
        } catch (err) {
          toast(err.message || 'Duplicate failed', 'err');
        }
      });
    });

    tbody.querySelectorAll('[data-del-cmp]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.delCmp;
        const ok = typeof window.mpConfirm === 'function'
          ? await window.mpConfirm({ title: 'Delete campaign?', message: 'This removes the campaign from your list. Past sent email totals are preserved.', confirmText: 'Delete', danger: true })
          : confirm('Delete this campaign?');
        if (!ok) return;
        try {
          const headers = await getAuthHeaders();
          const res = await fetch(`${window.API_BASE_URL}/api/campaigns/${encodeURIComponent(id)}`, { method: 'DELETE', headers });
          const data = await res.json().catch(() => ({}));
          if (!res.ok || !data.success) throw new Error(data.error || 'Could not delete campaign.');
          toast('Campaign deleted');
          loadCampaigns();
        } catch (err) {
          toast(err.message || 'Delete failed', 'err');
        }
      });
    });
  }

  async function loadCampaigns(showDone = false) {
    const tbody = document.getElementById('cmp-table-body');
    try {
      const headers = await getAuthHeaders();
      const res = await fetchAllPages(`${window.API_BASE_URL}/api/campaigns`, { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || 'Unable to load campaigns.');
      allCampaigns = Array.isArray(data.data) ? data.data : [];
      updateCounts();
      renderTable();
      if (showDone) toast('Campaigns refreshed');
    } catch (err) {
      if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--red);padding:2rem">${esc(err.message || 'Unable to load campaigns.')}</td></tr>`;
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('#cmp-status-tabs .cmp-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('#cmp-status-tabs .cmp-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        activeStatus = tab.dataset.status || 'all';
        renderTable();
      });
    });
    document.getElementById('cmp-search')?.addEventListener('input', () => renderTable());
    document.getElementById('btn-refresh-campaigns')?.addEventListener('click', () => loadCampaigns(true));
    if (!localStorage.getItem('mf_session')) return;
    loadCampaigns();
  });
})();
