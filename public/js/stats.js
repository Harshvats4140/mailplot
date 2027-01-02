/* ══════════════════════════════════════════════════════════
   MAILPILOT — Stats & Analytics Logic (Delivery-only)
   ══════════════════════════════════════════════════════════ */

let allDeliveryLogs = [];
let summaryStats = {};
let currentFilter = 'all';
let trackingUnlocked = true;
const FEED_PAGE_SIZE = 50;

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
    if (typeof data.trackingUnlocked === 'boolean') {
      trackingUnlocked = data.trackingUnlocked;
    } else {
      try {
        const sub = await workspaceRequest('/api/subscription');
        const pid = String(sub?.current?.plan || 'free').toLowerCase();
        trackingUnlocked = ['campaigns', 'unlimited-month', 'unlimited-year', 'pro', 'premium', 'business', 'enterprise'].includes(pid);
      } catch { /* keep default */ }
    }
    if (data.success) {
      summaryStats = data.summary || {};
      allDeliveryLogs = (data.logs || []).filter(l => ['sent', 'failed', 'open', 'click'].includes(l.type));
      updateStatsCards();
      renderAnalyticsCharts();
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

  const sentLogs   = allDeliveryLogs.filter(l => l.type === 'sent');
  const openLogs   = allDeliveryLogs.filter(l => l.type === 'open');
  const clickLogs  = allDeliveryLogs.filter(l => l.type === 'click');
  const uniqueSent   = Number(summaryStats.uniqueSent) || new Set(sentLogs.map(l => String(l.email || '').toLowerCase()).filter(Boolean)).size || sent;
  const uniqueOpens  = Math.max(Number(summaryStats.uniqueOpens) || 0, new Set(openLogs.map(l => String(l.email || '').toLowerCase()).filter(Boolean)).size);
  const uniqueClicks = Math.max(Number(summaryStats.uniqueClicks) || 0, new Set(clickLogs.map(l => String(l.email || '').toLowerCase()).filter(Boolean)).size);
  const totalClicks  = Math.max(Number(summaryStats.totalClicks) || 0, clickLogs.length);
  const rateDenom    = sent || uniqueSent;
  const openRate     = rateDenom > 0 ? Math.min(100, Math.round((uniqueOpens / rateDenom) * 100)) : 0;
  const clickRate    = rateDenom > 0 ? Math.min(100, Math.round((uniqueClicks / rateDenom) * 100)) : 0;

  const el = id => document.getElementById(id);
  if (el('stat-sent'))         el('stat-sent').textContent         = sent;
  if (el('stat-failed'))       el('stat-failed').textContent       = failed;
  if (el('stat-total'))        el('stat-total').textContent        = total;
  if (el('stat-success-rate')) el('stat-success-rate').textContent = rate !== null ? rate + '%' : '—';
  if (el('stat-opens'))        el('stat-opens').textContent        = trackingUnlocked ? uniqueOpens : '—';
  if (el('stat-open-rate'))    el('stat-open-rate').textContent    = !trackingUnlocked ? '🔒 Locked' : (sent > 0 ? `${openRate}%` : '—');
  if (el('stat-clicks'))       el('stat-clicks').textContent       = trackingUnlocked ? totalClicks : '—';
  if (el('stat-click-rate'))   el('stat-click-rate').textContent   = !trackingUnlocked ? '🔒 Locked' : (sent > 0 ? `${clickRate}%` : '—');

  const existingBanner = document.getElementById('stats-tracking-lock-banner');
  if (!trackingUnlocked && !existingBanner) {
    const grid = document.querySelector('.stats-grid') || document.querySelector('.stats-page');
    if (grid) {
      const banner = document.createElement('div');
      banner.id = 'stats-tracking-lock-banner';
      banner.style.cssText = 'box-sizing:border-box;width:100%;max-width:100%;grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 14px;padding:12px 16px;margin:0 0 16px;border-radius:12px;border:1px solid var(--accent);background:var(--tint);font-size:13.5px;color:var(--text);';
      banner.innerHTML = '<span style="flex:1 1 260px;min-width:0"><strong>🔒 Open &amp; click tracking is locked on your current plan.</strong> Upgrade to <strong>Campaign tools (₹449 / 30 days)</strong> or <strong>Unlimited</strong> to unlock live open rates, click rates, and link analytics.</span><a class="btn btn-primary btn-sm" style="white-space:nowrap;flex-shrink:0" href="plans.html">Upgrade plan →</a>';
      grid.parentNode.insertBefore(banner, grid);
    }
  } else if (trackingUnlocked && existingBanner) {
    existingBanner.remove();
  }

  // Progress bars
  const sentPct   = total > 0 ? Math.round((sent / total) * 100) : 0;
  const failedPct = total > 0 ? Math.round((failed / total) * 100) : 0;

  document.querySelectorAll('.feed-filter[data-filter="open"], .feed-filter[data-filter="click"]').forEach(btn => {
    btn.hidden = !trackingUnlocked;
    btn.style.display = trackingUnlocked ? '' : 'none';
  });

  if (el('bar-sent'))        el('bar-sent').style.width        = sentPct + '%';
  if (el('bar-failed'))      el('bar-failed').style.width      = failedPct + '%';
  if (el('lbl-sent-pct'))    el('lbl-sent-pct').textContent    = sentPct + '%';
  if (el('lbl-failed-pct'))  el('lbl-failed-pct').textContent  = failedPct + '%';
}

// ── INTERACTIVE ANALYTICS CHARTS (Chart.js) ───────────────
let _statsCharts = { timeline: null, donut: null, compare: null };

function destroyStatsCharts() {
  for (const k of Object.keys(_statsCharts)) {
    if (_statsCharts[k]) {
      try { _statsCharts[k].destroy(); } catch {}
      _statsCharts[k] = null;
    }
  }
}

function getChartTheme() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name, fb) => cs.getPropertyValue(name).trim() || fb;
  return {
    text: v('--text', '#0f172a'),
    muted: v('--text2', '#64748b'),
    border: v('--border', '#e2e8f0'),
    accent: v('--accent', '#2453dd'),
    green: v('--green', '#12805a'),
    red: v('--red', '#c73743'),
    surface: v('--bg2', '#ffffff')
  };
}

function renderAnalyticsCharts() {
  if (typeof window.Chart !== 'function') return;
  destroyStatsCharts();
  const theme = getChartTheme();

  // 1. Timeline (Sent vs Failed by day)
  const dayMap = new Map();
  for (const l of allDeliveryLogs) {
    if (l.type !== 'sent' && l.type !== 'failed') continue;
    const day = l.timestamp ? String(l.timestamp).slice(0, 10) : 'Unknown';
    if (!dayMap.has(day)) dayMap.set(day, { sent: 0, failed: 0 });
    dayMap.get(day)[l.type]++;
  }
  const days = Array.from(dayMap.keys()).sort();
  const dayLabels = days.map(d => {
    if (d === 'Unknown') return d;
    const dt = new Date(d + 'T00:00:00');
    return Number.isNaN(dt.getTime()) ? d : dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  });
  const tlCanvas = document.getElementById('chart-timeline');
  if (tlCanvas) {
    _statsCharts.timeline = new window.Chart(tlCanvas, {
      type: 'bar',
      data: {
        labels: dayLabels.length ? dayLabels : ['No data'],
        datasets: [
          {
            label: 'Sent',
            data: days.length ? days.map(d => dayMap.get(d).sent) : [0],
            backgroundColor: theme.accent,
            borderRadius: 6,
            maxBarThickness: 36
          },
          {
            label: 'Failed',
            data: days.length ? days.map(d => dayMap.get(d).failed) : [0],
            backgroundColor: theme.red,
            borderRadius: 6,
            maxBarThickness: 36
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: theme.muted, boxWidth: 12 } }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: theme.muted } },
          y: { beginAtZero: true, grid: { color: theme.border }, ticks: { color: theme.muted, precision: 0 } }
        }
      }
    });
  }

  // 2. Delivery Breakdown Doughnut
  const sent = allDeliveryLogs.filter(l => l.type === 'sent').length;
  const failed = allDeliveryLogs.filter(l => l.type === 'failed').length;
  const total = sent + failed;
  const pctEl = document.getElementById('chart-donut-pct');
  if (pctEl) pctEl.textContent = total > 0 ? Math.round((sent / total) * 100) + '%' : '—';
  const donutCanvas = document.getElementById('chart-delivery-donut');
  if (donutCanvas) {
    const hasData = total > 0;
    _statsCharts.donut = new window.Chart(donutCanvas, {
      type: 'doughnut',
      data: {
        labels: hasData ? [`Delivered (${sent})`, `Failed (${failed})`] : ['No attempts yet'],
        datasets: [{
          data: hasData ? [sent, failed] : [1],
          backgroundColor: hasData ? [theme.green, theme.red] : [theme.border],
          borderWidth: 2,
          borderColor: theme.surface,
          hoverOffset: 5
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '70%',
        plugins: {
          legend: { position: 'bottom', labels: { color: theme.text, boxWidth: 12, padding: 14, font: { size: 12, weight: '600' } } }
        }
      }
    });
  }

  // 3. Campaign Comparison (Sent vs Failed per campaign)
  const cmpMap = new Map();
  for (const l of allDeliveryLogs) {
    if (l.type !== 'sent' && l.type !== 'failed') continue;
    const subj = (l.subject || '').trim() || '(No subject)';
    const key = l.campaign ? 'c:' + l.campaign : 's:' + subj;
    if (!cmpMap.has(key)) cmpMap.set(key, { label: subj.length > 22 ? subj.slice(0, 22) + '…' : subj, sent: 0, failed: 0 });
    cmpMap.get(key)[l.type]++;
  }
  const cmps = Array.from(cmpMap.values()).slice(0, 8);
  const cmpCanvas = document.getElementById('chart-campaign-compare');
  if (cmpCanvas) {
    _statsCharts.compare = new window.Chart(cmpCanvas, {
      type: 'bar',
      data: {
        labels: cmps.length ? cmps.map(c => c.label) : ['No campaigns'],
        datasets: [
          {
            label: 'Sent',
            data: cmps.length ? cmps.map(c => c.sent) : [0],
            backgroundColor: theme.green,
            borderRadius: 6,
            maxBarThickness: 32
          },
          {
            label: 'Failed',
            data: cmps.length ? cmps.map(c => c.failed) : [0],
            backgroundColor: theme.red,
            borderRadius: 6,
            maxBarThickness: 32
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { labels: { color: theme.muted, boxWidth: 12 } }
        },
        scales: {
          x: { grid: { display: false }, ticks: { color: theme.muted } },
          y: { beginAtZero: true, grid: { color: theme.border }, ticks: { color: theme.muted, precision: 0 } }
        }
      }
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    setTimeout(renderAnalyticsCharts, 60);
  });
});

// ── PER-CAMPAIGN BREAKDOWN (OPENS, CLICKS, CTR) ────────────
function renderCampaignBreakdown() {
  const tbody = document.getElementById('campaign-breakdown-body');
  if (!tbody) return;
  tbody.removeAttribute('aria-busy');
  const map = new Map();
  for (const log of allDeliveryLogs) {
    const subj = (log.subject || '').trim() || '(No subject)';
    const key = log.campaign ? 'campaign:' + log.campaign : 'subject:' + subj;
    if (!map.has(key)) {
      map.set(key, {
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
    const row = map.get(key);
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
    const denom = r.sent || r.sentEmails.size;
    const openRate = denom > 0 ? Math.min(100, Math.round((r.openEmails.size / denom) * 100)) + '%' : '—';
    const ctr = denom > 0 ? Math.min(100, Math.round((r.clickEmails.size / denom) * 100)) + '%' : '—';
    return `<tr>
      <td style="font-weight:600;color:var(--text)">${esc(r.subject)}</td>
      <td data-label="Sent">${r.sent}</td>
      <td data-label="Unique opens">${trackingUnlocked ? r.openEmails.size : '—'}</td>
      <td data-label="Open rate"><span class="badge badge-gold">${trackingUnlocked ? openRate : '🔒 Locked'}</span></td>
      <td data-label="Clicks">${trackingUnlocked ? r.totalClicks : '—'}</td>
      <td data-label="CTR"><span class="badge badge-blue">${trackingUnlocked ? ctr : '🔒 Locked'}</span></td>
      <td data-label="Failed" style="color:${r.failed ? 'var(--red)' : 'var(--text2)'}">${r.failed}</td>
    </tr>`;
  }).join('');

  // Top clicked links card (only on plans with tracking unlocked)
  const existingLinks = document.getElementById('stats-top-links-panel');
  const linkCounts = new Map();
  if (trackingUnlocked) {
    for (const log of allDeliveryLogs) {
      if (log.type === 'click' && log.url) {
        const u = String(log.url).trim();
        linkCounts.set(u, (linkCounts.get(u) || 0) + 1);
      }
    }
  }
  const topLinks = [...linkCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (trackingUnlocked && topLinks.length > 0) {
    const totalLinkClicks = topLinks.reduce((s, [, c]) => s + c, 0) || 1;
    let panel = existingLinks;
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'stats-top-links-panel';
      panel.className = 'panel';
      panel.style.marginTop = '16px';
      tbody.closest('.panel')?.after(panel);
    }
    panel.innerHTML = `<div class="panel-head"><span class="panel-title"><i class="fa-solid fa-link"></i> Top clicked links</span></div>
      <div style="overflow-x:auto"><table class="stats-log-table"><thead><tr><th>Link URL</th><th style="width:90px">Clicks</th><th style="width:90px">Share</th></tr></thead><tbody>${
        topLinks.map(([url, count]) => `<tr><td style="overflow-wrap:anywhere;color:var(--accent)">${esc(url)}</td><td><strong>${count}</strong></td><td>${Math.round((count / totalLinkClicks) * 100)}%</td></tr>`).join('')
      }</tbody></table></div>`;
  } else if (existingLinks) {
    existingLinks.remove();
  }
}

// ── RENDER DELIVERY LOG TABLE ──────────────────────────────
function renderDeliveryFeed() {
  const tbody = document.getElementById('activity-feed-body');
  if (!tbody) return;
  tbody.removeAttribute('aria-busy');

  const searchQuery = (document.getElementById('activity-search')?.value || '').toLowerCase().trim();

  const filtered = allDeliveryLogs.filter(log => {
    if (!trackingUnlocked && (log.type === 'open' || log.type === 'click')) return false;
    if (currentFilter !== 'all' && log.type !== currentFilter) return false;
    if (searchQuery) {
      return (log.email || '').toLowerCase().includes(searchQuery) ||
             (log.subject || '').toLowerCase().includes(searchQuery);
    }
    return true;
  });

  const more = document.getElementById('feed-more');
  if (more) {
    more.hidden = filtered.length <= FEED_PAGE_SIZE;
    more.onclick = null;
  }
  if (filtered.length === 0) {
    const title = allDeliveryLogs.length ? 'No deliveries match these filters' : 'No delivery activity yet';
    const message = allDeliveryLogs.length ? 'Try changing the search or event filter.' : 'Your broadcast attempts will appear here.';
    tbody.innerHTML = `<tr><td colspan="4"><div class="empty-state"><i class="fa-solid ${allDeliveryLogs.length ? 'fa-filter' : 'fa-paper-plane'}" aria-hidden="true"></i><strong>${title}</strong><p>${message}</p></div></td></tr>`;
    return;
  }

  function eventRow(log) {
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
  }
  let shown = 0;
  function showMore() {
    const rows = filtered.slice(shown, shown + FEED_PAGE_SIZE);
    tbody.insertAdjacentHTML('beforeend', rows.map(eventRow).join(''));
    shown += rows.length;
    if (more) {
      more.hidden = shown >= filtered.length;
      more.textContent = `Show more (${shown.toLocaleString()} of ${filtered.length.toLocaleString()})`;
    }
  }
  tbody.replaceChildren();
  if (more) more.onclick = showMore;
  showMore();
}

// ── CLEAR STATS ────────────────────────────────────────────
async function clearAllStats() {
  const ok = await window.mpConfirm({
    title: 'Clear delivery statistics?',
    message: 'This clears your delivery logs, open rates, and click rates. Your monthly email quota limit will remain unchanged.',
    confirmText: 'Clear stats',
    danger: true
  });
  if (!ok) return;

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
      renderAnalyticsCharts();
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
function exportStatsCSV() {
  const rows = allDeliveryLogs.filter(l => trackingUnlocked || (l.type !== 'open' && l.type !== 'click'));
  if (!rows.length) {
    if (typeof showToast === 'function') showToast('No delivery data to export yet.', 'warn');
    return;
  }
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  let csv = 'email,status,subject,url,timestamp\n';
  for (const l of rows) {
    csv += [q(l.email), q(l.type), q(l.subject), q(l.url || ''), q(l.timestamp ? new Date(l.timestamp).toISOString() : '')].join(',') + '\n';
  }
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `mailpilot_analytics_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  if (typeof showToast === 'function') showToast('Analytics CSV exported!');
}

function initStats() {
  const refreshBtn = document.getElementById('btn-refresh-stats');
  if (refreshBtn && !document.getElementById('btn-export-stats-csv')) {
    const expBtn = document.createElement('button');
    expBtn.type = 'button';
    expBtn.id = 'btn-export-stats-csv';
    expBtn.className = 'btn btn-outline btn-sm';
    expBtn.innerHTML = '<i class="fa-solid fa-download"></i> Export CSV';
    expBtn.addEventListener('click', exportStatsCSV);
    refreshBtn.before(expBtn);
  }
  fetchStats();

  document.getElementById('btn-refresh-stats')?.addEventListener('click', fetchStats);
  document.getElementById('btn-clear-stats')?.addEventListener('click', clearAllStats);

  document.querySelectorAll('.feed-filter').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.classList.contains('active')));
    btn.addEventListener('click', () => {
      document.querySelectorAll('.feed-filter').forEach(b => {
        b.classList.toggle('active', b === btn);
        b.setAttribute('aria-pressed', String(b === btn));
      });
      currentFilter = btn.dataset.filter;
      renderDeliveryFeed();
    });
  });

  document.getElementById('activity-search')?.addEventListener('input', debounce(renderDeliveryFeed, 180));
}

document.addEventListener('DOMContentLoaded', initStats);
