/* ══════════════════════════════════════════════════════════
   MAILPILOT — Stats & Analytics Logic (Delivery-only)
   ══════════════════════════════════════════════════════════ */

let allDeliveryLogs = [];
let summaryStats = {};
let currentFilter = 'all';

// ── FETCH STATS FROM SERVER ────────────────────────────────
async function fetchStats() {
  const refreshBtn = document.getElementById('btn-refresh-stats');
  if (refreshBtn) {
    refreshBtn.disabled = true;
    refreshBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Refreshing...';
  }

  try {
    const headers = await getAuthHeaders();
    const response = await fetch(`${window.API_BASE_URL}/stats`, { headers });
    if (!response.ok) throw new Error('Server unavailable');

    const data = await response.json();
    if (data.success) {
      summaryStats = data.summary || {};
      allDeliveryLogs = (data.logs || []).filter(l => l.type === 'sent' || l.type === 'failed' || l.type === 'click');
      updateStatsCards();
      renderDeliveryFeed();
    } else {
      throw new Error('Bad response');
    }
  } catch (error) {
    showToast('Could not load delivery statistics.', 'err');
    document.getElementById('activity-feed-body').innerHTML = '<tr><td colspan="4">Delivery history unavailable. Try refreshing.</td></tr>';
  } finally {
    if (refreshBtn) {
      refreshBtn.disabled = false;
      refreshBtn.innerHTML = '<i class="fa-solid fa-arrows-rotate"></i> Refresh';
    }
  }
}

// ── UPDATE SUMMARY CARDS ───────────────────────────────────
function updateStatsCards() {
  const sent   = allDeliveryLogs.filter(l => l.type === 'sent').length;
  const failed = allDeliveryLogs.filter(l => l.type === 'failed').length;
  const total  = sent + failed;
  const rate   = total > 0 ? Math.round((sent / total) * 100) : null;

  const el = id => document.getElementById(id);
  if (el('stat-sent'))         el('stat-sent').textContent         = sent;
  if (el('stat-failed'))       el('stat-failed').textContent       = failed;
  if (el('stat-total'))        el('stat-total').textContent        = total;
  if (el('stat-success-rate')) el('stat-success-rate').textContent = rate !== null ? rate + '%' : '—';
  if (el('stat-opens'))        el('stat-opens').textContent        = summaryStats.uniqueOpens ?? 0;
  if (el('stat-open-rate'))    el('stat-open-rate').textContent    = sent > 0 ? `${summaryStats.openRate ?? 0}%` : '—';
  if (el('stat-clicks'))       el('stat-clicks').textContent       = summaryStats.totalClicks ?? allDeliveryLogs.filter(l => l.type === 'click').length;
  if (el('stat-click-rate'))   el('stat-click-rate').textContent   = sent > 0 ? `${summaryStats.clickRate ?? 0}%` : '—';

  // Progress bars
  const sentPct   = total > 0 ? Math.round((sent / total) * 100) : 0;
  const failedPct = total > 0 ? Math.round((failed / total) * 100) : 0;

  if (el('bar-sent'))        el('bar-sent').style.width        = sentPct + '%';
  if (el('bar-failed'))      el('bar-failed').style.width      = failedPct + '%';
  if (el('lbl-sent-pct'))    el('lbl-sent-pct').textContent    = sentPct + '%';
  if (el('lbl-failed-pct'))  el('lbl-failed-pct').textContent  = failedPct + '%';
}

// ── RENDER DELIVERY LOG TABLE ──────────────────────────────
function renderDeliveryFeed() {
  const tbody = document.getElementById('activity-feed-body');
  if (!tbody) return;

  const searchQuery = (document.getElementById('activity-search')?.value || '').toLowerCase().trim();

  const filtered = allDeliveryLogs.filter(log => {
    if (currentFilter !== 'all' && log.type !== currentFilter) return false;
    if (searchQuery) {
      return (log.email || '').toLowerCase().includes(searchQuery) ||
             (log.subject || '').toLowerCase().includes(searchQuery);
    }
    return true;
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="4" style="text-align:center;color:var(--text2);padding:2rem">
          ${allDeliveryLogs.length ? 'No deliveries match your filters.' : 'Delivery attempts will appear here after your first broadcast.'}
        </td>
      </tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(log => {
    const badge = log.type === 'sent'
      ? '<span class="badge badge-green"><i class="fa-solid fa-paper-plane"></i> Sent</span>'
      : log.type === 'click'
        ? '<span class="badge badge-blue"><i class="fa-solid fa-arrow-pointer"></i> Clicked</span>'
        : '<span class="badge badge-red"><i class="fa-solid fa-circle-xmark"></i> Failed</span>';
    const detail = log.type === 'click' && log.url
      ? `${esc(log.subject || 'Link')} · <span style="color:var(--accent)">${esc(log.url.slice(0, 60))}</span>`
      : esc(log.subject || '—');

    const dateStr = log.timestamp ? new Date(log.timestamp).toLocaleString() : '—';

    return `
      <tr>
        <td style="font-weight:600;color:var(--text)">${esc(log.email || '—')}</td>
        <td>${badge}</td>
        <td style="color:var(--text2);font-size:0.82rem">${detail}</td>
        <td style="color:var(--text2);font-size:0.8rem">${dateStr}</td>
      </tr>`;
  }).join('');
}

// ── CLEAR STATS ────────────────────────────────────────────
async function clearAllStats() {
  if (!confirm('Clear all delivery statistics? This cannot be undone.')) return;

  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch(`${window.API_BASE_URL}/clear-stats`, {
      method: 'POST',
      headers
    });
    if (response.ok) {
      showToast('Statistics cleared.');
      allDeliveryLogs = [];
      updateStatsCards();
      renderDeliveryFeed();
    } else {
      throw new Error();
    }
  } catch {
    showToast('Could not clear delivery history. Try again.', 'err');
  }
}

// ── INITIALIZE ─────────────────────────────────────────────
function initStats() {
  fetchStats();

  document.getElementById('btn-refresh-stats')?.addEventListener('click', fetchStats);
  document.getElementById('btn-clear-stats')?.addEventListener('click', clearAllStats);

  document.querySelectorAll('.feed-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.feed-filter').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentFilter = btn.dataset.filter;
      renderDeliveryFeed();
    });
  });

  document.getElementById('activity-search')?.addEventListener('input', renderDeliveryFeed);
}

document.addEventListener('DOMContentLoaded', initStats);
