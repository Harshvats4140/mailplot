/* ═══════════════════════════════════════
   DASHBOARD CONTROLLER
═══════════════════════════════════════ */
let campaignChart;
let calDate = new Date();
let dispatchLogs = [];

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('show-campaigns').onclick = () => document.getElementById('btn-manage-campaigns').click();
  document.getElementById('chart-days').onchange = () => renderCampaignsChart(dispatchLogs);
  document.getElementById('theme-toggle').addEventListener('click', () => renderCampaignsChart(dispatchLogs));
  calDate.setDate(1);
  renderCalendar();
  for (const [id, step] of [['cal-prev', -1], ['cal-next', 1]]) {
    document.getElementById(id).onclick = () => {
      calDate.setMonth(calDate.getMonth() + step);
      renderCalendar();
    };
  }
  refreshAll();
});

async function refreshAll() {
  await loadSupabaseConfig();
  const client = initSupabaseClient();
  const user = (await client?.auth.getSession())?.data?.session?.user;
  const name = user?.user_metadata?.full_name?.trim().split(/\s+/)[0] || user?.email?.split('@')[0];
  document.getElementById('hero-username').textContent = name ? ', ' + name : '';
  const members = STATE.members.filter(member => !member.is_deleted);
  document.getElementById('stat-contacts').textContent = members.length.toLocaleString();
  const recent = document.getElementById('recent-contacts-list');
  if (window.memberDirectoryLoaded || members.length) renderRecentSubscribers(members);
  else if (recent) recent.setAttribute('aria-busy', 'true');
  await Promise.all([fetchCampaignsFromSupabase(), fetchServerStats(), fetchAuditLogs(), renderSmtpInfo()]);
  document.getElementById('stat-campaigns').textContent = STATE.campaigns.length.toLocaleString();
}

// Populate sending connection details dynamically from server settings
async function renderSmtpInfo() {
  let hostLabel = 'Connection', portLabel = 'Status';
  let host = 'Not connected', port = '—', user = '—';
  try {
    const headers = await getAuthHeaders();
    const res = await apiFetch(`${window.API_BASE_URL}/api/settings`, { headers });
    if (res.ok) {
      const data = await res.json();
      if (data.success && data.settings) {
        const s = data.settings;
        if (s.outlookConnected && (s.sendMethod === 'outlook-oauth' || (!s.gmailConnected && !s.zohoConnected))) {
          host = 'Outlook';
          port = 'Connected';
          user = s.outlookEmail || s.fromEmail || '—';
        } else if (s.zohoConnected && (s.sendMethod === 'zoho-oauth' || !s.gmailConnected)) {
          host = 'Zoho Mail';
          port = 'Connected';
          user = s.zohoEmail || s.fromEmail || '—';
        } else if (s.gmailConnected) {
          host = 'Gmail';
          port = 'Connected';
          user = s.gmailEmail || s.fromEmail || '—';
        } else if (s.smtpHost) {
          hostLabel = 'SMTP host';
          portLabel = 'Port';
          host = s.smtpHost;
          port = s.smtpPort || '587';
          user = s.fromEmail || s.smtpUser || '—';
        }
      }
    }
  } catch (e) {}

  document.getElementById('meta-host-label').textContent = hostLabel;
  document.getElementById('meta-port-label').textContent = portLabel;
  document.getElementById('meta-host').textContent = host;
  document.getElementById('meta-port').textContent = port;
  document.getElementById('meta-sender').textContent = user;
}

function renderRecentSubscribers(members) {
  const el = document.getElementById('recent-contacts-list');
  el.removeAttribute('aria-busy');
  el.classList.remove('skeleton-stack');
  if (!members.length) {
    el.innerHTML = '<div class="empty-state"><i class="fa-solid fa-users" aria-hidden="true"></i><strong>No members yet</strong><p>Add contacts to see your newest subscribers here.</p><a class="btn btn-outline btn-sm" href="members.html">Add members</a></div>';
    return;
  }
  const newestList = members.slice(-5).reverse();

  el.innerHTML = newestList.map(m => {
    const initials = (m.name || '?').trim().split(/\s+/).map(x => x[0]).join('').substring(0, 2).toUpperCase();
    return `
      <div class="contact-item">
        <div class="contact-avatar" style="background:${avatarColor(m.name)};">${esc(initials)}</div>
        <div class="contact-info">
          <div class="contact-name">${esc(m.name)}</div>
          <div class="contact-email">${window.contactEmailMarkup(m.email)}</div>
        </div>
        <div class="contact-tag">${esc(m.group || 'General')}</div>
      </div>
    `;
  }).join('');
}
window.onMemberDirectoryUnavailable = () => {
  const recent = document.getElementById('recent-contacts-list');
  renderRetryState(recent, {
    title: 'Contacts are unavailable',
    message: 'Check your connection and retry loading the directory.',
    onRetry: fetchMembersFromSupabase
  });
};

// Fetch live statistics from server backend
async function fetchServerStats() {
  try {
    const headers = await getAuthHeaders();
    const response = await fetchAllPages(`${window.API_BASE_URL}/stats`, { headers });
    if (!response.ok) throw new Error('Failed to fetch server stats');
    const data = await response.json();

    if (!data.success) throw new Error('No statistics');
    const logs = data.logs || [];
    const sent = data.summary.totalSent;
    const total = sent + logs.filter(log => log.type === 'failed').length;
    document.getElementById('stat-sent').textContent = sent.toLocaleString();
    document.getElementById('stat-rate').textContent = total ? Math.round(sent / total * 100) + '%' : '—';
    renderCampaignsTable(getCampaignsFromLogs(logs));
    renderCampaignsChart(logs);
  } catch (e) {
    renderCampaignsTable(null);
    renderCampaignsChart(null);
  }
}

// Group logs by subject to build campaign-level statistics
function getCampaignsFromLogs(logs) {
  const cmap = new Map();
  // Reverse to traverse oldest first (capturing the earliest dispatch date)
  const sortedLogs = logs.slice().reverse();

  sortedLogs.forEach(l => {
    if (!l.subject) return;
    const key = l.subject;
    if (!cmap.has(key)) {
      cmap.set(key, {
        name: key,
        subject: key,
        recipients: 0,
        sent: 0,
        opened: 0,
        clicked: 0,
        created: l.timestamp ? new Date(l.timestamp).toLocaleDateString('en', { month: 'short', day: 'numeric' }) : 'N/A',
        timestamp: l.timestamp ? new Date(l.timestamp).getTime() : 0
      });
    }
    const camp = cmap.get(key);
    if (l.type === 'sent') {
      camp.recipients++;
      camp.sent++;
    } else if (l.type === 'open') {
      camp.opened++;
    } else if (l.type === 'click') {
      camp.clicked++;
    }
  });

  return Array.from(cmap.values()).sort((a, b) => b.timestamp - a.timestamp);
}

// Render stats table
function renderCampaignsTable(campaignsList) {
  const tbody = document.getElementById('campaign-table-body');
  if (!tbody) return;
  tbody.removeAttribute('aria-busy');

  if (campaignsList === null) {
    renderRetryState(tbody, {
      title: 'Campaign activity is unavailable',
      message: 'Your campaign statistics could not load.',
      onRetry: fetchServerStats,
      colSpan: 4
    });
    return;
  }
  if (!campaignsList?.length) {
    tbody.innerHTML = `<tr><td colspan="4"><div class="empty-state"><i class="fa-solid fa-paper-plane" aria-hidden="true"></i><strong>No campaigns yet</strong><p>Your first broadcast will show up here.</p><a class="btn btn-outline btn-sm" href="broadcast.html">Create a broadcast</a></div></td></tr>`;
    return;
  }

  tbody.innerHTML = campaignsList.slice(0, 5).map(c => {

    return `
      <tr>
        <td class="td-primary">${esc(c.name)}</td>
        <td>${c.recipients}</td>
        <td>${c.opened}</td>

        <td>${c.created}</td>
      </tr>
    `;
  }).join('');
}

function renderCampaignsChart(logs) {
  dispatchLogs = logs;
  const days = Number(document.getElementById('chart-days').value);
  const totals = new Map();
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date();
    day.setDate(day.getDate() - i);
    totals.set(day.toDateString(), 0);
  }
  for (const log of logs || []) {
    const key = new Date(log.timestamp).toDateString();
    if (log.type === 'sent' && totals.has(key)) totals.set(key, totals.get(key) + 1);
  }
  const values = Array.from(totals.values());
  document.getElementById('chart-status').textContent = !logs ? 'Activity unavailable' :
    values.some(Boolean) ? '' : 'No emails sent in this period';
  const style = getComputedStyle(document.documentElement);
  const ticks = { color: style.getPropertyValue('--text2'), font: { family: 'DM Sans', size: 12 } };
  const ctx = document.getElementById('campaignChart');
  campaignChart?.destroy();
  campaignChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: Array.from(totals.keys(), key => new Date(key).toLocaleDateString('en', { month: 'short', day: 'numeric' })),
      datasets: [{
        label: 'Emails sent',
        data: values,
        backgroundColor: style.getPropertyValue('--brand').trim(),
        hoverBackgroundColor: style.getPropertyValue('--accent').trim(),
        maxBarThickness: 36,
        borderRadius: 6
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { ...ticks, maxTicksLimit: 7, maxRotation: 0 } },
        y: { grid: { color: style.getPropertyValue('--border') }, border: { display: false },
          ticks: { ...ticks, precision: 0, maxTicksLimit: 6 }, beginAtZero: true, suggestedMax: 5 }
      }
    }
  });
}

// Fetch and render secure audit logs from database proxy
async function fetchAuditLogs() {
  const timeline = document.getElementById('audit-log-timeline');
  if (!timeline) return;

  try {
    const headers = await getAuthHeaders();
    const response = await fetchAllPages(`${window.API_BASE_URL}/api/logs`, { headers });
    if (!response.ok) throw new Error('Audit logs HTTP error');
    const result = await response.json();
    if (!result.success) throw new Error(result.error || 'Audit logs are unavailable.');

    if (result.success && result.data && result.data.length > 0) {
      timeline.removeAttribute('aria-busy');
      timeline.classList.remove('skeleton-stack');
      const myId = typeof getCurrentUserId === 'function' ? getCurrentUserId() : '';
      const ownLogs = myId ? result.data.filter(l => !l.userId || l.userId === myId) : result.data;
      const list = ownLogs.slice(0, 5); // display latest 5 logs for current user only
      if (!list.length) {
        timeline.innerHTML = `<div class="empty-state"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i><strong>No workspace activity yet</strong><p>Actions and campaign events will appear here.</p></div>`;
        return;
      }
      timeline.innerHTML = list.map(l => {
        const time = new Date(l.timestamp).toLocaleTimeString('en', { hour: '2-digit', minute: '2-digit' });
        let dotClass = 'primary';
        let icon = '<i class="fa-solid fa-circle-info"></i>';

        if (l.actionType === 'success') {
          dotClass = 'success';
          icon = '<i class="fa-solid fa-check"></i>';
        } else if (l.actionType === 'warning') {
          dotClass = 'warning';
          icon = '<i class="fa-solid fa-exclamation"></i>';
        } else if (l.actionType === 'error') {
          dotClass = 'danger';
          icon = '<i class="fa-solid fa-xmark"></i>';
        }

        return `
          <div class="timeline-item">
            <div class="timeline-dot ${dotClass}">${icon}</div>
            <div class="timeline-content">
              <div class="timeline-title">${esc(l.userName)} (${esc(l.userRole)})</div>
              <div class="timeline-desc">${esc(l.details)}</div>
              <div class="timeline-time">${time}</div>
            </div>
          </div>
        `;
      }).join('');
    } else {
      timeline.removeAttribute('aria-busy');
      timeline.classList.remove('skeleton-stack');
      timeline.innerHTML = `<div class="empty-state"><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i><strong>No workspace activity yet</strong><p>Actions and campaign events will appear here.</p></div>`;
    }
  } catch (e) {
    console.error('Error fetching audit logs:', e);
    timeline.removeAttribute('aria-busy');
    timeline.classList.remove('skeleton-stack');
    renderRetryState(timeline, {
      title: 'Activity is unavailable',
      message: 'Your workspace activity could not load.',
      onRetry: fetchAuditLogs
    });
  }
}

// Realtime integration to refresh audit logs dynamically (current user only)
window.refreshAuditLogs = function(newLog) {
  const myId = typeof getCurrentUserId === 'function' ? getCurrentUserId() : '';
  if (newLog?.userId && myId && newLog.userId !== myId) return;
  fetchAuditLogs();
  if (newLog?.details) showToast(`Activity Logged: ${newLog.details}`, 'info');
};

// Render Calendar
function renderCalendar() {
  const label = document.getElementById('cal-month-label');
  const grid = document.getElementById('calendar-grid');
  if (!label || !grid) return;

  const year = calDate.getFullYear();
  const month = calDate.getMonth();
  const today = new Date();

  label.textContent = calDate.toLocaleDateString('en', { month: 'long', year: 'numeric' });

  const days = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrev = new Date(year, month, 0).getDate();

  let html = days.map(d => `<div class="cal-day-name">${d}</div>`).join('');

  for (let i = 0; i < firstDay; i++) {
    html += `<div class="cal-day other-month">${daysInPrev - firstDay + i + 1}</div>`;
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const isToday = year === today.getFullYear() && month === today.getMonth() && d === today.getDate();

    html += `<div class="cal-day${isToday ? ' today' : ''}">${d}</div>`;
  }
  const remaining = (7 - (firstDay + daysInMonth) % 7) % 7;
  for (let i = 1; i <= remaining; i++) html += `<div class="cal-day other-month">${i}</div>`;

  grid.innerHTML = html;
}

// Helper functions
function avatarColor(name) {
  const colors = ['#1f6feb', '#238636', '#d29922', '#a371f7', '#da3633', '#39c5cf', '#f76791', '#fb8500'];
  let h = 0; for (let c of (name || '?')) h = (h << 5) - h + c.charCodeAt(0);
  return colors[Math.abs(h) % colors.length];
}
function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// Simple toast notification system
function showToast(msg, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.style.opacity = '0';
  t.style.transform = 'translateY(10px)';
  t.style.background = 'var(--surface)';
  t.style.border = '1px solid var(--border2)';
  t.style.borderRadius = 'var(--r)';
  t.style.padding = '0.75rem 1rem';
  t.style.fontSize = '0.8rem';
  t.style.display = 'flex';
  t.style.alignItems = 'center';
  t.style.gap = '0.5rem';
  t.style.pointerEvents = 'all';
  t.style.cursor = 'pointer';
  t.style.transition = 'all 0.3s ease';

  const icon = document.createElement('i');
  icon.className = type === 'error' ? 'fa-solid fa-circle-xmark'
    : type === 'warning' ? 'fa-solid fa-triangle-exclamation'
    : type === 'info' ? 'fa-solid fa-circle-info'
    : 'fa-solid fa-circle-check';
  icon.style.color = type === 'error' ? 'var(--red)'
    : type === 'warning' ? 'var(--gold)'
    : type === 'info' ? 'var(--accent)'
    : 'var(--green)';
  const label = document.createElement('span');
  label.style.color = 'var(--text)';
  label.textContent = String(msg);
  t.append(icon, label);
  container.appendChild(t);

  setTimeout(() => {
    t.style.opacity = '1';
    t.style.transform = 'translateY(0)';
  }, 50);

  const dismiss = () => {
    t.style.opacity = '0';
    t.style.transform = 'translateY(10px)';
    setTimeout(() => t.remove(), 300);
  };
  t.addEventListener('click', dismiss);
  setTimeout(dismiss, 3500);
}
