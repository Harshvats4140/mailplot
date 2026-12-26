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
    const response = await fetchAllPages(`${window.API_BASE_URL}/stats`, { headers });
    if (!response.ok) throw new Error('Server unavailable');

    const data = await response.json();
    if (data.success) {
      summaryStats = data.summary || {};
      allDeliveryLogs = (data.logs || []).filter(l => ['sent', 'failed', 'open', 'click'].includes(l.type));
      updateStatsCards();
      renderCampaignBreakdown();
      renderDeliveryFeed();
    } else {
      throw new Error('Bad response');
    }
  } catch (error) {
    showToast('Could not load delivery statistics.', 'err');
    const feed = document.getElementById('activity-feed-body');
    feed.removeAttribute('aria-busy');
    renderRetryState(feed, { title: 'Delivery history unavailable', message: error.message, onRetry: fetchStats, colSpan: 4 });
    const breakdown = document.getElementById('campaign-breakdown-body');
    breakdown?.removeAttribute('aria-busy');
    if (breakdown) renderRetryState(breakdown, { title: 'Campaign analytics unavailable', message: error.message, onRetry: fetchStats, colSpan: 7 });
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

// ── PER-CAMPAIGN BREAKDOWN (OPENS, CLICKS, CTR) ────────────
function renderCampaignBreakdown() {
  const tbody = document.getElementById('campaign-breakdown-body');
  if (!tbody) return;
  tbody.removeAttribute('aria-busy');
  const map = new Map();
  for (const log of allDeliveryLogs) {
    const subj = (log.subject || '').trim() || '(No subject)';
    if (!map.has(subj)) {
      map.set(subj, {
        subject: subj,
        sent: 0,
        failed: 0,
        sentEmails: new Set(),
        openEmails: new Set(),
        clickEmails: new Set(),
        totalClicks: 0,
        latest: ''
      });
    }
    const row = map.get(subj);
    const em = String(log.email || '').toLowerCase();
    if (log.timestamp && log.timestamp > row.latest) row.latest = log.timestamp;
    if (log.type === 'sent') {
      row.sent++;
      if (em) row.sentEmails.add(em);
    } else if (log.type === 'failed') row.failed++;
    else if (log.type === 'open' && em) row.openEmails.add(em);
    else if (log.type === 'click') {
      row.totalClicks++;
      if (em) row.clickEmails.add(em);
    }
  }
  const rows = [...map.values()].sort((a, b) => String(b.latest).localeCompare(String(a.latest)));
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="7"><div class="empty-state"><i class="fa-solid fa-chart-column" aria-hidden="true"></i><strong>No campaign activity yet</strong><p>Send your first broadcast to see open and click analytics.</p></div></td></tr>';
    return;
  }
  tbody.innerHTML = rows.map(r => {
    const denom = r.sentEmails.size || r.sent;
    const openRate = denom > 0 ? Math.min(100, Math.round((r.openEmails.size / denom) * 100)) + '%' : '—';
    const ctr = denom > 0 ? Math.min(100, Math.round((r.clickEmails.size / denom) * 100)) + '%' : '—';
    return `<tr>
      <td style="font-weight:600;color:var(--text)">${esc(r.subject)}</td>
      <td>${r.sent}</td>
      <td>${r.openEmails.size}</td>
      <td><span class="badge badge-gold">${openRate}</span></td>
      <td>${r.totalClicks}</td>
      <td><span class="badge badge-blue">${ctr}</span></td>
      <td style="color:${r.failed ? 'var(--red)' : 'var(--text2)'}">${r.failed}</td>
    </tr>`;
  }).join('');
}

// ── RENDER DELIVERY LOG TABLE ──────────────────────────────
function renderDeliveryFeed() {
  const tbody = document.getElementById('activity-feed-body');
  if (!tbody) return;
  tbody.removeAttribute('aria-busy');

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
    const title = allDeliveryLogs.length ? 'No deliveries match these filters' : 'No delivery activity yet';
    const message = allDeliveryLogs.length ? 'Try changing the search or event filter.' : 'Your broadcast attempts will appear here.';
    tbody.innerHTML = `<tr><td colspan="4"><div class="empty-state"><i class="fa-solid ${allDeliveryLogs.length ? 'fa-filter' : 'fa-paper-plane'}" aria-hidden="true"></i><strong>${title}</strong><p>${message}</p></div></td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(log => {
    const badge = log.type === 'sent'
      ? '<span class="badge badge-green"><i class="fa-solid fa-paper-plane"></i> Sent</span>'
      : log.type === 'open'
        ? '<span class="badge badge-gold"><i class="fa-solid fa-envelope-open-text"></i> Opened</span>'
        : log.type === 'click'
          ? '<span class="badge badge-blue"><i class="fa-solid fa-arrow-pointer"></i> Clicked</span>'
          : '<span class="badge badge-red"><i class="fa-solid fa-circle-xmark"></i> Failed</span>';
    const detail = log.type === 'click' && log.url
      ? `${esc(log.subject || 'Link')} · <span style="color:var(--accent)">${esc(log.url.slice(0, 60))}</span>`
      : esc(log.subject || '—');

    const dateStr = log.timestamp ? new Date(log.timestamp).toLocaleString() : '—';

    return `
      <tr>
        <td style="font-weight:600;color:var(--text)">${window.contactEmailMarkup(log.email || '—')}</td>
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
      summaryStats = {};
      updateStatsCards();
      renderCampaignBreakdown();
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

  document.getElementById('activity-search')?.addEventListener('input', debounce(renderDeliveryFeed, 180));
}

document.addEventListener('DOMContentLoaded', initStats);
