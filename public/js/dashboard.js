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
  loadDashboard();
});

// The shared directory sync calls this whenever contacts change.
function refreshAll() {
  const members = STATE.members.filter(member => !member.is_deleted && !member.custom?.user_hidden);
  document.getElementById('stat-contacts').textContent = members.length.toLocaleString();
  const recent = document.getElementById('recent-contacts-list');
  if (window.memberDirectoryLoaded || members.length) renderRecentSubscribers(members);
  else if (recent) recent.setAttribute('aria-busy', 'true');
}

async function loadDashboard() {
  const count = document.getElementById('stat-campaigns');
  const updateCount = () => { count.textContent = STATE.campaigns.length.toLocaleString(); };
  updateCount();
  new MutationObserver(updateCount).observe(document.getElementById('topbar-campaign-select'), { childList: true });
  await loadSupabaseConfig();
  const client = initSupabaseClient();
  const user = (await client?.auth.getSession())?.data?.session?.user;
  const name = user?.user_metadata?.full_name?.trim().split(/\s+/)[0] || user?.email?.split('@')[0];
  document.getElementById('hero-username').textContent = name ? ', ' + name : '';
  await Promise.all([fetchServerStats(), fetchAuditLogs(), renderSmtpInfo()]);
  renderOnboardingChecklist();
}

function renderOnboardingChecklist() {
  const existing = document.getElementById('mp-onboarding-card');
  const hero = document.querySelector('.hero-banner') || document.querySelector('.stats-grid') || document.querySelector('main > *:first-child');
  if (!hero) return;
  const emailConnected = Boolean(window._mpEmailConnected);
  const hasMembers = STATE.members.some(m => !m.is_deleted && !m.custom?.user_hidden);
  const hasSent = Number(window._mpTotalSent || 0) > 0;
  if (emailConnected && hasMembers && hasSent) {
    existing?.remove();
    return;
  }
  const doneCount = [emailConnected, hasMembers, hasSent].filter(Boolean).length;
  const step = (done, label, href, cta) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 12px;border-radius:10px;background:${done ? 'rgba(34,197,94,0.08)' : 'var(--bg,#f8fafc)'};border:1px solid ${done ? 'rgba(34,197,94,0.28)' : 'var(--border,#e5e7eb)'}">
    <span style="font-size:13.5px;color:${done ? 'var(--green,#16a34a)' : 'var(--text,#111827)'};text-decoration:${done ? 'line-through' : 'none'}">${done ? '✓ ' : '○ '}${label}</span>
    ${done ? '<span style="font-size:12px;font-weight:700;color:var(--green,#16a34a)">Done</span>' : `<a class="btn btn-outline btn-sm" href="${href}">${cta}</a>`}
  </div>`;
  const card = existing || document.createElement('section');
  card.id = 'mp-onboarding-card';
  card.className = 'panel';
  card.style.cssText = 'margin:0 0 16px;padding:16px 18px;border:1px solid var(--border,#e5e7eb);border-radius:14px;background:var(--bg2,#fff);';
  card.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:10px">
      <strong style="font-size:14.5px;color:var(--text,#111827)">Quick start checklist (${doneCount}/3 complete)</strong>
      <span style="font-size:12px;color:var(--text2,#64748b)">Hides automatically when done</span>
    </div>
    <div style="display:grid;gap:8px">
      ${step(emailConnected, '1. Connect your email (Gmail, Outlook, Zoho, or SMTP)', 'setting.html#email', 'Connect')}
      ${step(hasMembers, '2. Add your first member or import CSV', 'members.html', 'Add member')}
      ${step(hasSent, '3. Design & send your first campaign', 'composer.html', 'Open Composer')}
    </div>`;
  if (!existing) {
    const footer = document.getElementById('mp-saas-footer');
    if (footer && footer.parentNode) footer.parentNode.insertBefore(card, footer);
    else if (hero.parentNode) hero.parentNode.insertBefore(card, hero);
  }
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
        window._mpEmailConnected = Boolean(s.outlookConnected || s.zohoConnected || s.gmailConnected || s.smtpHost);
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
  const newestList = members.slice().sort((a, b) => String(b.added || '').localeCompare(a.added || '')).slice(0, 5);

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
    window._mpTotalSent = Number(sent) || 0;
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

// Prefer campaign identity so reused subjects stay separate.
function getCampaignsFromLogs(logs) {
  const cmap = new Map();
  logs.forEach(l => {
    const key = l.campaign ? 'campaign:' + l.campaign : 'subject:' + l.subject;
    if (!cmap.has(key)) {
      cmap.set(key, {
        name: l.subject || '(No subject)',
        recipients: 0,
        opened: 0,
        created: '—',
        timestamp: 0
      });
    }
    const camp = cmap.get(key);
    if (l.type === 'sent') camp.recipients++;
    if (l.type === 'open') camp.opened++;
    if ((l.type === 'sent' || l.type === 'failed') && Date.parse(l.timestamp) > camp.timestamp) {
      camp.timestamp = Date.parse(l.timestamp);
      camp.created = new Date(camp.timestamp).toLocaleDateString('en', { month: 'short', day: 'numeric' });
      camp.name = l.subject || '(No subject)';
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

    html += `<div class="cal-day${isToday ? ' today' : ''}"${isToday ? ' aria-current="date"' : ''}>${d}</div>`;
  }
  const remaining = (7 - (firstDay + daysInMonth) % 7) % 7;
  for (let i = 1; i <= remaining; i++) html += `<div class="cal-day other-month">${i}</div>`;

  grid.innerHTML = html;
}

