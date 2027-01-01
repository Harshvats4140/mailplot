/* ══════════════════════════════════════════════════════════
   MAILPILOT — Broadcast Logic
   ══════════════════════════════════════════════════════════ */

// Hardened security: Removed local plaintext credentials. All SMTP details managed server-side.

let broadcastTimer = null;
// Tracks IDs of members successfully delivered to in the current broadcast run
let sentMemberIds = [];
const pendingBroadcastSendKeys = new Map();

function getBroadcastSendKey(member) {
  const campaignId = String(STATE.activeCampaign?.id || 'manual');
  const recipientId = String(member.id || member.email || '').trim().toLowerCase();
  const storageKey = `mf_broadcast_send_key:${encodeURIComponent(campaignId)}:${encodeURIComponent(recipientId)}`;
  let key = pendingBroadcastSendKeys.get(storageKey) || '';
  try { key ||= localStorage.getItem(storageKey) || ''; } catch { /* use this page's memory */ }
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(key)) key = createIdempotencyKey();
  pendingBroadcastSendKeys.set(storageKey, key);
  try { localStorage.setItem(storageKey, key); } catch { /* use this page's memory */ }
  return { key, storageKey };
}

function clearBroadcastSendKey(storageKey) {
  pendingBroadcastSendKeys.delete(storageKey);
  try { localStorage.removeItem(storageKey); } catch { /* ignore unavailable browser storage */ }
}

function pauseForUnconfirmedSend(member, message) {
  STATE.sessionSendCount = Math.max(0, (STATE.sessionSendCount || 0) - 1);
  addLog(`Delivery not confirmed for ${member.email}. ${message}`, 'warn');
  pauseBroadcast();
  showToast(message, 'warn');
}

function saveSMTPConfigs() {
  try {
    const metaStr = localStorage.getItem('mf_composer_meta') || '{}';
    const meta = JSON.parse(metaStr);
    
    // Do NOT write sensitive SMTP credentials to client-side localStorage!
    meta.audienceFilter = STATE.broadcastAudience || 'all';
    meta.audienceGroup = STATE.broadcastGroup || '';
    meta.audienceSelectedIds = getCampaignSelectedIds();

    saveComposerMeta(meta);

    if (STATE.activeCampaign) {
      mapMetaToCampaign(meta, STATE.activeCampaign);
      saveCampaign(STATE.activeCampaign);
    }
  } catch (e) {
    console.error("Error saving configs: ", e);
  }
}

function fillSmtpFields(s = {}) {
  const setIf = (id, val) => {
    const el = document.getElementById(id);
    if (el && val !== undefined && val !== '') el.value = val;
  };
  setIf('smtp-from-email', s.fromEmail);
  setIf('smtp-from-name', s.fromName);
  setIf('smtp-host', s.smtpHost);
  setIf('smtp-port', s.smtpPort || '587');
  setIf('smtp-secure', s.smtpEncryption || 'tls');
  setIf('smtp-user', s.smtpUser);
  setIf('smtp-pass', s.smtpPass);
  setIf('smtp-delay', s.sendDelay);
  setIf('smtp-batch-size', s.batchSize);
  setIf('smtp-batch-pause', s.batchPause);
}

async function loadSMTPConfigs() {
  load(); // call shared load

  // Clean up legacy local credentials from storage
  localStorage.removeItem('mf_smtp_pass');
  localStorage.removeItem('mf_smtp_user');

  // Pre-fill non-secret sender identity & pacing immediately from local cache
  let cached = {};
  try { cached = JSON.parse(localStorage.getItem('mf_settings') || '{}'); } catch {}
  fillSmtpFields(cached);

  try {
    // Ensure Supabase config & session are ready before calling /api/settings
    if (typeof loadSupabaseConfig === 'function') await loadSupabaseConfig();
    if (typeof initSupabaseClient === 'function') initSupabaseClient();
    const headers = await getAuthHeaders();
    const res = await apiFetch(`${window.API_BASE_URL}/api/settings`, { headers });
    if (res.ok) {
      const data = await res.json();
      if (data.success && data.settings) {
        const s = data.settings;
        fillSmtpFields(s);
        const sanitized = { ...s };
        delete sanitized.smtpPass;
        delete sanitized.googleAppPasswords;
        localStorage.setItem('mf_settings', JSON.stringify(sanitized));
        const configured = Boolean(s.gmailConnected || s.outlookConnected || s.zohoConnected || (s.smtpHost && s.smtpUser && s.smtpPass));
        window._gmailOAuthConnected = Boolean(s.gmailConnected);
        window._outlookOAuthConnected = Boolean(s.outlookConnected);
        window._zohoOAuthConnected = Boolean(s.zohoConnected);
        applySmtpUiState(configured, s);
        return;
      }
    }
    applySmtpUiState(false, cached);
  } catch (e) {
    console.error("Error loading SMTP settings from server: ", e);
    applySmtpUiState(false, cached);
  }
}

const SMTP_INPUT_IDS = ['smtp-from-email','smtp-from-name','smtp-host','smtp-port','smtp-user','smtp-pass','smtp-delay','smtp-batch-size','smtp-batch-pause'];

function setSmtpLocked(locked) {
  for (const id of SMTP_INPUT_IDS) {
    const el = document.getElementById(id);
    if (el) el.readOnly = locked;
  }
  const saveBtn = document.getElementById('btn-save-smtp-broadcast');
  if (saveBtn) saveBtn.style.display = locked ? 'none' : '';
}

function applySmtpUiState(configured, s = {}) {
  const wrapper = document.getElementById('smtp-fields-wrapper');
  const gmailBox = document.getElementById('bc-gmail-connect-box');
  const summary = document.getElementById('smtp-saved-summary');
  const summaryText = document.getElementById('smtp-saved-summary-text');
  const editBtn = document.getElementById('btn-edit-smtp-broadcast');
  const toggleBtn = document.getElementById('btn-toggle-smtp-visibility');
  const toggleText = document.getElementById('toggle-smtp-visibility-text');

  const gmailBtn = document.getElementById('btn-connect-gmail-broadcast');
  if (gmailBtn) gmailBtn.style.display = (s.gmailConfigured === false && !s.gmailConnected) ? 'none' : '';
  const outlookBtn = document.getElementById('btn-connect-outlook-broadcast');
  if (outlookBtn) outlookBtn.style.display = (s.outlookConfigured === false && !s.outlookConnected) ? 'none' : '';
  const zohoBtn = document.getElementById('btn-connect-zoho-broadcast');
  if (zohoBtn) zohoBtn.style.display = (s.zohoConfigured === false && !s.zohoConnected) ? 'none' : '';

  if (configured) {
    setSmtpLocked(true);
    if (gmailBox) gmailBox.style.display = 'none';
    if (summary) summary.style.display = 'flex';
    if (summaryText) {
      if (s.outlookConnected && (s.sendMethod === 'outlook-oauth' || (!s.gmailConnected && !s.zohoConnected))) {
        summaryText.textContent = `Connected with Outlook · ${s.outlookEmail || s.fromEmail || 'Outlook'} — Delay ${s.sendDelay || 300}ms, Batch ${s.batchSize || 50}`;
      } else if (s.zohoConnected && (s.sendMethod === 'zoho-oauth' || !s.gmailConnected)) {
        summaryText.textContent = `Connected with Zoho Mail · ${s.zohoEmail || s.fromEmail || 'Zoho'} — Delay ${s.sendDelay || 300}ms, Batch ${s.batchSize || 50}`;
      } else if (s.gmailConnected) {
        summaryText.textContent = `Connected with Gmail · ${s.gmailEmail || s.fromEmail || 'Gmail'} — Delay ${s.sendDelay || 300}ms, Batch ${s.batchSize || 50}`;
      } else {
        summaryText.textContent = `Saved · ${s.smtpHost} (${s.fromEmail || s.smtpUser}) — Delay ${s.sendDelay || 300}ms, Batch ${s.batchSize || 50}`;
      }
    }
    const hideManualControls = Boolean(s.gmailConnected || s.outlookConnected || s.zohoConnected);
    if (editBtn) editBtn.style.display = hideManualControls ? 'none' : '';
    if (toggleBtn) toggleBtn.style.display = hideManualControls ? 'none' : '';
    if (wrapper) wrapper.style.display = 'none';
    if (toggleText) toggleText.textContent = 'Show Details';
    if (toggleBtn?.querySelector('i')) toggleBtn.querySelector('i').className = 'fa-solid fa-eye';
  } else {
    setSmtpLocked(false);
    if (gmailBox) gmailBox.style.display = 'flex';
    if (summary) summary.style.display = 'none';
    if (editBtn) editBtn.style.display = 'none';
    if (toggleBtn) toggleBtn.style.display = '';
    if (wrapper) wrapper.style.display = 'none';
    if (toggleText) toggleText.textContent = 'Manual SMTP';
    if (toggleBtn?.querySelector('i')) toggleBtn.querySelector('i').className = 'fa-solid fa-sliders';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(location.search);
  const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
  const hashProvider = hashParams.get('oauth') === 'handoff' ? hashParams.get('provider') : '';
  const provider = ['gmail', 'outlook'].find(name => urlParams.has(name) || hashProvider === name);
  if (provider) void finishBroadcastOAuth(provider, urlParams, hashParams);

  document.getElementById('btn-connect-outlook-broadcast')?.addEventListener('click', async () => {
    const btn = document.getElementById('btn-connect-outlook-broadcast');
    const prev = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Opening Microsoft…';
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `${window.API_BASE_URL}/api/outlook/connect?returnOrigin=${encodeURIComponent(location.origin)}&returnPage=broadcast.html`,
        { headers }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.url) {
        showToast(data.error || 'Could not start Microsoft sign-in.', 'err');
        btn.disabled = false;
        btn.innerHTML = prev;
        return;
      }
      location.href = data.url;
    } catch {
      showToast('Network error starting Microsoft sign-in.', 'err');
      btn.disabled = false;
      btn.innerHTML = prev;
    }
  });

  document.getElementById('btn-connect-gmail-broadcast')?.addEventListener('click', async () => {
    const btn = document.getElementById('btn-connect-gmail-broadcast');
    const prev = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Opening Google…';
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `${window.API_BASE_URL}/api/gmail/connect?returnOrigin=${encodeURIComponent(location.origin)}&returnPage=broadcast.html`,
        { headers }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.url) {
        showToast(data.error || 'Could not start Google sign-in.', 'err');
        btn.disabled = false;
        btn.innerHTML = prev;
        return;
      }
      location.href = data.url;
    } catch {
      showToast('Network error starting Google sign-in.', 'err');
      btn.disabled = false;
      btn.innerHTML = prev;
    }
  });
});

async function finishBroadcastOAuth(provider, urlParams, hashParams = new URLSearchParams()) {
  const resultType = urlParams.get(provider) || (hashParams.get('oauth') === 'handoff' && hashParams.get('provider') === provider ? 'handoff' : '');
  const handoff = urlParams.get('handoff') || hashParams.get('handoff');
  history.replaceState({}, '', location.pathname);
  if (resultType === 'error') {
    showToast(urlParams.get('reason') || 'Could not connect your email account.', 'err');
    return;
  }
  if (resultType !== 'handoff') {
    showToast('Please connect your email account again to finish setup.', 'err');
    return;
  }
  const result = await window.completeOAuthHandoff(provider, handoff);
  if (!result.success) {
    showToast(result.error, 'err');
    return;
  }
  const label = provider === 'outlook' ? 'Outlook' : 'Gmail';
  showToast(result.email ? `${label} connected: ${result.email}` : `${label} connected!`);
  await loadSMTPConfigs();
}

async function saveSmtpToServer() {
  const get = id => (document.getElementById(id)?.value || '').trim();
  const payload = {
    fromEmail: get('smtp-from-email'),
    fromName: get('smtp-from-name'),
    smtpHost: get('smtp-host'),
    smtpPort: get('smtp-port') || '587',
    smtpUser: get('smtp-user'),
    smtpPass: get('smtp-pass'),
    sendDelay: parseInt(get('smtp-delay'), 10) || 300,
    batchSize: parseInt(get('smtp-batch-size'), 10) || 50,
    batchPause: parseInt(get('smtp-batch-pause'), 10) || 10
  };
  if (!payload.smtpHost || !payload.smtpUser || !payload.smtpPass) {
    showToast('Enter SMTP Host, Username, and Password / App Key first.', 'warn');
    return false;
  }
  const btn = document.getElementById('btn-save-smtp-broadcast');
  if (btn) btn.disabled = true;
  try {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`${window.API_BASE_URL}/api/settings`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ settings: payload })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Could not save SMTP settings.');
    }
    const s = data.settings || payload;
    const sanitized = { ...s };
    delete sanitized.smtpPass;
        delete sanitized.googleAppPasswords;
    localStorage.setItem('mf_settings', JSON.stringify(sanitized));
    if (document.getElementById('smtp-pass')) document.getElementById('smtp-pass').value = s.smtpPass || '••••••••';
    applySmtpUiState(Boolean(s.smtpHost && s.smtpUser && s.smtpPass), s);
    showToast('SMTP details saved! You will not need to enter them again.');
    return true;
  } catch (err) {
    showToast(err.message || 'Failed to save SMTP settings.', 'err');
    return false;
  } finally {
    if (btn) btn.disabled = false;
  }
}

function buildEmailHTML(member) {
  let meta = {};
  try { meta = JSON.parse(localStorage.getItem('mf_composer_meta') || '{}') || {}; } catch { meta = {}; }
  if (meta.codeEdited && meta.customHtml) {
    return mergeTags(meta.customHtml, member, true, true);
  }

  const v = (key, fallback = '') => meta[key] !== undefined ? meta[key] : fallback;
  const bannerSel = v('banner', 'none');
  const banner = bannerSel === 'custom' ? v('bannerUrl') : bannerSel;
  const hasBanner = banner && banner !== 'none';

  const subject = mergeTags(v('subject'), member, true);
  const greeting = mergeTags(v('greeting'), member, true);
  const body = esc(mergeTags(v('body'), member, true)).replace(/\n/g, '<br>');
  const title = mergeTags(v('title'), member, true);
  const btnText = mergeTags(v('btnText'), member, true);
  const btnUrl = safeEmailHref(mergeTags(v('btnUrl'), member, true));
  const sig = mergeTags(v('signature'), member, true);
  const footer = mergeTags(v('footer'), member, true);
  const orgName = mergeTags(v('orgName'), member, true) || 'MailPilot Studio';
  const orgUrl = mergeTags(v('orgUrl'), member, true) || 'https://www.mailpilot.cv';

  const showEvent = !!v('showEventDetails', false);
  const eDate = v('eventDate');
  const eTime = v('eventTime');
  const eLoc = v('eventLoc');
  const eAgenda = v('eventAgenda', '');
  const agendaItems = eAgenda.split('\n').filter(x => x.trim()).map(a =>
    `<tr><td style="padding:5px 0;color:#555;font-size:14px;border-bottom:1px solid #f0f0f0">• ${esc(a.trim())}</td></tr>`
  ).join('');

  const bg = v('bgColor', '#ffffff');
  const btn = v('btnColor', '#1f6feb');
  const accent = v('accentColor', '#1f6feb');
  const font = v('fontFamily', 'Arial, sans-serif');
  const width = v('emailWidth', 600);
  const isDark = bg === '#0d1117';
  const textMain = isDark ? '#e6edf3' : '#1a1a2e';
  const textSub = isDark ? '#8b949e' : '#555';
  const cardBg = isDark ? '#161b22' : '#f8f9fc';
  const borderC = isDark ? '#30363d' : '#e8ecf0';

  const styleClose = '</' + 'style>';
  const msoStyle = `<!--[if mso]><style>body,table,td,p,a{font-family:${esc(font)}!important}${styleClose}<![endif]-->`;

  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${esc(subject)}</title>`,
    msoStyle,
    '</' + 'head>',
    `<body style="margin:0;padding:0;background:#e8ecf0;font-family:${esc(font)}">`,
    `<div style="display:none;font-size:1px;color:#e8ecf0;max-height:0;overflow:hidden">${esc(footer)}</div>`,
    `<table width="100%" cellpadding="0" cellspacing="0" style="background:#e8ecf0;padding:20px 0">`,
    '<tr><td align="center">',
    `<table width="${width}" cellpadding="0" cellspacing="0" style="max-width:${width}px;width:100%;background:${bg};border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.10)">`,
    `<tr><td style="background:linear-gradient(90deg,${accent},${btn});height:4px;line-height:4px;font-size:4px">&nbsp;</td></tr>`,
    hasBanner ? `<tr><td style="padding:0;line-height:0"><img src="${esc(banner)}" width="${width}" alt="Banner" style="display:block;width:100%;max-height:240px;object-fit:cover"></td></tr>` : '',
    `<tr><td style="padding:36px 40px 28px;background:${bg}">`,
    `<h1 style="margin:0 0 20px;font-size:26px;font-weight:700;color:${textMain};line-height:1.2">${esc(title)}</h1>`,
    `<p style="margin:0 0 14px;font-size:16px;color:${textMain};font-weight:600">${esc(greeting)}</p>`,
    `<p style="margin:0 0 24px;font-size:15px;color:${textSub};line-height:1.7">${body}</p>`,
    showEvent && (eDate || eLoc || eTime) ? [
      `<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;background:${cardBg};border-radius:8px;border:1px solid ${borderC}">`,
      `<tr><td style="padding:18px 20px">`,
      `<p style="margin:0 0 12px;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${accent}">Event Details</p>`,
      eDate ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:8px"><tr><td width="24" style="vertical-align:top;padding-top:2px"><span style="color:${accent};font-size:15px">&#128197;</span></td><td style="font-size:14px;color:${textMain};font-weight:600">${esc(eDate)}${eTime ? ` &nbsp;&middot;&nbsp; <span style="font-weight:400;color:${textSub}">${esc(eTime)}</span>` : ''}</td></tr></table>` : '',
      eLoc ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:8px"><tr><td width="24" style="vertical-align:top;padding-top:2px"><span style="color:${accent};font-size:15px">&#128205;</span></td><td style="font-size:14px;color:${textMain}">${esc(eLoc)}</td></tr></table>` : '',
      agendaItems ? `<p style="margin:12px 0 6px;font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:${textSub}">Agenda</p><table width="100%" cellpadding="0" cellspacing="0">${agendaItems}</table>` : '',
      '</td></tr></table>',
    ].join('') : '',
    btnUrl ? [
      `<table cellpadding="0" cellspacing="0" style="margin-bottom:28px">`,
      `<tr><td style="border-radius:8px;background:${btn}">`,
      `<a href="${esc(btnUrl)}" target="_blank" style="display:inline-block;padding:14px 32px;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;border-radius:8px;letter-spacing:0.02em">${esc(btnText)}</a>`,
      `</td></tr></table>`,
    ].join('') : '',
    (meta.includeOrgSignature !== false && typeof window.buildOrgSignatureHTML === 'function'
      ? window.buildOrgSignatureHTML({ ...(window.loadStoredOrgSettings ? window.loadStoredOrgSettings() : {}), signature: sig, orgName: orgName || '', orgUrl: orgUrl || '' }, { isDark, accentFallback: accent, font })
      : `<p style="margin:0 0 4px;font-size:14px;color:${textSub}">${esc(sig)}</p>`),
    '</td></tr>',
    `<tr><td style="background:${cardBg};border-top:1px solid ${borderC};padding:20px 40px;text-align:center">`,
    `<p style="margin:0 0 6px;font-size:13px;font-weight:600;color:${textMain}"><a href="${esc(orgUrl)}" style="color:${accent};text-decoration:none">${esc(orgName)}</a></p>`,
    `<p style="margin:0;font-size:11px;color:${textSub};line-height:1.6">${footer.replace(/\n/g, '<br>')}</p>`,
    `<p style="margin:8px 0 0;font-size:10px;color:${textSub}"><a href="{{unsubscribe_url}}" style="color:${textSub}">Unsubscribe</a> &nbsp;&middot;&nbsp; <a href="${esc(orgUrl)}" style="color:${textSub}">${esc(orgName)}</a></p>`,
    '</td></tr>',
    `<tr><td style="background:linear-gradient(90deg,${btn},${accent});height:3px;line-height:3px;font-size:3px">&nbsp;</td></tr>`,
    '</table>',
    '</td></tr>',
    '</table>',
    '</body>',
    '</html>',
  ].join('\n');
}

function getBroadcastPrefs() {
  try {
    return JSON.parse(localStorage.getItem('mf_settings') || '{}');
  } catch {
    return {};
  }
}

function getCampaignSelectedIds() {
  if (STATE.activeCampaign) {
    return Array.isArray(STATE.activeCampaign.audience_selected_ids)
      ? STATE.activeCampaign.audience_selected_ids.map(String)
      : [];
  }
  try { return JSON.parse(localStorage.getItem('mf_selected_ids') || '[]').map(String); } catch { return []; }
}

function setCampaignSelectedIds(ids) {
  const clean = [...new Set((ids || []).map(String).filter(Boolean))];
  if (STATE.activeCampaign) {
    STATE.activeCampaign.audience_selected_ids = clean;
    if (typeof saveCampaign === 'function') saveCampaign(STATE.activeCampaign);
  } else {
    try { localStorage.setItem('mf_selected_ids', JSON.stringify(clean)); } catch {}
  }
  updateBroadcastAudience();
}

function renderCampaignMemberPicker() {
  const picker = document.getElementById('campaign-members-picker');
  const list = document.getElementById('bc-sel-list');
  if (!picker || !list) return;
  const show = STATE.broadcastAudience === 'selected';
  picker.style.display = show ? 'block' : 'none';
  if (!show) return;

  const q = (document.getElementById('bc-sel-search')?.value || '').trim().toLowerCase();
  const selected = new Set(getCampaignSelectedIds());
  const members = (STATE.members || []).filter(m => {
    if (m.is_deleted || m.custom?.user_hidden) return false;
    if (!q) return true;
    return `${m.name || ''} ${m.email || ''} ${m.group || ''}`.toLowerCase().includes(q);
  });

  if (!members.length) {
    list.innerHTML = '<div style="font-size:0.78rem;color:var(--text2);padding:0.5rem">No members match. Add contacts in Members first.</div>';
    return;
  }

  list.innerHTML = members.map(m => {
    const id = String(m.id);
    const checked = selected.has(id) ? ' checked' : '';
    const unsub = m.custom?.unsubscribed ? ' <span style="color:var(--red,#f25c6e);font-size:0.68rem">(unsubscribed)</span>' : '';
    return `<label style="display:flex;align-items:center;gap:0.5rem;padding:0.35rem 0.5rem;border-radius:6px;background:var(--bg3);cursor:pointer;font-size:0.79rem">
      <input type="checkbox" class="bc-sel-cb" value="${esc(id)}"${checked}>
      <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><strong>${esc(m.name || m.email)}</strong> <span style="color:var(--text2)">${esc(m.email)}</span>${unsub}</span>
      <span style="font-size:0.68rem;color:var(--text2)">${esc(m.group || 'General')}</span>
    </label>`;
  }).join('');
}

function renderBroadcastInlinePreview() {
  const iframe = document.getElementById('bc-preview-iframe');
  if (!iframe) return;
  const aud = getAudience();
  const sample = aud[0] || (STATE.members || []).find(m => !m.is_deleted && !m.custom?.user_hidden) || {
    name: 'Alex Morgan', email: 'alex@example.com', college: 'Ascent Circle', group: 'General'
  };
  let meta = {};
  try { meta = JSON.parse(localStorage.getItem('mf_composer_meta') || '{}') || {}; } catch { meta = {}; }
  const subject = STATE.activeCampaign?.subject || meta.subject || '(No subject)';
  const toEl = document.getElementById('bc-prev-to');
  const subjEl = document.getElementById('bc-prev-subject');
  if (toEl) toEl.textContent = `${sample.name || sample.email} <${sample.email}>`;
  if (subjEl) subjEl.textContent = typeof mergeTags === 'function' ? mergeTags(subject, sample) : subject;
  try {
    iframe.srcdoc = buildEmailHTML(sample);
  } catch {
    iframe.srcdoc = '<p style="font-family:sans-serif;padding:16px">Open Composer to design your email.</p>';
  }
}

function getAudience() {
  const prefs = getBroadcastPrefs();
  const validateEmails = prefs.validateEmails !== false;
  const skipDuplicates = prefs.skipDuplicates !== false;
  const requireConsent = prefs.requireConsent === true;

  let activeMembers = (STATE.members || []).filter(m => {
    if (m.is_deleted || m.custom?.user_hidden) return false;
    if (m.custom && m.custom.unsubscribed === true) return false;
    if (validateEmails && !isValidEmail(m.email)) return false;
    if (requireConsent && !(m.custom && (m.custom.consent === true || m.custom.opted_in === true))) return false;
    return true;
  });

  if (STATE.broadcastAudience === 'group') {
    activeMembers = activeMembers.filter(m => m.group === STATE.broadcastGroup);
  } else if (STATE.broadcastAudience === 'selected') {
    const selectedIds = new Set(getCampaignSelectedIds());
    activeMembers = activeMembers.filter(m => selectedIds.has(String(m.id)));
  }

  if (skipDuplicates) {
    const seen = new Set();
    activeMembers = activeMembers.filter(m => {
      const key = String(m.email || '').trim().toLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  return activeMembers;
}

function updateBroadcastAudience() {
  const activeMembers = (STATE.members || []).filter(m => !m.is_deleted && !m.custom?.user_hidden);
  const selectedIds = new Set(getCampaignSelectedIds());
  
  let unsubscribedCount = 0;
  if (STATE.broadcastAudience === 'all') {
    unsubscribedCount = activeMembers.filter(m => m.custom && m.custom.unsubscribed === true).length;
  } else if (STATE.broadcastAudience === 'group') {
    unsubscribedCount = activeMembers.filter(m => m.group === STATE.broadcastGroup && m.custom && m.custom.unsubscribed === true).length;
  } else if (STATE.broadcastAudience === 'selected') {
    unsubscribedCount = activeMembers.filter(m => selectedIds.has(String(m.id)) && m.custom && m.custom.unsubscribed === true).length;
  }

  const aud = getAudience();
  const bcTotalEl = document.getElementById('bc-total');
  if (bcTotalEl) bcTotalEl.textContent = aud.length;
  
  const allCountEl = document.getElementById('aud-count-all');
  const globalUnsubscribedCount = activeMembers.filter(m => m.custom && m.custom.unsubscribed === true).length;
  if (allCountEl) allCountEl.textContent = activeMembers.length - globalUnsubscribedCount;

  const selCountEl = document.getElementById('aud-count-selected');
  if (selCountEl) selCountEl.textContent = selectedIds.size;

  renderCampaignMemberPicker();
  renderBroadcastInlinePreview();

  // Update disclaimer for unsubscribed members
  const discEl = document.getElementById('unsubscribed-disclaimer');
  const discCountEl = document.getElementById('unsubscribed-excluded-count');
  if (discEl && discCountEl) {
    if (unsubscribedCount > 0) {
      discCountEl.textContent = unsubscribedCount;
      discEl.style.display = 'flex';
    } else {
      discEl.style.display = 'none';
    }
  }
}

function renderGroups() {
  const bcSel = document.getElementById('bc-group-select');
  if (bcSel) {
    bcSel.innerHTML = `<option value="">— Select group —</option>${STATE.groups.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}`;
    if (STATE.broadcastGroup) bcSel.value = STATE.broadcastGroup;
  }
}

function addLog(msg, type = 'info') {
  const terminal = document.getElementById('logs-terminal');
  if (!terminal) return;
  const line = document.createElement('div');
  line.className = `log-line ${esc(type)}`;
  const stamp = document.createElement('span');
  stamp.className = 'log-ts';
  stamp.textContent = `[${ts()}] `;
  line.append(stamp, document.createTextNode(String(msg || '')));
  terminal.appendChild(line);
  terminal.scrollTop = terminal.scrollHeight;

  // Persist logs to localStorage when detailed logging is enabled, honoring retention
  try {
    const prefs = getBroadcastPrefs();
    if (prefs.detailedLogs === false) return;
    let logs = JSON.parse(localStorage.getItem('mf_broadcast_logs') || '[]');
    logs.push({ msg, type, time: ts(), createdAt: Date.now() });
    const retDays = prefs.logRetention && prefs.logRetention !== 'never' ? parseInt(prefs.logRetention, 10) : 0;
    if (retDays > 0) {
      const cutoff = Date.now() - retDays * 86400000;
      logs = logs.filter(entry => !entry.createdAt || entry.createdAt >= cutoff);
    }
    if (logs.length > 500) logs.splice(0, logs.length - 500);
    localStorage.setItem('mf_broadcast_logs', JSON.stringify(logs));
  } catch (e) { }
}

async function deleteInvalidMember(id, email) {
  if (!await deleteMemberFromDatabase(id)) return;
  STATE.members = STATE.members.filter(x => x.id !== id);
  if (STATE.previewMemberId === id) STATE.previewMemberId = null;
  save();
  updateBroadcastAudience();
  addLog(`🗑️ Removed invalid email <${email}> from member database.`, 'sys');
}

function handleSMTPFailure(result, member) {
  const errorMsg = result.error || 'SMTP Relay Error';
  addLog(`✗ Failed   → ${member.email} | ${errorMsg}`, 'err');

  const failedEl = document.getElementById('bc-failed');
  let failedCount = 0;
  if (failedEl) {
    failedCount = parseInt(failedEl.textContent || '0') + 1;
    failedEl.textContent = failedCount;
  }
  const prefs = getBroadcastPrefs();
  if (prefs.notifyFailure !== false) {
    const sentCount = parseInt(document.getElementById('bc-delivered')?.textContent || '0');
    const totalAttempted = sentCount + failedCount;
    if (totalAttempted >= 5 && (failedCount / totalAttempted) > 0.1 && !window._highFailureWarned) {
      window._highFailureWarned = true;
      showToast(`High failure rate: ${Math.round((failedCount / totalAttempted) * 100)}% of sends failed.`, 'warn');
    }
  }

  // Determine if it is a permanent failure or transient
  let shouldDelete = false;
  const msg = errorMsg.toLowerCase();

  const isRateLimitOrQuota =
    msg.includes('limit') ||
    msg.includes('quota') ||
    msg.includes('exceed') ||
    msg.includes('throttled') ||
    msg.includes('too many messages') ||
    msg.includes('temp') ||
    msg.includes('try again') ||
    msg.includes('later') ||
    msg.includes('max');

  const isSpamOrBlock =
    msg.includes('spam') ||
    msg.includes('suspicious') ||
    msg.includes('blocked') ||
    msg.includes('blocklist') ||
    msg.includes('blacklist') ||
    msg.includes('reputation') ||
    msg.includes('policy') ||
    msg.includes('abuse') ||
    msg.includes('rbl') ||
    msg.includes('dnsbl');

  const isAuthOrConnError =
    result.code === 'EAUTH' ||
    result.code === 'CONNECTION' ||
    result.code === 'ESOCKET' ||
    result.code === 'ETIMEOUT' ||
    result.code === 'ENOTFOUND' ||
    result.code === 'ECONNREFUSED' ||
    result.code === 'ECONNRESET' ||
    result.command === 'CONN' ||
    result.command === 'AUTH' ||
    result.command === 'HELO' ||
    result.command === 'EHLO' ||
    result.command === 'MAIL FROM' ||
    msg.includes('auth') ||
    msg.includes('login') ||
    msg.includes('credential') ||
    msg.includes('password') ||
    msg.includes('username') ||
    msg.includes('connect') ||
    msg.includes('timeout') ||
    msg.includes('port') ||
    msg.includes('dns') ||
    msg.includes('socket') ||
    msg.includes('tls') ||
    msg.includes('ssl') ||
    msg.includes('network') ||
    msg.includes('offline') ||
    msg.includes('refused') ||
    msg.includes('reset');

  const isTransientResponseCode =
    result.responseCode >= 400 && result.responseCode < 500;

  const isTransient = isRateLimitOrQuota || isSpamOrBlock || isAuthOrConnError || isTransientResponseCode;

  if (!isTransient) {
    const hasRecipientCommandOrCode =
      result.command === 'RCPT TO' ||
      result.code === 'EENVELOPE' ||
      [550, 553, 551, 501, 521, 554].includes(result.responseCode);

    const isRecipientError =
      msg.includes('recipient') ||
      msg.includes('mailbox') ||
      msg.includes('address') ||
      msg.includes('user unknown') ||
      msg.includes('no such user') ||
      msg.includes('does not exist') ||
      msg.includes('rejected') ||
      msg.includes('unreachable') ||
      msg.includes('invalid') ||
      msg.includes('not found') ||
      msg.includes('550') ||
      msg.includes('553') ||
      msg.includes('551') ||
      msg.includes('501') ||
      msg.includes('521') ||
      msg.includes('554');

    if (hasRecipientCommandOrCode || isRecipientError) {
      shouldDelete = true;
    }
  }

  if (shouldDelete) {
    deleteInvalidMember(member.id, member.email);
  } else {
    let reason = 'transient error';
    if (isAuthOrConnError) reason = 'authentication / connection error';
    else if (isRateLimitOrQuota) reason = 'rate limit / quota error';
    else if (isSpamOrBlock) reason = 'spam / reputation block';
    else if (isTransientResponseCode) reason = `transient response code ${result.responseCode}`;

    addLog(`ℹ️ Kept <${member.email}> in database (${reason}).`, 'info');
  }
}

async function tick(audience) {
  if (!STATE.broadcasting || STATE.broadcastPaused) return;

  const sessionLimit = STATE.sessionLimit || 0;
  if (sessionLimit > 0 && (STATE.sessionSendCount || 0) >= sessionLimit) {
    addLog(`Reached current run limit of ${sessionLimit} emails. Campaign paused.`, 'warn');
    pauseBroadcast();
    showToast(`Run limit of ${sessionLimit} emails reached. Campaign paused.`, 'info');
    return;
  }

  if (STATE.broadcastIndex >= audience.length) { finishBroadcast(audience.length); return; }

  // Increment session send count since we are processing a member
  STATE.sessionSendCount = (STATE.sessionSendCount || 0) + 1;

  const m = audience[STATE.broadcastIndex];

  // Syntax check
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(m.email || '')) {
    addLog(`✗ Invalid Email Syntax → ${m.email}`, 'err');
    deleteInvalidMember(m.id, m.email);

    STATE.broadcastIndex++;
    if (STATE.activeCampaign) {
      STATE.activeCampaign.progress_index = STATE.broadcastIndex;
      STATE.activeCampaign.failed_count = (STATE.activeCampaign.failed_count || 0) + 1;
      saveCampaign(STATE.activeCampaign);
    }
    const pct = Math.round((STATE.broadcastIndex / audience.length) * 100);
    document.getElementById('bc-progress-fill').style.width = pct + '%';
    document.getElementById('bc-pct').textContent = pct + '%';
    document.getElementById('bc-progress-label').textContent = `${STATE.broadcastIndex} / ${audience.length}`;
    broadcastTimer = setTimeout(() => tick(audience), 50);
    return;
  }

  const delay = parseInt(document.getElementById('smtp-delay')?.value || '300');
  let composerMeta = {};
  try { composerMeta = JSON.parse(localStorage.getItem('mf_composer_meta') || '{}') || {}; } catch { composerMeta = {}; }
  const subject = mergeTags(composerMeta.subject || 'Broadcast Subject', m);

  const htmlContent = buildEmailHTML(m);

  // Check backend SMTP sending
  const smtpHost = document.getElementById('smtp-host')?.value || '';
  const smtpPort = parseInt(document.getElementById('smtp-port')?.value || '587');
  const smtpUser = document.getElementById('smtp-user')?.value || '';
  const smtpPass = document.getElementById('smtp-pass')?.value || '';
  const fromName = document.getElementById('smtp-from-name')?.value || '';
  const fromEmail = document.getElementById('smtp-from-email')?.value || '';

  if (smtpPass || window._gmailOAuthConnected || window._outlookOAuthConnected || window._zohoOAuthConnected) {
    const prefs = getBroadcastPrefs();
    const maxAttempts = prefs.autoRetry === true ? 2 : 1;
    const { key: idempotencyKey, storageKey: sendKeyStorageKey } = getBroadcastSendKey(m);
    let attempt = 0;
    while (attempt < maxAttempts) {
      attempt++;
      try {
        const headers = await getAuthHeaders({ 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey });
        const response = await fetch(`${window.API_BASE_URL}/send`, {
          method: 'POST',
          headers: headers,
          body: JSON.stringify({
            host: smtpHost,
            port: smtpPort,
            user: smtpUser,
            pass: smtpPass,
            fromName: fromName,
            fromEmail: fromEmail,
            to: m.email,
            memberId: m.id,
            subject: subject,
            html: htmlContent,
            campaignId: STATE.activeCampaign?.id,
            table: getSupabaseTableName()
          })
        });

        const result = await response.json();
        if (response.ok && result.success) {
          clearBroadcastSendKey(sendKeyStorageKey);
          const via = result.transport === 'gmail-api' ? 'Gmail API' : (result.transport === 'outlook-api' ? 'Outlook API' : 'Real SMTP');
          addLog(`✓ Sent → ${m.name} <${m.email}> | "${subject}" (${via})${attempt > 1 ? ' [retry]' : ''}`, 'ok');
          const deliveredEl = document.getElementById('bc-delivered');
          if (deliveredEl) deliveredEl.textContent = parseInt(deliveredEl.textContent || '0') + 1;
          sentMemberIds.push(m.id);
          break;
        }
        if (response.status === 400) {
          clearBroadcastSendKey(sendKeyStorageKey);
          handleSMTPFailure(result, m);
          break;
        }
        if (result.code === 'PLAN_LIMIT') {
          clearBroadcastSendKey(sendKeyStorageKey);
          pauseForUnconfirmedSend(m, result.error || 'Your current sending limit was reached.');
          return;
        }
        const errorText = String(result.error || '');
        const storeUnavailable = result.code === 'IDEMPOTENCY_STORE_UNAVAILABLE' || /safe request deduplication.{0,50}unavailable|deduplication is temporarily unavailable/i.test(errorText);
        const replayedResult = response.headers?.get?.('Idempotency-Replayed') === 'true';
        if (replayedResult && !result.success && !['IDEMPOTENCY_RESULT_EXPIRED', 'IDEMPOTENCY_KEY_REUSED'].includes(result.code)) {
          clearBroadcastSendKey(sendKeyStorageKey);
          handleSMTPFailure(result, m);
          break;
        }
        const resultUnconfirmed = result.code === 'IDEMPOTENCY_IN_PROGRESS' || result.code === 'IDEMPOTENCY_RESULT_EXPIRED' ||
          result.code === 'IDEMPOTENCY_KEY_REUSED' || storeUnavailable || [408, 425, 429, 503].includes(response.status);
        if (resultUnconfirmed) {
          const mayHaveSent = /may have been sent|could not save its result|result could not be saved/i.test(errorText);
          const message = mayHaveSent
            ? 'Check the sending log before resuming. This member is still selected.'
            : storeUnavailable
              ? 'Email sending is temporarily unavailable. This member is still selected; resume later to retry.'
              : result.code === 'IDEMPOTENCY_IN_PROGRESS'
                ? 'This email is still being processed. Wait a moment, then resume.'
                : 'The email result could not be confirmed. Check the sending log before resuming.';
          pauseForUnconfirmedSend(m, message);
          return;
        }
        if ([401, 403, 404].includes(response.status)) {
          clearBroadcastSendKey(sendKeyStorageKey);
          pauseForUnconfirmedSend(m, result.error || 'Please sign in and check your email settings before resuming.');
          return;
        }
        clearBroadcastSendKey(sendKeyStorageKey);
        if (attempt < maxAttempts) {
          addLog(`↻ Retrying → ${m.email} after transient error…`, 'warn');
          await new Promise(r => setTimeout(r, 1500));
          continue;
        }
        handleSMTPFailure(result, m);
      } catch (err) {
        if (attempt < maxAttempts) {
          addLog(`↻ Retrying → ${m.email} after network error…`, 'warn');
          await new Promise(r => setTimeout(r, 1500));
          continue;
        }
        pauseForUnconfirmedSend(m, 'The connection dropped before delivery could be confirmed. Check the sending log before resuming.');
        return;
      }
    }
  } else {
    addLog('Set up SMTP in Settings before sending.', 'err');
    pauseBroadcast();
    return;
  }

  STATE.broadcastIndex++;
  if (STATE.activeCampaign) {
    STATE.activeCampaign.progress_index = STATE.broadcastIndex;
    STATE.activeCampaign.sent_count = parseInt(document.getElementById('bc-delivered')?.textContent || '0');
    STATE.activeCampaign.failed_count = parseInt(document.getElementById('bc-failed')?.textContent || '0');
    saveCampaign(STATE.activeCampaign);
  }
  const pct = Math.round((STATE.broadcastIndex / audience.length) * 100);
  const fillEl = document.getElementById('bc-progress-fill');
  if (fillEl) fillEl.style.width = pct + '%';
  const pctText = document.getElementById('bc-pct');
  if (pctText) pctText.textContent = pct + '%';
  const labelEl = document.getElementById('bc-progress-label');
  if (labelEl) labelEl.textContent = `${STATE.broadcastIndex} / ${audience.length}`;
  const animText = document.getElementById('send-anim-text');
  if (animText) animText.textContent = `Sending to ${m.name}…`;

  const batchSize = parseInt(document.getElementById('smtp-batch-size')?.value || '50');
  const batchPauseSec = parseInt(document.getElementById('smtp-batch-pause')?.value || '10');
  if (STATE.broadcastIndex % batchSize === 0 && STATE.broadcastIndex < audience.length) {
    const batchNum = Math.floor(STATE.broadcastIndex / batchSize);
    const totalBatches = Math.ceil(audience.length / batchSize);
    addLog(`📦 Batch ${batchNum}/${totalBatches} complete. Pausing ${batchPauseSec}s to avoid rate limits...`, 'warn');
    if (animText) animText.textContent = `Batch ${batchNum} done — cooling down ${batchPauseSec}s…`;
    broadcastTimer = setTimeout(() => tick(audience), batchPauseSec * 1000);
  } else {
    broadcastTimer = setTimeout(() => tick(audience), delay);
  }
}

function startBroadcast() {
  const audience = getAudience();
  if (!audience.length) { showToast('No members in selected audience', 'warn'); return; }
  const hostInput = document.getElementById('smtp-host');
  const passVal = document.getElementById('smtp-pass')?.value || '';
  if (hostInput && !hostInput.readOnly && hostInput.value.trim() && document.getElementById('smtp-user')?.value.trim() && passVal && passVal !== '••••••••') {
    saveSmtpToServer();
  }
  
  if (!STATE.broadcasting) {
    if (STATE.broadcastIndex >= audience.length) {
      STATE.broadcastIndex = 0;
      const devEl = document.getElementById('bc-delivered');
      if (devEl) devEl.textContent = '0';
      const failEl = document.getElementById('bc-failed');
      if (failEl) failEl.textContent = '0';
    }
    
    sentMemberIds = []; // reset tracking for new run
    const batchSize = parseInt(document.getElementById('smtp-batch-size')?.value || '50');
    addLog(`Starting broadcast to ${audience.length} members (batches of ${batchSize})...`, 'sys');
    addLog(
      window._zohoOAuthConnected && !window._gmailOAuthConnected && !window._outlookOAuthConnected
        ? 'Method: Connected Zoho account'
        : window._outlookOAuthConnected && !window._gmailOAuthConnected
        ? 'Method: Connected Outlook account'
        : window._gmailOAuthConnected
          ? 'Method: Connected Gmail account'
          : `SMTP: ${document.getElementById('smtp-host')?.value}:${document.getElementById('smtp-port')?.value}`,
      'info'
    );
    addLog(`From: ${document.getElementById('smtp-from-name')?.value} <${document.getElementById('smtp-from-email')?.value}>`, 'info');
  }

  STATE.broadcasting = true;
  STATE.broadcastPaused = false;
  
  if (STATE.activeCampaign) {
    STATE.activeCampaign.status = 'sending';
    STATE.activeCampaign.total_members = audience.length;
    STATE.activeCampaign.progress_index = STATE.broadcastIndex;
    saveCampaign(STATE.activeCampaign);
  }

  const statsRow = document.getElementById('bc-stats-row');
  if (statsRow) statsRow.style.display = '';
  
  const progEl = document.getElementById('bc-progress-wrap');
  if (progEl) progEl.style.display = '';
  
  const startBtn = document.getElementById('btn-start-broadcast');
  if (startBtn) startBtn.style.display = 'none';
  
  const pauseBtn = document.getElementById('btn-pause-broadcast');
  if (pauseBtn) pauseBtn.style.display = 'inline-flex';
  
  const stopBtn = document.getElementById('btn-stop-broadcast');
  if (stopBtn) stopBtn.style.display = 'inline-flex';
  
  const animEl = document.getElementById('send-anim');
  if (animEl) animEl.style.display = 'flex';
  
  tick(audience);
}

function pauseBroadcast() {
  STATE.broadcastPaused = true;
  clearTimeout(broadcastTimer);
  
  if (STATE.activeCampaign) {
    STATE.activeCampaign.status = 'paused';
    STATE.activeCampaign.progress_index = STATE.broadcastIndex;
    saveCampaign(STATE.activeCampaign);
  }

  const pauseBtn = document.getElementById('btn-pause-broadcast');
  if (pauseBtn) pauseBtn.style.display = 'none';
  const animEl = document.getElementById('send-anim');
  if (animEl) animEl.style.display = 'none';
  const startBtn = document.getElementById('btn-start-broadcast');
  if (startBtn) {
    startBtn.innerHTML = '<i class="fa-solid fa-play"></i> Resume Campaign';
    startBtn.style.display = 'inline-flex';
  }
  addLog('Broadcast paused.', 'warn');
}

function stopBroadcast() {
  STATE.broadcasting = false; 
  STATE.broadcastPaused = false;
  clearTimeout(broadcastTimer);
  
  if (STATE.activeCampaign) {
    STATE.activeCampaign.status = 'paused';
    STATE.activeCampaign.progress_index = STATE.broadcastIndex;
    saveCampaign(STATE.activeCampaign);
  }

  const startBtn = document.getElementById('btn-start-broadcast');
  if (startBtn) {
    startBtn.style.display = 'inline-flex';
    startBtn.innerHTML = '<i class="fa-solid fa-play"></i> Resume Campaign';
  }
  const pauseBtn = document.getElementById('btn-pause-broadcast');
  if (pauseBtn) pauseBtn.style.display = 'none';
  const stopBtn = document.getElementById('btn-stop-broadcast');
  if (stopBtn) stopBtn.style.display = 'none';
  const animEl = document.getElementById('send-anim');
  if (animEl) animEl.style.display = 'none';
  addLog('Broadcast stopped by user.', 'warn');
}

function finishBroadcast(total) {
  STATE.broadcasting = false;
  clearTimeout(broadcastTimer);
  
  if (STATE.activeCampaign) {
    STATE.activeCampaign.status = 'completed';
    STATE.activeCampaign.progress_index = STATE.broadcastIndex;
    saveCampaign(STATE.activeCampaign);
  }

  const startBtn = document.getElementById('btn-start-broadcast');
  if (startBtn) {
    startBtn.style.display = 'inline-flex';
    startBtn.innerHTML = '<i class="fa-solid fa-circle-play"></i> Start Broadcasting';
  }
  const pauseBtn = document.getElementById('btn-pause-broadcast');
  if (pauseBtn) pauseBtn.style.display = 'none';
  const stopBtn = document.getElementById('btn-stop-broadcast');
  if (stopBtn) stopBtn.style.display = 'none';
  const animEl = document.getElementById('send-anim');
  if (animEl) animEl.style.display = 'none';
  addLog(`✅ Broadcast complete! ${total} emails processed.`, 'ok');
  window._highFailureWarned = false;
  const prefsDone = getBroadcastPrefs();
  if (prefsDone.notifySound === true) {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(); osc.stop(ctx.currentTime + 0.36);
    } catch { /* audio blocked by browser */ }
  }

  // Show post-broadcast modal
  const delivered = sentMemberIds.length;
  const failed = total - delivered;
  const summaryEl = document.getElementById('post-bc-summary');
  if (summaryEl) summaryEl.textContent = `✔ ${delivered} delivered, ✖ ${failed} failed. What do you want to do next?`;
  const overlay = document.getElementById('post-broadcast-overlay');
  if (overlay) overlay.style.display = 'flex';
  if (delivered > 0 && typeof window.completeSetupStep === 'function') {
    window.completeSetupStep('send', { autoNavigate: false });
  }
}

function resetBroadcast() {
  stopBroadcast();
  STATE.broadcastIndex = 0;
  if (STATE.activeCampaign) {
    STATE.activeCampaign.progress_index = 0;
    STATE.activeCampaign.sent_count = 0;
    STATE.activeCampaign.failed_count = 0;
    STATE.activeCampaign.status = 'draft';
    saveCampaign(STATE.activeCampaign);
  }
  const startBtn = document.getElementById('btn-start-broadcast');
  if (startBtn) {
    startBtn.innerHTML = '<i class="fa-solid fa-circle-play"></i> Start Broadcasting';
  }
  const devEl = document.getElementById('bc-delivered');
  if (devEl) devEl.textContent = '0';
  const failEl = document.getElementById('bc-failed');
  if (failEl) failEl.textContent = '0';
  const pctEl = document.getElementById('bc-pct');
  if (pctEl) pctEl.textContent = '0%';
  const fillEl = document.getElementById('bc-progress-fill');
  if (fillEl) fillEl.style.width = '0%';
  const labelEl = document.getElementById('bc-progress-label');
  if (labelEl) labelEl.textContent = '0 / 0';
  addLog('Broadcast reset.', 'sys');
}

async function confirmBroadcastStart() {
  if (!document.getElementById('smtp-pass').value && !window._gmailOAuthConnected && !window._outlookOAuthConnected && !window._zohoOAuthConnected) {
    showToast('Connect Gmail, Outlook, Zoho or SMTP before sending.', 'warn');
    return;
  }
  let remainingQuota;
  let savedOk = true;
  try {
    const [usage, saveResult] = await Promise.all([
      workspaceRequest('/api/subscription'),
      STATE.activeCampaign ? saveCampaignRemote(STATE.activeCampaign) : Promise.resolve(true)
    ]);
    updateSubscription(usage);
    const activePlan = usage.plans.find(p => p.id === usage.current.plan);
    remainingQuota = (activePlan?.quota || 0) + (Number(usage.bonusCredits) || 0) - usage.used;
    savedOk = saveResult !== false;
  } catch (error) {
    showToast(error.message, 'err'); return;
  }
  if (remainingQuota <= 0) { showToast('Monthly sending limit reached. Check Plans.', 'warn'); return; }
  if (!savedOk) return;
  const audience = getAudience();
  if (!audience.length) { showToast('No members in selected audience', 'warn'); return; }
  
  const remaining = audience.length - STATE.broadcastIndex;
  if (remaining <= 0) {
    const restart = await window.mpConfirm({
      title: 'Campaign already completed',
      message: 'Every member in this audience has already been processed. Would you like to restart from the beginning?',
      confirmText: 'Restart campaign',
      cancelText: 'Cancel'
    });
    if (restart) {
      STATE.broadcastIndex = 0;
      const devEl = document.getElementById('bc-delivered');
      if (devEl) devEl.textContent = '0';
      const failEl = document.getElementById('bc-failed');
      if (failEl) failEl.textContent = '0';
    } else {
      return;
    }
  }

  const defaultLimit = Math.min(500, remainingQuota, audience.length - STATE.broadcastIndex);
  const prefs = getBroadcastPrefs();
  if (prefs.confirmBeforeSend === false) {
    STATE.sessionLimit = defaultLimit;
    STATE.sessionSendCount = 0;
    startBroadcast();
    return;
  }

  // Populate remaining count in the modal
  const targetCountEl = document.getElementById('modal-send-target-count');
  if (targetCountEl) {
    targetCountEl.textContent = audience.length - STATE.broadcastIndex;
  }

  // Set default send limit in modal
  const limitInput = document.getElementById('modal-max-sends-limit');
  if (limitInput) {
    limitInput.value = String(defaultLimit);
  }

  // Open modal
  const modal = document.getElementById('modal-send-limit');
  if (modal) {
    modal.classList.add('open');
  }
}

// ── INITIALIZE BROADCAST PANEL ─────────────────────────────
function initBroadcast() {
  loadSMTPConfigs();

  if (new URLSearchParams(location.search).has('segment')) {
    let segIds = [];
    try { segIds = JSON.parse(localStorage.getItem('mf_selected_ids') || '[]').map(String).filter(Boolean); } catch {}
    localStorage.removeItem('mf_selected_ids');
    STATE.broadcastAudience = 'selected';
    STATE.broadcastGroup = '';
    STATE.broadcastIndex = 0;
    if (STATE.activeCampaign) {
      STATE.activeCampaign.audience_filter = 'selected';
      STATE.activeCampaign.audience_group = '';
      STATE.activeCampaign.audience_selected_ids = [...new Set(segIds)];
      if (typeof saveCampaign === 'function') saveCampaign(STATE.activeCampaign);
    }
    saveSMTPConfigs();
  }
  updateBroadcastAudience();
  renderGroups();

  // Sync audience tab UI from active campaign state
  document.querySelectorAll('.aud-opt').forEach(opt => {
    const isActive = opt.dataset.aud === STATE.broadcastAudience;
    opt.classList.toggle('active', isActive);
  });
  const groupRow = document.getElementById('group-select-row');
  if (groupRow) {
    groupRow.style.display = STATE.broadcastAudience === 'group' ? 'block' : 'none';
  }

  // Set saved progress state UI if resumed
  const audience = getAudience();
  if (STATE.broadcastIndex > 0 && audience.length > 0) {
    const pct = Math.round((STATE.broadcastIndex / audience.length) * 100);
    const fillEl = document.getElementById('bc-progress-fill');
    if (fillEl) fillEl.style.width = pct + '%';
    const pctText = document.getElementById('bc-pct');
    if (pctText) pctText.textContent = pct + '%';
    const labelEl = document.getElementById('bc-progress-label');
    if (labelEl) labelEl.textContent = `${STATE.broadcastIndex} / ${audience.length}`;
    
    const startBtn = document.getElementById('btn-start-broadcast');
    if (startBtn) {
      startBtn.innerHTML = '<i class="fa-solid fa-play"></i> Resume Campaign';
    }
    
    const statsRow = document.getElementById('bc-stats-row');
    if (statsRow) statsRow.style.display = '';
    const progEl = document.getElementById('bc-progress-wrap');
    if (progEl) progEl.style.display = '';

    const deliveredEl = document.getElementById('bc-delivered');
    if (deliveredEl && STATE.activeCampaign) deliveredEl.textContent = STATE.activeCampaign.sent_count || '0';
    const failedEl = document.getElementById('bc-failed');
    if (failedEl && STATE.activeCampaign) failedEl.textContent = STATE.activeCampaign.failed_count || '0';
  } else {
    const fillEl = document.getElementById('bc-progress-fill');
    if (fillEl) fillEl.style.width = '0%';
    const pctText = document.getElementById('bc-pct');
    if (pctText) pctText.textContent = '0%';
    const labelEl = document.getElementById('bc-progress-label');
    if (labelEl) labelEl.textContent = `0 / ${audience.length}`;
    
    const startBtn = document.getElementById('btn-start-broadcast');
    if (startBtn) {
      startBtn.innerHTML = '<i class="fa-solid fa-circle-play"></i> Start Broadcasting';
    }
    const statsRow = document.getElementById('bc-stats-row');
    if (statsRow) statsRow.style.display = 'none';
    const progEl = document.getElementById('bc-progress-wrap');
    if (progEl) progEl.style.display = 'none';
  }

  if (window.broadcastInitialized) {
    return;
  }
  window.broadcastInitialized = true;

  // ── SMTP Visibility & Toggle Controls ────────────────────
  const toggleBtn = document.getElementById('btn-toggle-smtp-visibility');
  const fieldsWrapper = document.getElementById('smtp-fields-wrapper');
  const toggleText = document.getElementById('toggle-smtp-visibility-text');
  
  if (toggleBtn && fieldsWrapper) {
    toggleBtn.addEventListener('click', () => {
      const isHidden = fieldsWrapper.style.display === 'none';
      fieldsWrapper.style.display = isHidden ? 'block' : 'none';
      toggleBtn.querySelector('i').className = isHidden ? 'fa-solid fa-eye-slash' : 'fa-solid fa-sliders';
      if (toggleText) toggleText.textContent = isHidden ? 'Hide Manual SMTP' : 'Manual SMTP';
    });
  }

  document.getElementById('btn-save-smtp-broadcast')?.addEventListener('click', saveSmtpToServer);
  document.getElementById('btn-edit-smtp-broadcast')?.addEventListener('click', () => {
    setSmtpLocked(false);
    const wrapper = document.getElementById('smtp-fields-wrapper');
    if (wrapper) wrapper.style.display = '';
    const toggleText = document.getElementById('toggle-smtp-visibility-text');
    if (toggleText) toggleText.textContent = 'Hide Details';
    document.getElementById('smtp-host')?.focus();
  });

  const passToggleBtn = document.getElementById('toggle-broadcast-smtp-pass');
  const passInput = document.getElementById('smtp-pass');
  if (passToggleBtn && passInput) {
    passToggleBtn.addEventListener('click', () => {
      const isPw = passInput.type === 'password';
      passInput.type = isPw ? 'text' : 'password';
      passToggleBtn.querySelector('i').className = `fa-solid fa-eye${isPw ? '-slash' : ''}`;
    });
  }

  // Load existing logs if present
  try {
    const savedLogs = JSON.parse(localStorage.getItem('mf_broadcast_logs') || '[]');
    if (savedLogs.length) {
      const terminal = document.getElementById('logs-terminal');
      if (terminal) {
        terminal.innerHTML = '';
        savedLogs.forEach(l => {
          const line = document.createElement('div');
          line.className = `log-line ${esc(l.type)}`;
          const stamp = document.createElement('span');
          stamp.className = 'log-ts';
          stamp.textContent = `[${String(l.time || '')}] `;
          line.append(stamp, document.createTextNode(String(l.msg || '')));
          terminal.appendChild(line);
        });
        terminal.scrollTop = terminal.scrollHeight;
      }
    }
  } catch (e) { }

  // Bind change listeners to SMTP inputs
  document.querySelectorAll('#smtp-host, #smtp-port, #smtp-secure, #smtp-from-name, #smtp-from-email, #smtp-user, #smtp-pass, #smtp-delay, #smtp-batch-size, #smtp-batch-pause').forEach(el => {
    el.addEventListener('input', saveSMTPConfigs);
    el.addEventListener('change', saveSMTPConfigs);
  });

  // Audience options tabs
  document.querySelectorAll('.aud-opt').forEach(opt => {
    opt.addEventListener('click', () => {
      document.querySelectorAll('.aud-opt').forEach(o => o.classList.remove('active'));
      opt.classList.add('active');
      STATE.broadcastAudience = opt.dataset.aud;
      const groupRow = document.getElementById('group-select-row');
      if (groupRow) groupRow.style.display = opt.dataset.aud === 'group' ? 'block' : 'none';
      if (STATE.activeCampaign) {
        STATE.activeCampaign.audience_filter = opt.dataset.aud;
        if (typeof saveCampaign === 'function') saveCampaign(STATE.activeCampaign);
      }
      updateBroadcastAudience();
      saveSMTPConfigs();
    });
  });

  // Per-campaign recipient list picker events
  document.getElementById('bc-sel-search')?.addEventListener('input', debounce(renderCampaignMemberPicker, 160));
  document.getElementById('bc-sel-list')?.addEventListener('change', (e) => {
    const cb = e.target.closest('.bc-sel-cb');
    if (!cb) return;
    const set = new Set(getCampaignSelectedIds());
    if (cb.checked) set.add(String(cb.value));
    else set.delete(String(cb.value));
    setCampaignSelectedIds([...set]);
  });
  document.getElementById('bc-sel-all')?.addEventListener('click', () => {
    const visible = [...document.querySelectorAll('#bc-sel-list .bc-sel-cb')].map(cb => String(cb.value));
    setCampaignSelectedIds([...new Set([...getCampaignSelectedIds(), ...visible])]);
  });
  document.getElementById('bc-sel-clear')?.addEventListener('click', () => setCampaignSelectedIds([]));

  // Inline Email Preview toggle controls
  document.getElementById('bc-prev-desktop')?.addEventListener('click', () => {
    const fr = document.getElementById('bc-preview-iframe');
    if (fr) fr.style.maxWidth = '680px';
  });
  document.getElementById('bc-prev-mobile')?.addEventListener('click', () => {
    const fr = document.getElementById('bc-preview-iframe');
    if (fr) fr.style.maxWidth = '375px';
  });
  document.getElementById('bc-prev-refresh')?.addEventListener('click', renderBroadcastInlinePreview);

  // Group filter dropdown
  document.getElementById('bc-group-select')?.addEventListener('change', function () {
    STATE.broadcastGroup = this.value;
    if (STATE.activeCampaign) {
      STATE.activeCampaign.audience_group = this.value;
      if (typeof saveCampaign === 'function') saveCampaign(STATE.activeCampaign);
    }
    updateBroadcastAudience();
    saveSMTPConfigs();
  });

  // Modal actions for Send Limit
  const limitModal = document.getElementById('modal-send-limit');
  document.getElementById('modal-send-limit-close')?.addEventListener('click', () => {
    limitModal?.classList.remove('open');
  });
  document.getElementById('modal-send-limit-cancel')?.addEventListener('click', () => {
    limitModal?.classList.remove('open');
  });
  document.getElementById('modal-send-limit-start')?.addEventListener('click', () => {
    const limitInput = document.getElementById('modal-max-sends-limit');
    const limitVal = limitInput ? parseInt(limitInput.value) : 0;
    
    STATE.sessionLimit = isNaN(limitVal) ? 0 : limitVal;
    STATE.sessionSendCount = 0;
    
    limitModal?.classList.remove('open');
    startBroadcast();
  });

  // Button actions
  document.getElementById('btn-start-broadcast')?.addEventListener('click', () => reviewCampaign('send'));
  document.getElementById('btn-pause-broadcast')?.addEventListener('click', pauseBroadcast);
  document.getElementById('btn-stop-broadcast')?.addEventListener('click', stopBroadcast);
  document.getElementById('btn-reset-broadcast')?.addEventListener('click', resetBroadcast);

  document.getElementById('btn-clear-logs')?.addEventListener('click', () => {
    const terminal = document.getElementById('logs-terminal');
    if (terminal) terminal.innerHTML = '';
    localStorage.removeItem('mf_broadcast_logs');
  });

  document.getElementById('btn-export-logs')?.addEventListener('click', () => {
    const lines = [...document.querySelectorAll('.log-line')].map(l => l.textContent).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines], { type: 'text/plain' }));
    a.download = 'broadcast-logs.txt'; a.click();
  });

  // ── Post-broadcast modal buttons ─────────────────────────────
  const overlay = document.getElementById('post-broadcast-overlay');
  function closePostModal() {
    if (overlay) overlay.style.display = 'none';
    sentMemberIds = []; // clear for next run
    showToast('Done — ready for next broadcast.');
  }

  document.getElementById('post-bc-keep')?.addEventListener('click', () => {
    addLog(`💾 Kept all ${sentMemberIds.length} sent members in database.`, 'sys');
    closePostModal();
  });

  document.getElementById('post-bc-delete')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      const ids = [...new Set(sentMemberIds)];
      const { deleted } = await workspaceRequest('/api/members/bulk-delete', { ids, hard: false });
      await fetchMembersFromSupabase();
      updateBroadcastAudience();
      addLog(`Removed ${deleted} sent members from database.`, 'sys');
      closePostModal();
    } catch (error) {
      addLog(error.message, 'err');
    } finally {
      button.disabled = false;
    }
  });
}

document.addEventListener('DOMContentLoaded', initBroadcast);

window.updateBroadcastAudience = updateBroadcastAudience;
window.renderGroups = renderGroups;
window.initBroadcast = initBroadcast;

// ── Test Send, Zoho OAuth & Scheduled Broadcasts ─────────────────────────────
async function loadScheduledBroadcasts() {
  const card = document.getElementById('scheduled-list-card');
  const body = document.getElementById('scheduled-list-body');
  if (!card || !body) return;
  try {
    const headers = await getAuthHeaders();
    const res = await fetchAllPages(`${window.API_BASE_URL}/api/schedules`, { headers });
    if (!res.ok) throw new Error('Scheduled broadcasts could not load.');
    const data = await res.json().catch(() => ({}));
    if (!data.success) throw new Error(data.error || 'Scheduled broadcasts could not load.');
    const list = Array.isArray(data?.data) ? data.data : [];
    if (!list.length) { card.style.display = 'none'; return; }
    card.style.display = '';
    body.innerHTML = list.map(s => {
      const badge = s.status === 'completed' ? 'badge-green' : (s.status === 'failed' ? 'badge-red' : 'badge-blue');
      const canCancel = s.status === 'scheduled';
      return `<div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;padding:0.55rem 0.7rem;border:1px solid var(--border);border-radius:var(--r);background:var(--bg)">
        <div>
          <strong>${esc(s.subject)}</strong>
          <div style="font-size:0.74rem;color:var(--text2)">${new Date(s.sendAt).toLocaleString()} · ${s.recipientCount} recipient(s)${s.status === 'completed' ? ` · ${s.sentCount} sent` : ''}</div>
        </div>
        <div style="display:flex;gap:0.45rem;align-items:center">
          <span class="badge ${badge}">${esc(s.status)}</span>
          ${canCancel ? `<button type="button" class="btn btn-outline btn-sm" data-cancel-schedule="${esc(s.id)}">Cancel</button>` : ''}
        </div>
      </div>`;
    }).join('');
    body.querySelectorAll('[data-cancel-schedule]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const ok = await window.mpConfirm({
          title: 'Cancel scheduled broadcast?',
          message: 'This broadcast will not be sent at the scheduled time.',
          confirmText: 'Cancel broadcast',
          danger: true
        });
        if (!ok) return;
        const h = await getAuthHeaders();
        const res = await fetch(`${window.API_BASE_URL}/api/schedules/${encodeURIComponent(btn.dataset.cancelSchedule)}`, { method: 'DELETE', headers: h }).catch(()=>null);
        if(!res?.ok) return showToast('Could not cancel this schedule. Refresh the list.','err');
        showToast('Scheduled broadcast cancelled.');
        loadScheduledBroadcasts();
      });
    });
  } catch (error) {
    card.style.display = '';
    renderRetryState(body, {
      title: 'Scheduled broadcasts are unavailable',
      message: error.message || 'Check your connection and retry.',
      onRetry: loadScheduledBroadcasts
    });
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const urlParams = new URLSearchParams(location.search);
  const hashParams = new URLSearchParams(location.hash.replace(/^#/, ''));
  if (urlParams.has('zoho') || (hashParams.get('oauth') === 'handoff' && hashParams.get('provider') === 'zoho')) {
    void finishBroadcastOAuth('zoho', urlParams, hashParams);
  }

  document.getElementById('btn-connect-zoho-broadcast')?.addEventListener('click', async () => {
    const btn = document.getElementById('btn-connect-zoho-broadcast');
    btn.disabled = true; btn.textContent = 'Opening Zoho…';
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`${window.API_BASE_URL}/api/zoho/connect?returnOrigin=${encodeURIComponent(location.origin)}&returnPage=broadcast.html`, { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.url) { showToast(data.error || 'Could not start Zoho sign-in.', 'err'); btn.disabled = false; btn.textContent = 'Connect Zoho'; return; }
      location.href = data.url;
    } catch { showToast('Network error starting Zoho sign-in.', 'err'); btn.disabled = false; btn.textContent = 'Connect Zoho'; }
  });

  document.getElementById('btn-test-send-myself')?.addEventListener('click', async () => {
    const defaultTo = typeof getCurrentUserEmail === 'function' ? getCurrentUserEmail() : '';
    const to = await window.mpPrompt({
      title: 'Send a test copy',
      message: 'Enter the email address where you want to receive this test.',
      defaultValue: defaultTo,
      placeholder: 'you@example.com',
      confirmText: 'Send test'
    });
    if (!to || !to.trim()) return;
    if (!isValidEmail(to.trim())) { showToast('Enter a valid email address.', 'warn'); return; }
    const subject = '[TEST] ' + (STATE.activeCampaign?.subject || 'MailPilot Test Broadcast');
    const member = { name: (typeof getCurrentUserName === 'function' && getCurrentUserName()) || 'Friend', email: to.trim(), college: 'Your Org', phone: '', group: 'Test' };
    const html = typeof buildEmailHTML === 'function' ? buildEmailHTML(member) : '<p>Test broadcast email from MailPilot Studio</p>';
    const btn = document.getElementById('btn-test-send-myself');
    if (btn) btn.disabled = true;
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json', 'Idempotency-Key': createIdempotencyKey() });
      const res = await fetch(`${window.API_BASE_URL}/send`, {
        method: 'POST', headers,
        body: JSON.stringify({ to: to.trim(), subject, html, memberId: 'test', table: 'users' })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) { showToast(data.error || 'Test send failed.', 'err'); return; }
      addLog(`✓ Test email sent → ${to.trim()}`, 'ok');
      showToast(`Test email sent to ${to.trim()}!`);
    } catch { showToast('Network error sending test email.', 'err'); }
    finally { if (btn) btn.disabled = false; }
  });

  document.getElementById('btn-schedule-open')?.addEventListener('click', () => reviewCampaign('schedule'));
  document.getElementById('btn-refresh-schedules')?.addEventListener('click', loadScheduledBroadcasts);
  setTimeout(loadScheduledBroadcasts, 1000);
});
