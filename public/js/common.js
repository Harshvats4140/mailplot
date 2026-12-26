/* ══════════════════════════════════════════════════════════
   MAILPILOT — Common Javascript Library
   ══════════════════════════════════════════════════════════ */

const livePreview = ['localhost','127.0.0.1'].includes(location.hostname) && ['5500','5501'].includes(location.port);
window.API_BASE_URL = livePreview || location.protocol === 'file:' ? 'http://127.0.0.1:3000' : location.origin;

// ── SIDEBAR NAVIGATION SHELL ────────────────────────────────
// Determine current page for active state
const _currentPage = (() => {
  const p = window.location.pathname.split('/').pop() || '';
  if (p.includes('dashboard')) return 'dashboard';
  if (p.includes('studio')) return 'studio';
  if (p.includes('guide')) return 'guide';
  if (p.includes('composer') || p === '') return 'composer';
  if (p.includes('members')) return 'members';
  if (p.includes('broadcast')) return 'broadcast';
  if (p.includes('template')) return 'templates';
  if (p.includes('stats')) return 'analytics';
  if (p.includes('setting')) return 'settings';
  if (p.includes('plans')) return 'plans';
  if (p.includes('support')) return 'support';
  if (p.includes('profile')) return 'profile';
  if (p.includes('admin')) return 'admin';
  return 'dashboard';
})();

const _NAV_PAGES = {
  dashboard: 'dashboard.html',
  composer:  'composer.html',
  members:   'members.html',
  broadcast: 'broadcast.html',
  templates: 'template.html',
  analytics: 'stats.html',
  settings:  'setting.html',
  profile:   'profile.html',
  plans:     'plans.html',
  studio:    'studio.html',
  guide:     'guide.html',
  support:   'support.html',
  admin:     'admin.html',
};

// Auth pages that should NOT get the sidebar
const _AUTH_PAGES = ['login.html','register.html','reset.html','verify.html'];
const _isAuthPage = _AUTH_PAGES.some(p => window.location.pathname.includes(p));

function uiIcon(name) {
  return `<svg class="mp-icon" aria-hidden="true"><use href="assets/icons.svg#${name}"/></svg>`;
}

function initSidebar() {
  if (_isAuthPage) return;

  function link(page, icon, label) {
    const active = page === _currentPage ? 'aria-current="page"' : '';
    const badge = page === 'members' ? '<span id="sb-member-count"></span>' :
      page === 'plans' ? '<span id="current-plan-tag"></span>' : '';
    const admin = page === 'admin' ? 'id="mp-admin-nav" style="display:none"' : '';
    return `<a class="workspace-link" href="${_NAV_PAGES[page]}" title="${label}" ${active} ${admin}>
      ${uiIcon(icon)}<span>${label}</span>${badge}</a>`;
  }

  const main = document.createElement('div');
  main.className = 'workspace-main';
  for (const child of Array.from(document.body.children)) {
    if (child.tagName !== 'SCRIPT') main.append(child);
  }
  document.body.prepend(main);
  main.insertAdjacentHTML('beforebegin', `
    <div id="mp-sidebar-overlay"></div>
    <aside class="app-sidebar" id="mp-sidebar">
      <div class="nav-head">
        <a class="sidebar-brand" href="dashboard.html" aria-label="MailPilot Studio">
          <img src="assets/mark.svg" width="35" height="35" alt="">
          <span>MailPilot</span><small>Studio</small>
        </a>
        <button class="icon-btn" id="close-navigation" aria-label="Close navigation">${uiIcon('x')}</button>
      </div>
      <nav class="sidebar-nav" aria-label="Main">
        <h2>Workspace</h2>
        ${link('dashboard', 'layout-dashboard', 'Dashboard')}
        ${link('members', 'users', 'Members')}
        ${link('analytics', 'chart-no-axes-combined', 'Analytics')}
        <h2>Campaigns</h2>
        ${link('composer', 'pen-line', 'Composer')}
        ${link('templates', 'panels-top-left', 'Templates')}
        ${link('broadcast', 'send', 'Broadcast')}
        ${link('studio', 'activity', 'Campaign tools')}
        <h2>Account</h2>
        ${link('profile', 'circle-user-round', 'Profile')}
        ${link('plans', 'credit-card', 'Plans')}
        ${link('settings', 'settings', 'Settings')}
        ${link('guide', 'book', 'Guide')}
        ${link('support', 'life-buoy', 'Support')}
        ${link('admin', 'shield-check', 'Admin panel')}
      </nav>
      <a class="powered-by" href="https://ascentcircle.in" rel="noopener" target="_blank">Powered by <b>Ascent Circle</b></a>
      <div class="sidebar-footer">
        <div id="mp-user-dropdown" hidden>
          <a href="profile.html">${uiIcon('circle-user-round')} My profile</a>
          <a href="setting.html">${uiIcon('settings')} Settings</a>
          <button id="mp-sidebar-logout">${uiIcon('log-out')} Sign out</button>
        </div>
        <button id="mp-sidebar-user" aria-label="Account menu" aria-expanded="false" aria-controls="mp-user-dropdown">
          <span id="mp-sb-avatar">MP</span>
          <span class="sidebar-user-info"><b id="mp-sb-name">MailPilot</b><small id="mp-sb-email">Loading…</small></span>
          ${uiIcon('chevrons-up-down')}
        </button>
      </div>
    </aside>
  `);

  const sidebar = document.getElementById('mp-sidebar');
  const toggle = document.getElementById('mp-mobile-menu');
  const close = document.getElementById('close-navigation');
  const mobile = matchMedia('(max-width: 960px)');
  function setMenu(open = false) {
    toggle.querySelector('use').setAttribute('href', 'assets/icons.svg#' + (mobile.matches ? 'menu' : 'panel-left'));
    const collapsed = !mobile.matches && localStorage.getItem('mf_sidebar_collapsed') === 'true';
    sidebar.classList.toggle('collapsed', collapsed);
    sidebar.classList.toggle('mobile-open', mobile.matches && open);
    sidebar.inert = mobile.matches && !open;
    main.inert = mobile.matches && open;
    toggle.setAttribute('aria-expanded', String(mobile.matches ? open : !collapsed));
  }
  setMenu();
  mobile.addEventListener('change', () => setMenu());
  toggle.addEventListener('click', () => {
    if (mobile.matches) {
      setMenu(true);
      close.focus();
    } else {
      localStorage.setItem('mf_sidebar_collapsed', String(!sidebar.classList.contains('collapsed')));
      setMenu();
    }
  });
  close.addEventListener('click', () => { setMenu(); toggle.focus(); });
  document.getElementById('mp-sidebar-overlay').addEventListener('click', () => close.click());

  const userBtn = document.getElementById('mp-sidebar-user');
  const userDrop = document.getElementById('mp-user-dropdown');
  function setUserMenu(open) {
    userDrop.hidden = !open;
    userBtn.setAttribute('aria-expanded', String(open));
  }
  userBtn.addEventListener('click', () => setUserMenu(userDrop.hidden));
  document.addEventListener('click', e => {
    if (!e.target.closest('.sidebar-footer')) setUserMenu(false);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!userDrop.hidden) { setUserMenu(false); userBtn.focus(); }
    else if (sidebar.classList.contains('mobile-open')) close.click();
  });
  document.getElementById('mp-sidebar-logout').addEventListener('click', async () => {
    const client = initSupabaseClient();
    if (client) await client.auth.signOut();
    localStorage.removeItem('mf_session');
    window.location.href = 'login.html';
  });
}

function updateSidebarUser(user) {
  if (_isAuthPage) return;
  const name = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'User';
  const email = user?.email || '';
  const avatarUrl = user?.user_metadata?.avatar_url;
  const initials = name.trim().split(/\s+/).slice(0,2).map(part => part[0]).join('').toUpperCase();

  const nameEl = document.getElementById('mp-sb-name');
  const emailEl = document.getElementById('mp-sb-email');
  const avatarEl = document.getElementById('mp-sb-avatar');

  if (nameEl) nameEl.textContent = name;
  if (emailEl) emailEl.textContent = email;
  if (avatarEl) {
    if (avatarUrl) {
      const image = new Image();
      image.src = avatarUrl;
      image.alt = '';
      avatarEl.replaceChildren(image);
    }
    else avatarEl.textContent = initials;
  }

}

// Authorization comes from the server and the verified Auth account.
let adminAccess = false;
function isCurrentUserAdmin() { return adminAccess; }
async function workspaceRequest(path,body) {
  const headers = await getAuthHeaders({'Content-Type':'application/json'});
  const response = await fetch(window.API_BASE_URL + path, {
    headers, method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.error || 'Request failed. Try again.');
  return data;
}
function updateSubscription(data) {
  adminAccess = data.admin;
  const tag = document.getElementById('current-plan-tag');
  const name = data.plans.find(plan=>plan.id===data.current.plan)?.name;
  if (tag) tag.textContent = name || '';
  const profile = document.getElementById('profile-plan');
  if (profile) profile.textContent = name || '';
  const adminNav = document.getElementById('mp-admin-nav');
  if (adminNav) adminNav.style.display = data.admin ? 'flex' : 'none';
  const archive = document.getElementById('admin-trash-toggle-label');
  if (archive) archive.style.display = data.admin ? 'flex' : 'none';
  const quota = document.getElementById('remaining-quota');
  if (quota) quota.textContent = Math.max(0,data.plans.find(p=>p.id===data.current.plan).quota - data.used).toLocaleString() + ' emails remaining this month';
}
document.addEventListener('DOMContentLoaded', () => {
  initSidebar();
  // Load lightweight guided setup wizard on non-auth, non-admin workspace pages
  if (!_isAuthPage && _currentPage !== 'admin' && !document.getElementById('mp-setup-wizard-script')) {
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = 'css/setup-wizard.css';
    document.head.appendChild(css);
    const script = document.createElement('script');
    script.id = 'mp-setup-wizard-script';
    script.src = 'js/setup-wizard.js';
    document.body.appendChild(script);
  }
});

// ── LEGACY COMPAT ────────────────────────────────────────────
const IS_EMBEDDED = false; // No longer used — sidebar is built-in
function hideEmbeddedChrome() {} // no-op kept for compatibility



// ── UTILITIES ──────────────────────────────────────────────
function isValidEmail(e) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim());
}

// ── STATE ──────────────────────────────────────────────────
const STATE = {
  members: [],
  groups: ['General'],
  selectedIds: new Set(JSON.parse(localStorage.getItem('mf_selected_ids') || '[]')),
  selectedMemberId: null,
  previewMemberId: null,
  template: 'event',
  btnColor: '#1f6feb',
  accentColor: '#1f6feb',
  bgColor: '#ffffff',
  fontFamily: 'Arial, sans-serif',
  emailWidth: 600,
  showEventDetails: true,
  broadcasting: false,
  broadcastPaused: false,
  broadcastIndex: 0,
  broadcastAudience: 'all',
  broadcastGroup: '',
  pendingCSVData: [],
  editingId: null,
  codeEdited: false,
};

function safeSaveMembersCache(members) {
  try {
    localStorage.setItem('mf_members', JSON.stringify(members));
  } catch (e) {
    console.warn('Skipped localStorage member cache (quota limit):', e.message);
  }
}
window.safeSaveMembersCache = safeSaveMembersCache;

// ── PERSISTENCE ────────────────────────────────────────────
function save() {
  updateMemberBadge();
  try {
    // 1. Identify deleted IDs
    const oldM = localStorage.getItem('mf_members');
    if (oldM) {
      const oldMembers = JSON.parse(oldM);
      const newIds = new Set(STATE.members.map(m => String(m.id)));
      const deletedIds = JSON.parse(localStorage.getItem('mf_deleted_ids') || '[]');
      const deletedSet = new Set(deletedIds);
      
      oldMembers.forEach(m => {
        if (m.id && !newIds.has(String(m.id))) {
          deletedSet.add(m.id);
        }
      });

      // If any of the new members has an ID that was marked as deleted, remove it
      STATE.members.forEach(m => {
        if (m.id && deletedSet.has(m.id)) {
          deletedSet.delete(m.id);
        }
      });
      
      localStorage.setItem('mf_deleted_ids', JSON.stringify(Array.from(deletedSet)));
    }
  } catch (e) {
    console.warn("Error tracking deleted members: ", e);
  }

  // 2. Save current state to local storage cache (safe for 2,800+ contacts)
  safeSaveMembersCache(STATE.members);
  try {
    localStorage.setItem('mf_groups', JSON.stringify(STATE.groups));
    localStorage.setItem('mf_last_modified', Date.now().toString());
  } catch (e) {
    console.warn('Skipped localStorage metadata cache:', e.message);
  }

  // 3. Asynchronously sync to remote database
  syncWithDatabase();
}

function saveSelectedIds() {
  localStorage.setItem('mf_selected_ids', JSON.stringify(Array.from(STATE.selectedIds)));
}

function load() {
  try {
    const m = localStorage.getItem('mf_members');
    const g = localStorage.getItem('mf_groups');
    if (m) {
      STATE.members = JSON.parse(m);
    } else {
      STATE.members = [];
    }
    if (g) {
      STATE.groups = JSON.parse(g);
    } else {
      STATE.groups = ['General'];
    }
  } catch (e) {
    console.error("Error loading common state: ", e);
  }

  // Initialize and load campaigns synchronously from local storage cache
  // Guard: don't re-init campaigns if we're already inside initActiveCampaign
  // (prevents the circular: load → loadCampaignsFromLocalStorage → initActiveCampaign → loadComposer → load)
  if (!_initActiveCampaignRunning) {
    STATE.campaigns = [];
    STATE.activeCampaign = null;
    loadCampaignsFromLocalStorage();
  }

  // Skip fetching members from database on auth pages (login/register)
  const path = window.location.pathname;
  const isAuthPage = path.includes('login.html') || path.includes('register.html');
  if (isAuthPage) return;

  // Background sync with remote Supabase database
  fetchMembersFromSupabase();
}

function getSupabaseTableName() {
  return 'users';
}

async function getAuthHeaders(customHeaders = {}) {
  await loadSupabaseConfig();
  const headers = { ...customHeaders };
  try {
    const client = initSupabaseClient();
    if (client) {
      const { data: { session } } = await client.auth.getSession();
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }
    }
  } catch (e) {
    console.error('Error getting auth headers:', e);
  }
  return headers;
}

async function syncWithDatabase() {
  if (!STATE.members || STATE.members.length === 0) return;
  const syncable = STATE.members.filter(m => m && m.email && (!m.id || String(m.id).startsWith('mp_')));
  if (syncable.length === 0) return;
  try {
    const table = getSupabaseTableName();
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}`, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(syncable)
    });
    const result = await response.json();
    if (!result.success) {
      showToast('Member changes could not sync. Check the connection.', 'err');
      console.error('Database sync failed:', result.error);
      return;
    }
    if (Array.isArray(result.data) && result.data.length) {
      const byEmail = new Map(result.data.map(r => [String(r.email || '').toLowerCase(), r]));
      STATE.members = STATE.members.map(m => {
        if (!m.id || String(m.id).startsWith('mp_')) {
          const updated = byEmail.get(String(m.email || '').toLowerCase());
          if (updated) return { ...m, ...updated };
        }
        return m;
      });
      safeSaveMembersCache(STATE.members);
      if (typeof window.refreshAll === 'function') window.refreshAll();
    }
  } catch (e) {
    showToast('Member changes are only saved locally.', 'err');
    console.error('Network error during database sync:', e);
  }
}

async function fetchMembersFromSupabase() {
  try {
    const table = getSupabaseTableName();
    const headers = await getAuthHeaders();
    const isAdminView = _currentPage === 'admin';
    const allParam = isAdminView ? '&all=true' : '';
    const response = await fetch(`${window.API_BASE_URL}/api/members?table=${encodeURIComponent(table)}${allParam}`, {
      headers: headers
    });
    if (!response.ok) throw new Error(response.statusText);
    const result = await response.json();
    if (result.success && result.data) {
      const deletedIds = new Set(JSON.parse(localStorage.getItem('mf_deleted_ids') || '[]'));
      
      const remoteMembers = result.data.map(remote => ({
        id: remote.id || remote.email,
        name: remote.name || remote.email.split('@')[0],
        email: remote.email,
        college: remote.college || '',
        phone: remote.phone || '',
        group: remote.group || (remote.role === 'admin' ? 'Admin' : 'General'),
        custom: remote.custom || null,
        is_deleted: !!remote.is_deleted
      }));

      // Filter out locally deleted IDs
      const filteredRemote = remoteMembers.filter(m => !deletedIds.has(m.id));
      const myEmail = (typeof getCurrentUserEmail === 'function' ? getCurrentUserEmail() : '').trim().toLowerCase();

      if (isAdminView) {
        // Admin Panel displays the full server directory without polluting the User Portal cache.
        STATE.members = filteredRemote;
      } else {
        const mergedMap = new Map();
        filteredRemote.forEach(m => mergedMap.set(m.email.toLowerCase(), m));
        // Only keep unsynced local entries created by the signed-in user (never leaked from Admin cache).
        (STATE.members || []).forEach(m => {
          if (deletedIds.has(m.id)) return;
          const creator = String(m.custom?.created_by || '').trim().toLowerCase();
          if (creator && myEmail && creator !== myEmail) return;
          if (m.id && String(m.id).startsWith('mp_') && !mergedMap.has(m.email.toLowerCase())) return;
          const key = m.email.toLowerCase();
          if (!mergedMap.has(key) && !creator) mergedMap.set(key, m);
        });
        STATE.members = Array.from(mergedMap.values());
        safeSaveMembersCache(STATE.members);
      }

      const groups = Array.from(new Set(STATE.members.map(m => m.group || 'General')));
      for (const group of STATE.groups) if (!groups.includes(group)) groups.push(group);
      if (!groups.includes('General')) groups.unshift('General');
      STATE.groups = groups;

      if (!isAdminView) {
        try { localStorage.setItem('mf_groups', JSON.stringify(STATE.groups)); } catch {}
      }

      updateMemberBadge();
      if (typeof refreshComposerMembers === 'function') refreshComposerMembers();
      if (typeof refreshProfileStats === 'function') refreshProfileStats();
      // Refresh UI if page functions exist
      if (typeof window.refreshAll === 'function') {
        window.refreshAll();
      } else if (typeof window.updateBroadcastAudience === 'function') {
        window.updateBroadcastAudience();
        if (typeof window.renderGroups === 'function') {
          window.renderGroups();
        }
      }
    }
  } catch (e) {
    console.error('Error fetching members from database:', e);
  }
}

async function deleteMemberFromDatabase(idOrEmail, hard = false, scope = '') {
  try {
    const table = getSupabaseTableName();
    const headers = await getAuthHeaders();
    const qs = `table=${encodeURIComponent(table)}${hard ? '&hard=true' : ''}${scope ? `&scope=${encodeURIComponent(scope)}` : ''}`;
    const response = await fetch(`${window.API_BASE_URL}/api/members/${encodeURIComponent(idOrEmail)}?${qs}`, {
      method: 'DELETE',
      headers: headers
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
      showToast(result.error || 'Member changes could not sync. Check the connection.', 'err');
      console.error('Database delete failed:', response.status, result.error);
      return false;
    }
    return true;
  } catch (e) {
    console.error('Network error during database delete:', e);
    return false;
  }
}

// ── SUPABASE CONFIGURATION ─────────────────────────────────
// Credentials are fetched from the server's /api/config endpoint
let SUPABASE_URL = '';
let SUPABASE_ANON_KEY = '';
let mpClient = null;
let currentClientUrl = null;
let currentClientKey = null;
let _configLoaded = false;
let _configPromise = null;

async function loadSupabaseConfig() {
  if (_configLoaded) return;
  // Fast cache-first read so switching pages never blocks on a Render round-trip.
  try {
    const cached = JSON.parse(sessionStorage.getItem('mp_sb_cfg') || 'null');
    if (cached?.supabaseUrl && cached?.supabaseAnonKey && (Date.now() - (cached.ts || 0)) < 3600000) {
      SUPABASE_URL = cached.supabaseUrl;
      SUPABASE_ANON_KEY = cached.supabaseAnonKey;
      _configLoaded = true;
      return;
    }
  } catch {}
  if (_configPromise) return _configPromise;
  _configPromise = (async () => {
    try {
      const res = await fetch(`${window.API_BASE_URL || ''}/api/config`);
      if (!res.ok) throw new Error('Config endpoint failed');
      const cfg = await res.json();
      SUPABASE_URL = cfg.supabaseUrl || '';
      SUPABASE_ANON_KEY = cfg.supabaseAnonKey || '';
      _configLoaded = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
      if (_configLoaded) {
        try { sessionStorage.setItem('mp_sb_cfg', JSON.stringify({ supabaseUrl: SUPABASE_URL, supabaseAnonKey: SUPABASE_ANON_KEY, ts: Date.now() })); } catch {}
      }
    } catch (e) {
      console.warn('Failed to load Supabase config from server:', e.message);
    } finally { _configPromise = null; }
  })();
  return _configPromise;
}

// Auto-load config on page load
if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => loadSupabaseConfig());
}

function initSupabaseClient(forceRecreate = false) {
  if (typeof window.supabase === 'undefined' || !window.supabase.createClient) {
    return null;
  }
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.warn('Supabase config not yet loaded. Call loadSupabaseConfig() first.');
    return null;
  }
  let url = SUPABASE_URL;
  let key = SUPABASE_ANON_KEY;

  if (!mpClient || forceRecreate || currentClientUrl !== url || currentClientKey !== key) {
    mpClient = window.supabase.createClient(url, key);
    currentClientUrl = url;
    currentClientKey = key;
  }
  return mpClient;
}

// AUTH GUARD — redirects unauthenticated users to login, and authenticated
// users away from login/register back to the app.
let realtimeSubscribed = false;
function setupRealtime() {
  if (realtimeSubscribed) return;
  const client = initSupabaseClient();
  if (!client) return;
  
  const table = getSupabaseTableName();
  client
    .channel('public-users-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: table }, payload => {
      fetchMembersFromSupabase();
    })
    .subscribe();
    
  client
    .channel('public-audit-logs-sync')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'auditlogs' }, payload => {
      if (typeof window.refreshAuditLogs === 'function') {
        window.refreshAuditLogs(payload.new);
      }
    })
    .subscribe();
    
  realtimeSubscribed = true;
}

async function logAudit(actionType, details) {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch(`${window.API_BASE_URL}/api/logs`, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({ actionType, details })
    });
    const result = await response.json();
    if (!result.success) {
      showToast('Member changes could not sync. Check the connection.', 'err');
      console.error('Failed to log audit event:', result.error);
    }
  } catch (e) {
    console.error('Network error during audit logging:', e);
  }
}
window.logAudit = logAudit;

async function checkAuth() {
  // When embedded inside index.html (app shell), skip auth checks (parent handles it)
  if (IS_EMBEDDED) return;

  // Ensure Supabase config is loaded from server before proceeding
  await loadSupabaseConfig();

  const path = window.location.pathname;
  const isAuthPage = path.includes('login.html') || path.includes('register.html');
  const client = initSupabaseClient();
  if (!client) {
    // SDK not ready yet — retry after short delay
    if (!_isAuthPage) location.replace('login.html');
    else showToast('Sign-in is unavailable. Check the server configuration.', 'err');
    return;
  }
  try {
    let { data: { session } } = await client.auth.getSession();

    const isRecovery = window.location.hash.includes('type=recovery') || window.location.search.includes('type=recovery');

    if (isRecovery && !path.includes('login.html')) {
      window.location.href = '/login.html' + window.location.hash + window.location.search;
      return;
    }

    if (!session && !isAuthPage) {
      // No active session outside auth pages → force login
      window.location.href = '/login.html';
      return;
    }
    if (session && isAuthPage) {
      // Already logged in → skip auth pages, unless we are in the recovery flow
      if (!isRecovery) {
        window.location.href = '/dashboard.html'; // Goes to dashboard
        return;
      }
    }
    if (session) {
      if (_isAuthPage) return;
      setupRealtime();
      const fullName = session.user.user_metadata?.full_name || session.user.user_metadata?.name || session.user.email.split('@')[0];
      localStorage.setItem('mf_session', JSON.stringify({
        user: { id: session.user.id, email: session.user.email, name: fullName }
      }));
      if (_currentPage !== 'plans') {
        workspaceRequest('/api/subscription').then(updateSubscription).catch(error=>console.warn(error.message));
      }

      // Hardened security: Purge any legacy client-side SMTP credentials from local storage
      try {
        localStorage.removeItem('mf_smtp_pass');
        localStorage.removeItem('mf_smtp_user');
        
        // Remove password from mf_settings cache
        const rawSettings = localStorage.getItem('mf_settings');
        if (rawSettings) {
          const settingsObj = JSON.parse(rawSettings);
          if (settingsObj.smtpPass) {
            delete settingsObj.smtpPass;
            localStorage.setItem('mf_settings', JSON.stringify(settingsObj));
          }
        }
        
        // Remove password from mf_composer_meta cache
        const rawComposer = localStorage.getItem('mf_composer_meta');
        if (rawComposer) {
          const compMetaObj = JSON.parse(rawComposer);
          if (compMetaObj.smtpPass) {
            delete compMetaObj.smtpPass;
            localStorage.setItem('mf_composer_meta', JSON.stringify(compMetaObj));
          }
        }
      } catch (e) {
        console.warn('Error cleaning up legacy local storage SMTP keys:', e);
      }

      updateSidebarUser(session.user);
      window.dispatchEvent(new CustomEvent('pilot:ready',{detail:{id:session.user.id}})); // update sidebar with logged-in user
      
      // Check banner dismissal state in Supabase metadata
      if (session.user?.user_metadata?.dismissed_smtp_banner) {
        const banner = document.getElementById('smtp-info-banner');
        if (banner) banner.style.display = 'none';
      }
      
      fetchCampaignsFromSupabase();
    }
  } catch (e) {
    console.error('checkAuth error:', e);
    if (!isAuthPage) window.location.href = '/login.html';
  }
}

async function dismissSmtpInfoBanner() {
  const banner = document.getElementById('smtp-info-banner');
  if (banner) banner.style.display = 'none';
  const client = initSupabaseClient();
  if (client) {
    try {
      const { data: { session } } = await client.auth.getSession();
      if (session && session.user) {
        await client.auth.updateUser({
          data: { dismissed_smtp_banner: true }
        });
      }
    } catch(e) {
      console.warn('Failed to save banner dismissal to Supabase:', e);
    }
  }
}


// ── UTILS ──────────────────────────────────────────────────
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2); }
function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function ts() { return new Date().toTimeString().slice(0, 8); }
function formatAppDate(value, withTime = false) {
  if (!value) return '—';
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return String(value);
  let prefs = {};
  try { prefs = JSON.parse(localStorage.getItem('mf_settings') || '{}'); } catch {}
  const fmt = prefs.dateFormat || 'long';
  const tz = prefs.timezone && prefs.timezone !== 'auto' ? prefs.timezone : undefined;
  const tzOpt = tz ? { timeZone: tz } : {};
  try {
    if (fmt === 'iso') {
      const iso = d.toISOString();
      return withTime ? iso.slice(0, 16).replace('T', ' ') : iso.slice(0, 10);
    }
    const opts = fmt === 'short'
      ? { year: '2-digit', month: 'numeric', day: 'numeric', ...tzOpt }
      : fmt === 'us'
        ? { year: 'numeric', month: '2-digit', day: '2-digit', ...tzOpt }
        : { year: 'numeric', month: 'short', day: 'numeric', ...tzOpt };
    if (withTime) { opts.hour = '2-digit'; opts.minute = '2-digit'; }
    return d.toLocaleString(fmt === 'us' ? 'en-US' : undefined, opts);
  } catch {
    return withTime ? d.toLocaleString() : d.toLocaleDateString();
  }
}
window.formatAppDate = formatAppDate;
function avatarColor(name) {
  const colors = ['#1f6feb', '#238636', '#d29922', '#a371f7', '#da3633', '#39c5cf', '#f76791', '#fb8500'];
  let h = 0; for (let c of (name || '?')) h = (h << 5) - h + c.charCodeAt(0);
  return colors[Math.abs(h) % colors.length];
}
function initials(name) {
  const p = (name || '?').trim().split(/\s+/);
  return (p[0][0] + (p[1] ? p[1][0] : '')).toUpperCase();
}
function mergeTags(text, member, preserveUnsubscribe = true) {
  if (!member) return text;

  const origin = window.API_BASE_URL;
  const table = typeof getSupabaseTableName === 'function' ? getSupabaseTableName() : 'users';
  const unsubscribeUrl = `${origin}/unsubscribe.html?email=${encodeURIComponent(member.email)}&table=${encodeURIComponent(table)}&id=${encodeURIComponent(member.id || '')}`;

  let res = text
    .replace(/\{\{Name\}\}/gi, member.name || '')
    .replace(/\{\{Email\}\}/gi, member.email || '')
    .replace(/\{\{College\}\}/gi, member.college || '')
    .replace(/\{\{Phone\}\}/gi, member.phone || '')
    .replace(/\{\{Group\}\}/gi, member.group || '');

  if (!preserveUnsubscribe) {
    res = res.replace(/\{\{unsubscribe_url\}\}/gi, unsubscribeUrl);
  }

  if (member.custom) {
    Object.keys(member.custom).forEach(k => {
      // Escape any regex special chars in the key before building the pattern
      const safeK = String(k).replace(/[.\\*+?^${}()|[\]]/g, '\\$&');
      const regex = new RegExp('\\{\\{\\s*' + safeK + '\\s*\\}\\}', 'gi');
      res = res.replace(regex, member.custom[k] || '');
    });
  }
  return res;
}

function showToast(msg, type = 'ok') {
  const t = document.getElementById('toast');
  if (!t) return;
  t.querySelector('#toast-msg').textContent = msg;
  const icon = t.querySelector('i');
  if (icon) {
    icon.className = `fa-solid fa-${type === 'ok' ? 'circle-check' : type === 'err' ? 'circle-xmark' : 'triangle-exclamation'}`;
  }
  t.className = `toast show ${type}`;
  clearTimeout(t._t); t._t = setTimeout(() => { t.className = 'toast'; }, 3000);
}

// ── SHARED NAVIGATION / HEADER LOGIC ──────────────────────
function updateThemeIcon() {
  const toggle = document.getElementById('theme-toggle');
  const dark = document.documentElement.dataset.theme === 'dark';
  toggle.innerHTML = uiIcon(dark ? 'sun' : 'moon');
  toggle.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
}

// Use the same targets as the full navigation for narrow screens.
function initSectionPicker() {
  const nav = document.querySelector('.settings-nav, .admin-nav');
  if (!nav) return;
  const picker = document.createElement('select');
  picker.className = 'section-picker';
  picker.setAttribute('aria-label', 'Choose section');
  const sections = [...nav.querySelectorAll('.nav-item[data-target]')].filter(item => item.style.display !== 'none');
  for (const item of sections) {
    const label = item.cloneNode(true);
    label.querySelectorAll('i,span').forEach(node => node.remove());
    picker.add(new Option(label.textContent.trim().replace(/\s+/g, ' '), item.dataset.target));
  }
  picker.addEventListener('change', () => sections[picker.selectedIndex].click());
  nav.before(picker);
  const sync = () => {
    const active = nav.querySelector('.nav-item.active');
    if (active) picker.value = active.dataset.target;
  };
  sync();
  // Also reflect changes from deep links and in-page shortcuts.
  new MutationObserver(sync).observe(nav, { subtree: true, attributes: true, attributeFilter: ['class'] });
}

function initializeHeader() {
  if (_isAuthPage) return;
  initSectionPicker();
  const actions = document.querySelector('.list-tools');
  if (actions) {
    document.addEventListener('click', event => {
      if (!actions.contains(event.target) || event.target.closest('button')) actions.open = false;
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && actions.open) {
        actions.open = false;
        actions.querySelector('summary').focus();
      }
    });
  }
  const topbar = document.querySelector('.page-topbar');
  topbar.querySelector('.topbar-right').insertAdjacentHTML('beforebegin', `
    <div class="campaign-picker">
      ${uiIcon('layers')}
      <select id="topbar-campaign-select" aria-label="Active campaign"></select>
      <button class="icon-btn" id="btn-manage-campaigns" title="Manage campaigns" aria-label="Manage campaigns">${uiIcon('folders')}</button>
    </div>
  `);
  load();
  // Inject campaign manager modal
  injectCampaignModal();
  
  const manageBtn = document.getElementById('btn-manage-campaigns');
  if (manageBtn) {
    manageBtn.addEventListener('click', () => {
      renderCampaignsList();
      document.getElementById('campaign-manager-modal').showModal();
    });
  }

  // Update topbar campaign dropdown with local cached version instantly
  updateTopbarCampaignSelect();
  
  updateMemberBadge();
  const themeBtn = document.getElementById('theme-toggle');
  updateThemeIcon();
  themeBtn.addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('mf_theme', theme);
    updateThemeIcon();
    if (typeof updateThemeUI === 'function') updateThemeUI(theme);
  });
}

function updateMemberBadge() {
  const badge = document.getElementById('sb-member-count');
  if (badge) badge.textContent = STATE.members.filter(member => !member.is_deleted && !member.custom?.user_hidden).length.toLocaleString();
}

async function fetchCampaignsFromSupabase() {
  try {
    const headers = await getAuthHeaders();
    const response = await fetch(`${window.API_BASE_URL}/api/campaigns`, { headers });
    
    if (!response.ok) {
      console.warn('Supabase campaign API failed. Falling back to local storage campaign cache.');
      loadCampaignsFromLocalStorage();
      return;
    }
    
    const result = await response.json();
    if (result.success && result.data) {
      STATE.campaigns = result.data;
      initActiveCampaign(true);
      saveCampaignsToLocalStorage();
      if (typeof refreshComposerMembers === 'function') refreshComposerMembers();
    } else {
      loadCampaignsFromLocalStorage();
    }
  } catch (e) {
    console.error('Error fetching campaigns:', e);
    loadCampaignsFromLocalStorage();
  }
}

function loadCampaignsFromLocalStorage() {
  try {
    const cached = localStorage.getItem('mf_campaigns_fallback');
    if (cached) {
      STATE.campaigns = JSON.parse(cached);
    } else {
      STATE.campaigns = [];
    }
    initActiveCampaign();
  } catch (e) {
    console.error('Error loading fallback campaigns:', e);
    STATE.campaigns = [];
    initActiveCampaign();
  }
}

function saveCampaignsToLocalStorage() {
  try {
    localStorage.setItem('mf_campaigns_fallback', JSON.stringify(STATE.campaigns));
  } catch (e) {
    console.error('Error saving fallback campaigns:', e);
  }
}

// Guard flag to prevent circular: initActiveCampaign → loadComposer → load → loadCampaignsFromLocalStorage → initActiveCampaign
let _initActiveCampaignRunning = false;

const _GENERIC_CAMPAIGN_NAMES = new Set(['', 'default campaign', 'untitled campaign', 'new email draft']);
function isGenericCampaignName(name) {
  return _GENERIC_CAMPAIGN_NAMES.has(String(name || '').trim().toLowerCase());
}
function cleanCampaignLabel(raw, maxLen = 80) {
  let cleaned = String(raw || '')
    .replace(/\{\{[^}]+\}\}/g, '')
    .replace(/[|•·—–-]+\s*$/, '')
    .replace(/^\s*[|•·—–-]+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  cleaned = cleaned.replace(/\s+(?:at|in|on|for|of|with|from|to|by|the|a|an|&)$/i, '').trim();
  if (!cleaned) return '';
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen - 1).trimEnd() + '…' : cleaned;
}
function deriveCampaignName(metaOrCamp = {}, fallback = 'New Email Draft') {
  const subject = cleanCampaignLabel(metaOrCamp.subject);
  if (subject) return subject;
  const title = cleanCampaignLabel(metaOrCamp.title);
  if (title) return title;
  return fallback;
}
window.deriveCampaignName = deriveCampaignName;
window.isGenericCampaignName = isGenericCampaignName;

function initActiveCampaign(remoteLoaded = false) {
  if (_initActiveCampaignRunning) return; // prevent re-entrant call
  _initActiveCampaignRunning = true;
  try {
    const activeId = localStorage.getItem('mf_active_campaign_id');
    let active = STATE.campaigns.find(c => c.id === activeId);
    
    if (!active && STATE.campaigns.length > 0) {
      active = STATE.campaigns[0];
    }
    
    if (!active) {
      const defaultMeta = JSON.parse(localStorage.getItem('mf_composer_meta') || '{}');
      active = {
        id: 'camp_default',
        name: deriveCampaignName(defaultMeta, 'New Email Draft'),
        status: 'draft',
        progress_index: 0,
        total_members: 0,
        sent_count: 0,
        failed_count: 0,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      mapMetaToCampaign(defaultMeta, active);
      STATE.campaigns.push(active);
      saveCampaignsToLocalStorage();
      // Create a server draft only after the first successful campaign fetch.
      if (remoteLoaded) saveCampaignRemote(active);
    }
    
    STATE.activeCampaign = active;
    localStorage.setItem('mf_active_campaign_id', active.id);
    
    const meta = mapCampaignToMeta(active);
    localStorage.setItem('mf_composer_meta', JSON.stringify(meta));
    
    STATE.broadcastAudience = active.audience_filter || 'all';
    STATE.broadcastGroup = active.audience_group || '';
    STATE.broadcastIndex = active.progress_index || 0;
    
    updateTopbarCampaignSelect();
    if (typeof refreshProfileStats === 'function') refreshProfileStats();

    // Notify page-level handlers — these may call load() internally,
    // so the _initActiveCampaignRunning guard above prevents recursion.
    if (typeof window.loadComposer === 'function') {
      window.loadComposer();
    }
    if (typeof window.initBroadcast === 'function') {
      window.initBroadcast();
    }
  } finally {
    _initActiveCampaignRunning = false;
  }
}

function updateTopbarCampaignSelect() {
  const select = document.getElementById('topbar-campaign-select');
  if (!select) return;
  
  select.replaceChildren(...STATE.campaigns.map(c =>
    new Option(c.accessRole === 'manager' ? `${c.name} (Manager)` : c.name, c.id, false, STATE.activeCampaign?.id === c.id)
  ));
  if (!select.options.length) select.add(new Option('No campaigns', ''));
  select.disabled = !STATE.campaigns.length;
  select.onchange = (e) => {
    selectCampaignAndReload(e.target.value);
  };
}

async function selectCampaignAndReload(campaignId) {
  const active = STATE.campaigns.find(c => c.id === campaignId);
  if (!active) return;
  
  STATE.activeCampaign = active;
  localStorage.setItem('mf_active_campaign_id', active.id);
  
  const meta = mapCampaignToMeta(active);
  localStorage.setItem('mf_composer_meta', JSON.stringify(meta));
  
  window.location.reload();
}

let saveCampaignDebounceTimer = null;
async function saveCampaign(campaign) {
  const idx = STATE.campaigns.findIndex(c => c.id === campaign.id);
  if (idx !== -1) {
    STATE.campaigns[idx] = campaign;
  } else {
    STATE.campaigns.push(campaign);
  }
  saveCampaignsToLocalStorage();
  
  clearTimeout(saveCampaignDebounceTimer);
  saveCampaignDebounceTimer = setTimeout(async () => {
    await saveCampaignRemote(campaign);
  }, 1000);
}

async function flushCampaign() {
  if (typeof saveComposerState === 'function') {
    saveComposerState();
  }
  clearTimeout(saveCampaignDebounceTimer);
  saveCampaignDebounceTimer = null;
  if (!STATE.activeCampaign) return true;
  const meta = JSON.parse(localStorage.getItem('mf_composer_meta') || '{}');
  mapMetaToCampaign(meta, STATE.activeCampaign);
  const idx = STATE.campaigns.findIndex(c => c.id === STATE.activeCampaign.id);
  if (idx !== -1) STATE.campaigns[idx] = STATE.activeCampaign;
  else STATE.campaigns.push(STATE.activeCampaign);
  saveCampaignsToLocalStorage();
  return await saveCampaignRemote(STATE.activeCampaign);
}
window.flushCampaign = flushCampaign;

async function saveCampaignRemote(campaign) {
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const response = await fetch(`${window.API_BASE_URL}/api/campaigns`, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(campaign)
    });
    if (!response.ok) {
      showToast('Campaign saved locally. Server sync failed.', 'err');
      return false;
    }
    const result = await response.json().catch(() => ({}));
    if (Array.isArray(result?.ids) && result.ids[0] && result.ids[0] !== campaign.id) {
      campaign.id = result.ids[0];
      if (STATE.activeCampaign === campaign) localStorage.setItem('mf_active_campaign_id', campaign.id);
    }
    if (Array.isArray(result?.names) && result.names[0] && result.names[0] !== campaign.name) {
      campaign.name = result.names[0];
      saveCampaignsToLocalStorage();
      updateTopbarCampaignSelect();
    }
    return true;
  } catch (e) {
    showToast('Campaign sync failed. Check the connection.', 'err');
    return false;
  }
}

function mapCampaignToMeta(c) {
  return {
    subject: c.subject || '',
    title: c.title || '',
    greeting: c.greeting || '',
    body: c.body || '',
    btnText: c.btn_text || '',
    btnUrl: c.btn_url || '',
    signature: c.signature || '',
    footer: c.footer || '',
    orgName: c.org_name || '',
    orgUrl: c.org_url || '',
    banner: c.banner || 'none',
    bannerUrl: c.banner_url || '',
    showEventDetails: c.show_event_details !== undefined ? c.show_event_details : false,
    eventDate: c.event_date || '',
    eventTime: c.event_time || '',
    eventLoc: c.event_location || '',
    eventAgenda: c.event_agenda || '',
    btnColor: c.btn_color || '#1f6feb',
    accentColor: c.accent_color || '#1f6feb',
    bgColor: c.bg_color || '#ffffff',
    fontFamily: c.font_family || 'Arial, sans-serif',
    emailWidth: c.email_width || 600,
    customHtml: c.custom_html || '',
    template: c.template || 'event',
    codeEdited: c.code_edited !== undefined ? c.code_edited : false,
    smtpHost: c.smtp_host || '',
    smtpPort: c.smtp_port || '',
    smtpSecure: c.smtp_secure || '',
    smtpFromName: c.smtp_from_name || '',
    smtpFromEmail: c.smtp_from_email || '',
    smtpUser: c.smtp_user || '',
    smtpPass: c.smtp_pass || '',
    smtpDelay: c.smtp_delay || '300',
    smtpBatchSize: c.smtp_batch_size || '50',
    smtpBatchPause: c.smtp_batch_pause || '10',
    audienceFilter: c.audience_filter || 'all',
    audienceGroup: c.audience_group || '',
    audienceSelectedIds: Array.isArray(c.audience_selected_ids) ? c.audience_selected_ids.map(String) : []
  };
}

function mapMetaToCampaign(meta, campaign) {
  campaign.subject = meta.subject || '';
  campaign.title = meta.title || '';
  campaign.greeting = meta.greeting || '';
  campaign.body = meta.body || '';
  campaign.btn_text = meta.btnText || '';
  campaign.btn_url = meta.btnUrl || '';
  campaign.signature = meta.signature || '';
  campaign.footer = meta.footer || '';
  campaign.org_name = meta.orgName || '';
  campaign.org_url = meta.orgUrl || '';
  campaign.banner = meta.banner || 'none';
  campaign.banner_url = meta.bannerUrl || '';
  campaign.show_event_details = !!meta.showEventDetails;
  campaign.event_date = meta.eventDate || '';
  campaign.event_time = meta.eventTime || '';
  campaign.event_location = meta.eventLoc || '';
  campaign.event_agenda = meta.eventAgenda || '';
  campaign.btn_color = meta.btnColor || '#1f6feb';
  campaign.accent_color = meta.accentColor || '#1f6feb';
  campaign.bg_color = meta.bgColor || '#ffffff';
  campaign.font_family = meta.fontFamily || 'Arial, sans-serif';
  campaign.email_width = meta.emailWidth || 600;
  campaign.custom_html = meta.customHtml || '';
  campaign.template = meta.template || 'event';
  campaign.code_edited = !!meta.codeEdited;
  campaign.smtp_host = meta.smtpHost || '';
  campaign.smtp_port = meta.smtpPort || '';
  campaign.smtp_secure = meta.smtpSecure || '';
  campaign.smtp_from_name = meta.smtpFromName || '';
  campaign.smtp_from_email = meta.smtpFromEmail || '';
  campaign.smtp_user = meta.smtpUser || '';
  campaign.smtp_pass = meta.smtpPass || '';
  campaign.smtp_delay = meta.smtpDelay || '300';
  campaign.smtp_batch_size = meta.smtpBatchSize || '50';
  campaign.smtp_batch_pause = meta.smtpBatchPause || '10';
  campaign.audience_filter = meta.audienceFilter || 'all';
  campaign.audience_group = meta.audienceGroup || '';
  campaign.audience_selected_ids = Array.isArray(meta.audienceSelectedIds)
    ? [...new Set(meta.audienceSelectedIds.map(String).filter(Boolean))]
    : (Array.isArray(campaign.audience_selected_ids) ? campaign.audience_selected_ids.map(String) : []);
  if (isGenericCampaignName(campaign.name)) {
    const derived = deriveCampaignName(meta, '');
    if (derived) {
      campaign.name = derived;
      if (typeof updateTopbarCampaignSelect === 'function') updateTopbarCampaignSelect();
    }
  }
  return campaign;
}

function injectCampaignModal() {
  if (document.getElementById('campaign-manager-modal')) return;
  const modal = document.createElement('dialog');
  modal.id = 'campaign-manager-modal';
  modal.setAttribute('aria-labelledby', 'campaign-heading');
  modal.innerHTML = `
    <div class="modal-card">
      <div class="modal-header">
        <h3 id="campaign-heading">${uiIcon('folders')} Manage campaigns</h3>
        <button class="icon-btn" id="close-campaign-modal" aria-label="Close campaigns">${uiIcon('x')}</button>
      </div>
      <form class="campaign-form">
        <input type="text" id="new-campaign-name" placeholder="Campaign name" aria-label="Campaign name">
        <button class="btn btn-primary" id="btn-create-campaign">${uiIcon('plus')} Create</button>
      </form>
      <div id="campaigns-list-container"></div>
    </div>
  `;
  document.body.appendChild(modal);
  modal.querySelector('#close-campaign-modal').addEventListener('click', () => modal.close());
  modal.addEventListener('click', e => { if (e.target === modal) modal.close(); });

  modal.querySelector('form').addEventListener('submit', async event => {
    event.preventDefault();
    const input = document.getElementById('new-campaign-name');
    let name = input.value.trim();
    if (!name) {
      const suggested = deriveCampaignName(STATE.activeCampaign || {}, '');
      const entered = prompt('Enter a name for this campaign:', suggested);
      if (!entered || !entered.trim()) return;
      name = entered.trim();
    }
    
    const newCamp = {
      id: 'camp_' + Math.random().toString(36).substring(2, 11),
      name: name,
      status: 'draft',
      progress_index: 0,
      total_members: 0,
      sent_count: 0,
      failed_count: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    
    if (STATE.activeCampaign) {
      const activeMeta = mapCampaignToMeta(STATE.activeCampaign);
      mapMetaToCampaign(activeMeta, newCamp);
      newCamp.id = 'camp_' + Math.random().toString(36).substring(2, 11);
      newCamp.name = name;
      newCamp.status = 'draft';
      newCamp.progress_index = 0;
      newCamp.sent_count = 0;
      newCamp.failed_count = 0;
    }
    // Each new campaign starts with its own isolated member list (never copies previous campaign's recipients)
    newCamp.audience_filter = 'selected';
    newCamp.audience_group = '';
    newCamp.audience_selected_ids = [];
    
    if (!await saveCampaignRemote(newCamp)) return;
    STATE.campaigns.push(newCamp);
    saveCampaignsToLocalStorage();
    input.value = '';
    
    selectCampaignAndReload(newCamp.id);
  });
}

function renderCampaignsList() {
  const container = document.getElementById('campaigns-list-container');
  if (!container) return;
  
  if (!STATE.campaigns || STATE.campaigns.length === 0) {
    container.innerHTML = `<div style="text-align:center;padding:1.5rem;color:var(--text2);">No campaigns found. Create one above!</div>`;
    return;
  }
  
  container.innerHTML = STATE.campaigns.map(c => {
    const isActive = STATE.activeCampaign && STATE.activeCampaign.id === c.id;
    let badgeColor = 'var(--text2)';
    let badgeBg = 'rgba(255,255,255,0.05)';
    if (c.status === 'sending') {
      badgeColor = 'var(--teal)';
      badgeBg = 'rgba(34,211,238,0.1)';
    } else if (c.status === 'paused') {
      badgeColor = 'var(--gold)';
      badgeBg = 'rgba(245,166,35,0.1)';
    } else if (c.status === 'completed') {
      badgeColor = 'var(--green)';
      badgeBg = 'rgba(34,211,163,0.1)';
    }
    
    const progressText = c.status !== 'draft' ? `(${c.progress_index}/${c.total_members})` : '';
    
    return `
      <div class="campaign-item ${isActive ? 'active' : ''}">
        <button class="campaign-open">
          <strong>${esc(c.name)} ${isActive ? '<small>Active</small>' : ''}</strong>
          <span>
            <span class="badge" style="color:${badgeColor};background:${badgeBg}">${esc(c.status)}</span>
            ${progressText} · ${new Date(c.created_at).toLocaleDateString()}
          </span>
        </button>
        <div style="display:flex;gap:0.25rem;">
          <button class="icon-btn" data-rename-campaign="${esc(c.id)}" title="Rename" style="padding:0.25rem;background:transparent;border:none;color:var(--text2);cursor:pointer;"><i class="fa-solid fa-pen"></i></button>
          <button class="icon-btn" data-delete-campaign="${esc(c.id)}" title="Delete" style="padding:0.25rem;background:transparent;border:none;color:var(--red);cursor:pointer;" ${isActive ? 'disabled style="opacity:0.5;cursor:not-allowed;"' : ''}><i class="fa-solid fa-trash"></i></button>
        </div>
      </div>
    `;
  }).join('');
  container.querySelectorAll('.campaign-open').forEach((button, index) => {
    const campaign = STATE.campaigns[index];
    button.addEventListener('click', () => selectCampaignAndReload(campaign.id));
  });
  container.querySelectorAll('[data-rename-campaign]').forEach(btn => {
    btn.addEventListener('click', () => {
      const c = STATE.campaigns.find(x => x.id === btn.dataset.renameCampaign);
      if (c) window.renameCampaignPrompt(c.id, c.name);
    });
  });
  container.querySelectorAll('[data-delete-campaign]').forEach(btn => {
    btn.addEventListener('click', () => window.deleteCampaignConfirm(btn.dataset.deleteCampaign));
  });
}

window.selectCampaignAndReload = selectCampaignAndReload;

window.renameCampaignPrompt = async function(id, currentName) {
  const newName = prompt('Enter new name for the campaign:', currentName);
  if (newName && newName.trim()) {
    const c = STATE.campaigns.find(x => x.id === id);
    if (c) {
      c.name = newName.trim();
      await saveCampaign(c);
      renderCampaignsList();
      updateTopbarCampaignSelect();
    }
  }
};

window.deleteCampaignConfirm = async function(id) {
  if (confirm('Are you sure you want to delete this campaign? This action cannot be undone.')) {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${window.API_BASE_URL}/api/campaigns/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers
      });
      if (response.ok) {
        STATE.campaigns = STATE.campaigns.filter(c => c.id !== id);
        saveCampaignsToLocalStorage();
        renderCampaignsList();
        updateTopbarCampaignSelect();
        showToast('Campaign deleted successfully.');
      } else {
        showToast('Failed to delete campaign from database.', 'err');
      }
    } catch (e) {
      console.error(e);
      showToast('Network error while deleting campaign.', 'err');
    }
  }
};

window.saveCampaign = saveCampaign;

document.addEventListener('DOMContentLoaded', () => {
  checkAuth();
  initializeHeader();
  if (_isAuthPage) return;
  const accent = localStorage.getItem('mp_accent_color');
  if (accent) document.documentElement.style.setProperty('--accent',accent);
  const prefs = JSON.parse(localStorage.getItem('mf_settings') || '{}');
  document.body.classList.toggle('compact-table',!!prefs.compactTables);
  document.body.classList.toggle('compact-ui',localStorage.getItem('mp_compact')==='true');
  if (prefs.liveDot === false) document.querySelector('.pulse-dot')?.remove();
  document.querySelectorAll('.nav-item[data-target],.choice-card,.theme-card,.aud-opt:not(button),.c-dot,.accent-dot').forEach(el => {
    el.tabIndex = 0;
    el.setAttribute('role','button');
    el.addEventListener('keydown',event=>{
      if (event.target === el && ['Enter',' '].includes(event.key)) { event.preventDefault(); el.click(); }
    });
  });
  for (const el of document.querySelectorAll('.modal-close')) el.setAttribute('aria-label','Close');
  document.addEventListener('keydown',event=>{
    if (event.key !== 'Escape') return;
    document.querySelector('.modal-overlay.open .modal-close')?.click();
  });
});

// ── USER-CAMPAIGN-MEMBER ACTIVITY TRACKING MODAL HANDLERS ──
window.getCurrentUserEmail = function() {
  try {
    const session = JSON.parse(localStorage.getItem('mf_session') || '{}');
    return session.user?.email || '';
  } catch(e) {
    return '';
  }
};

window.getCurrentUserId = function() {
  try {
    const session = JSON.parse(localStorage.getItem('mf_session') || '{}');
    return session.user?.id || '';
  } catch(e) {
    return '';
  }
};

window.getCurrentUserName = function() {
  try {
    const session = JSON.parse(localStorage.getItem('mf_session') || '{}');
    return session.user?.name || session.user?.email?.split('@')[0] || '';
  } catch {
    return '';
  }
};

window.viewCampaignsByUser = async function(userId, email) {
  document.getElementById('view-campaigns-user-email').textContent = email;
  const modal = document.getElementById('modal-admin-view-campaigns');
  if (modal) modal.classList.add('open');
  
  const tbody = document.getElementById('modal-admin-view-campaigns-tbody');
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:1.5rem;color:var(--text2)">Loading campaigns...</td></tr>`;
  }
  
  try {
    const headers = await getAuthHeaders();
    const response = await fetch(`${window.API_BASE_URL}/api/campaigns?all=true`, { headers });
    if (!response.ok) throw new Error('API failed');
    const result = await response.json();
    const campaigns = result.data || [];
    
    const filtered = campaigns.filter(c => c.user_id === userId || (c.custom && c.custom.created_by === email));
    
    if (tbody) {
      if (!filtered.length) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:1.5rem;color:var(--text2)">No campaigns run by this user.</td></tr>`;
        return;
      }
      
      tbody.innerHTML = filtered.map(c => {
        const aud = c.audience_filter === 'group' ? `Group: ${c.audience_group}` : (c.audience_filter === 'selected' ? 'Selected' : 'All');
        let statusBadge = '<span class="badge badge-gray">Draft</span>';
        if (c.status === 'completed') statusBadge = '<span class="badge badge-green">Completed</span>';
        else if (c.status === 'sending') statusBadge = '<span class="badge badge-blue">Sending</span>';
        else if (c.status === 'paused') statusBadge = '<span class="badge badge-warn">Paused</span>';
        
        return `<tr>
          <td style="padding:8px;"><strong>${esc(c.name)}</strong></td>
          <td style="padding:8px;">${esc(aud)}</td>
          <td style="padding:8px;">${c.sent_count || 0}</td>
          <td style="padding:8px;">${c.failed_count || 0}</td>
          <td style="padding:8px;">${statusBadge}</td>
          <td style="padding:8px;font-size:0.74rem;color:var(--text2)">${new Date(c.updated_at || c.created_at).toLocaleDateString()}</td>
        </tr>`;
      }).join('');
    }
  } catch(e) {
    console.error(e);
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:1.5rem;color:var(--red2)">Failed to load campaigns.</td></tr>`;
    }
  }
};

window.viewMembersByUser = function(userId, email) {
  document.getElementById('view-members-user-email').textContent = email;
  const modal = document.getElementById('modal-admin-view-members');
  if (modal) modal.classList.add('open');
  
  const tbody = document.getElementById('modal-admin-view-members-tbody');
  if (tbody) {
    tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:1.5rem;color:var(--text2)">Filtering members...</td></tr>`;
  }
  
  const filtered = (STATE.members || []).filter(m => m.custom && m.custom.created_by && m.custom.created_by.toLowerCase() === email.toLowerCase());
  
  if (tbody) {
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:1.5rem;color:var(--text2)">No members added by this user.</td></tr>`;
      return;
    }
    
    tbody.innerHTML = filtered.map(m => `
      <tr>
        <td style="padding:8px;"><strong>${esc(m.name)}</strong></td>
        <td style="padding:8px;color:var(--text2)">${esc(m.email)}</td>
        <td style="padding:8px;color:var(--text2)">${esc(m.college || '—')}</td>
        <td style="padding:8px;color:var(--text2)">${esc(m.phone || '—')}</td>
        <td style="padding:8px;">${m.group ? `<span class="group-pill" style="background:${avatarColor(m.group)}22;color:${avatarColor(m.group)}">${esc(m.group)}</span>` : '—'}</td>
      </tr>
    `).join('');
  }
};

// Bind common close actions for the modals
document.addEventListener('DOMContentLoaded', () => {
  const closeCampaignsBtn = document.getElementById('modal-admin-view-campaigns-close');
  const cancelCampaignsBtn = document.getElementById('modal-admin-view-campaigns-cancel');
  const campaignsModal = document.getElementById('modal-admin-view-campaigns');
  if (closeCampaignsBtn && campaignsModal) closeCampaignsBtn.addEventListener('click', () => campaignsModal.classList.remove('open'));
  if (cancelCampaignsBtn && campaignsModal) cancelCampaignsBtn.addEventListener('click', () => campaignsModal.classList.remove('open'));

  const closeMembersBtn = document.getElementById('modal-admin-view-members-close');
  const cancelMembersBtn = document.getElementById('modal-admin-view-members-cancel');
  const membersModal = document.getElementById('modal-admin-view-members');
  if (closeMembersBtn && membersModal) closeMembersBtn.addEventListener('click', () => membersModal.classList.remove('open'));
  if (cancelMembersBtn && membersModal) cancelMembersBtn.addEventListener('click', () => membersModal.classList.remove('open'));
});
