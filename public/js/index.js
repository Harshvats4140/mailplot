/* ══════════════════════════════════════════════════════════
   MAILPILOT — Composer Page Logic
   ══════════════════════════════════════════════════════════ */

// ── COMPOSER DATA & PREVIEW STATE ──────────────────────────
let updateTimer;

function saveComposerState() {
  clearTimeout(updateTimer);
  updateTimer = null;
  const getVal = (id, fallback) => {
    const el = document.getElementById(id);
    return el ? el.value : fallback;
  };
  const getChecked = (id, fallback) => {
    const el = document.getElementById(id);
    return el ? el.checked : fallback;
  };

  let currentMeta = {};
  try { currentMeta = JSON.parse(localStorage.getItem('mf_composer_meta') || '{}') || {}; } catch { currentMeta = {}; }

  const meta = {
    ...currentMeta,
    subject: getVal('input-subject', currentMeta.subject || ''),
    preheader: getVal('input-preheader', ''),
    title: getVal('input-title', currentMeta.title || ''),
    greeting: getVal('input-greeting', currentMeta.greeting || ''),
    body: getVal('input-body', currentMeta.body || ''),
    btnText: getVal('input-btn-text', currentMeta.btnText || ''),
    btnUrl: getVal('input-btn-url', currentMeta.btnUrl || ''),
    signature: getVal('input-signature', currentMeta.signature || ''),
    footer: getVal('input-footer-text', currentMeta.footer || ''),
    orgName: getVal('input-org-name', currentMeta.orgName || ''),
    orgUrl: getVal('input-org-url', currentMeta.orgUrl || ''),
    banner: getVal('select-banner', currentMeta.banner || 'none'),
    bannerUrl: getVal('input-banner-url', currentMeta.bannerUrl || ''),
    showEventDetails: getChecked('toggle-event-details', currentMeta.showEventDetails || false),
    includeOrgSignature: getChecked('toggle-org-signature', currentMeta.includeOrgSignature !== false),
    eventDate: getVal('input-event-date', currentMeta.eventDate || ''),
    eventTime: getVal('input-event-time', currentMeta.eventTime || ''),
    eventLoc: getVal('input-event-location', currentMeta.eventLoc || ''),
    eventAgenda: getVal('input-event-agenda', currentMeta.eventAgenda || ''),

    // SMTP fields
    smtpHost: getVal('smtp-host', currentMeta.smtpHost || ''),
    smtpPort: getVal('smtp-port', currentMeta.smtpPort || ''),
    smtpSecure: getVal('smtp-secure', currentMeta.smtpSecure || ''),
    smtpFromName: getVal('smtp-from-name', currentMeta.smtpFromName || ''),
    smtpFromEmail: getVal('smtp-from-email', currentMeta.smtpFromEmail || ''),
    smtpUser: getVal('smtp-user', currentMeta.smtpUser || ''),
    // Drafts can indicate an existing password, but never persist its value.
    smtpPass: currentMeta.smtpPass ? '••••••••' : '',
    smtpDelay: getVal('smtp-delay', currentMeta.smtpDelay || '300'),
    smtpBatchSize: getVal('smtp-batch-size', currentMeta.smtpBatchSize || '50'),
    smtpBatchPause: getVal('smtp-batch-pause', currentMeta.smtpBatchPause || '10'),

    // STATE values
    codeEdited: STATE.codeEdited,
    template: STATE.template,
    btnColor: STATE.btnColor,
    accentColor: STATE.accentColor,
    bgColor: STATE.bgColor,
    fontFamily: STATE.fontFamily,
    emailWidth: STATE.emailWidth,

    // Build from the latest fields even if the preview's debounce hasn't fired yet.
    customHtml: buildEmailHTML(null),
  };
  saveComposerMeta(meta);
  window.recordDraft?.();

  if (STATE.activeCampaign) {
    mapMetaToCampaign(meta, STATE.activeCampaign);
    saveCampaign(STATE.activeCampaign);
  }
}

function loadComposer() {
  try {
    const metaStr = localStorage.getItem('mf_composer_meta');
    if (metaStr) {
      const meta = JSON.parse(metaStr);
      // Older campaign records don't have separate columns for these controls.
      // Restore them from the generated markup kept with the draft.
      const savedHtml = meta.customHtml || '';
      const snippet = savedHtml.match(/<div data-pilot-preview[^>]*>([^<]*)<\/div>/i);
      const decoder = document.createElement('textarea');
      decoder.innerHTML = snippet?.[1] || '';
      document.getElementById('input-preheader').value = meta.preheader ?? decoder.value;

      // Assign values back to inputs
      if (meta.subject !== undefined && document.getElementById('input-subject')) document.getElementById('input-subject').value = meta.subject;
      if (meta.title !== undefined && document.getElementById('input-title')) document.getElementById('input-title').value = meta.title;
      if (meta.greeting !== undefined && document.getElementById('input-greeting')) document.getElementById('input-greeting').value = meta.greeting;
      if (meta.body !== undefined && document.getElementById('input-body')) document.getElementById('input-body').value = meta.body;
      if (meta.btnText !== undefined && document.getElementById('input-btn-text')) document.getElementById('input-btn-text').value = meta.btnText;
      if (meta.btnUrl !== undefined && document.getElementById('input-btn-url')) document.getElementById('input-btn-url').value = meta.btnUrl;
      if (meta.signature !== undefined && document.getElementById('input-signature')) document.getElementById('input-signature').value = meta.signature;
      if (meta.footer !== undefined && document.getElementById('input-footer-text')) document.getElementById('input-footer-text').value = meta.footer;
      if (meta.orgName !== undefined && document.getElementById('input-org-name')) document.getElementById('input-org-name').value = meta.orgName;
      if (meta.orgUrl !== undefined && document.getElementById('input-org-url')) document.getElementById('input-org-url').value = meta.orgUrl;

      if (meta.banner !== undefined && document.getElementById('select-banner')) {
        document.getElementById('select-banner').value = meta.banner;
        document.getElementById('custom-banner-field').style.display = meta.banner === 'custom' ? 'block' : 'none';
      }
      if (meta.bannerUrl !== undefined && document.getElementById('input-banner-url')) document.getElementById('input-banner-url').value = meta.bannerUrl;

      if (meta.showEventDetails !== undefined && document.getElementById('toggle-event-details')) {
        document.getElementById('toggle-event-details').checked = !!meta.showEventDetails;
        document.getElementById('event-details-fields').style.display = meta.showEventDetails ? 'block' : 'none';
      }
      if (document.getElementById('toggle-org-signature')) {
        document.getElementById('toggle-org-signature').checked = meta.includeOrgSignature ??
          (savedHtml.includes('<!-- Organization Signature -->') ||
            (!savedHtml && window.loadStoredOrgSettings?.().sigEnabled === true));
      }
      if (meta.eventDate !== undefined && document.getElementById('input-event-date')) document.getElementById('input-event-date').value = meta.eventDate;
      if (meta.eventTime !== undefined && document.getElementById('input-event-time')) document.getElementById('input-event-time').value = meta.eventTime;
      if (meta.eventLoc !== undefined && document.getElementById('input-event-location')) document.getElementById('input-event-location').value = meta.eventLoc;
      if (meta.eventAgenda !== undefined && document.getElementById('input-event-agenda')) document.getElementById('input-event-agenda').value = meta.eventAgenda;

      // Assign back to STATE
      STATE.codeEdited = !!meta.codeEdited;
      STATE.template = meta.template || 'event';
      STATE.btnColor = meta.btnColor || '#1f6feb';
      STATE.accentColor = meta.accentColor || '#1f6feb';
      STATE.bgColor = meta.bgColor || '#ffffff';
      STATE.fontFamily = meta.fontFamily || 'Arial, sans-serif';
      STATE.emailWidth = meta.emailWidth || 600;
      STATE.showEventDetails = !!meta.showEventDetails;

      if (document.getElementById('code-textarea')) {
        document.getElementById('code-textarea').value = meta.customHtml || '';
      }

      syncComposerControls();
      if (window.composerInitialized) updatePreview(false);
    }
  } catch (e) {
    console.error("Error loading saved composer: ", e);
  }
}

function syncComposerControls() {
  document.getElementById('cp-html-note').hidden = !STATE.codeEdited;
  document.getElementById('panel-composer').classList.toggle('cp-custom', STATE.codeEdited);
  document.getElementById('custom-btn-color').value = STATE.btnColor;
  document.getElementById('custom-accent-color').value = STATE.accentColor;
  for (const [selector, property, value] of [
    ['.tpl-card', 'template', STATE.codeEdited ? null : STATE.template],
    ['.c-dot:not(.accent-dot)', 'color', STATE.btnColor],
    ['.accent-dot', 'color', STATE.accentColor],
    ['#bg-color-opts .radio-opt', 'bg', STATE.bgColor],
    ['#font-opts .radio-opt', 'font', STATE.fontFamily],
    ['#width-opts .radio-opt', 'width', String(STATE.emailWidth)]
  ]) {
    for (const control of document.querySelectorAll(selector)) {
      const active = control.dataset[property] === value;
      control.classList.toggle('active', active);
      if (control.matches('button')) control.setAttribute('aria-pressed', String(active));
      else control.querySelector('input').checked = active;
    }
  }
  document.dispatchEvent(new Event('composerchange'));
}

// ── HTML TEMPLATE ENGINE ──────────────────────────────────
function buildEmailHTML(member) {
  if (STATE.codeEdited) return mergeTags(document.getElementById('code-textarea').value, member, true, true);
  const v = (id) => (document.getElementById(id) || {}).value || '';
  const bannerSel = v('select-banner');
  const banner = bannerSel === 'custom' ? v('input-banner-url') : bannerSel;
  const hasBanner = banner && banner !== 'none';

  const subject = mergeTags(v('input-subject'), member);
  const preheader = mergeTags(v('input-preheader'), member);
  const greeting = mergeTags(v('input-greeting'), member);
  const body = esc(mergeTags(v('input-body'), member)).replace(/\n/g, '<br>');
  const title = mergeTags(v('input-title'), member);
  const btnText = mergeTags(v('input-btn-text'), member);
  const btnUrl = safeEmailHref(mergeTags(v('input-btn-url'), member));
  const sig = mergeTags(v('input-signature'), member);
  const footer = mergeTags(v('input-footer-text'), member);
  const orgName = mergeTags(v('input-org-name'), member) || 'MailPilot Studio';
  const orgUrl = safeEmailHref(mergeTags(v('input-org-url'), member)) || 'https://www.mailpilot.cv';

  const showEvent = STATE.showEventDetails;
  const eDate = v('input-event-date');
  const eTime = v('input-event-time');
  const eLoc = v('input-event-location');
  const eAgenda = v('input-event-agenda');

  const bg = STATE.bgColor;
  const btn = STATE.btnColor;
  const accent = STATE.accentColor;
  const font = STATE.fontFamily;
  const width = STATE.emailWidth;
  const isDark = bg === '#0d1117';
  const textMain = isDark ? '#e6edf3' : '#1a1a2e';
  const textSub = isDark ? '#8b949e' : '#555';
  const cardBg = isDark ? '#161b22' : '#f8f9fc';
  const borderC = isDark ? '#30363d' : '#e8ecf0';
  const agendaItems = eAgenda.split('\n').filter(x => x.trim()).map(a =>
    `<tr><td style="padding:5px 0;color:${textSub};font-size:14px;border-bottom:1px solid ${borderC}">• ${esc(a.trim())}</td></tr>`
  ).join('');

  const styleClose = '</' + 'style>';
  const msoStyle = `<!--[if mso]><style>body,table,td,p,a{font-family:${esc(font)}!important}${styleClose}<![endif]-->`;

  const sigToggleEl = document.getElementById('toggle-org-signature');
  const includeOrgSig = sigToggleEl ? sigToggleEl.checked : true;
  const sigBlock = buildComposerSignatureBlock({
    closing: sig,
    orgName,
    orgUrl,
    includeCard: includeOrgSig,
    isDark,
    accent,
    font,
    textSub
  });

  return [
    '<!DOCTYPE html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="UTF-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${esc(subject)}</title>`,
    msoStyle,
    '</' + 'head>',
    `<body data-mp-composer="1" style="margin:0;padding:0;background:#e8ecf0;font-family:${esc(font)};overflow-wrap:anywhere">`,
    `<div data-pilot-preview style="display:none;font-size:1px;color:#e8ecf0;max-height:0;overflow:hidden">${esc(preheader)}</div>`,
    `<table width="100%" cellpadding="0" cellspacing="0" style="background:#e8ecf0;padding:20px 0">`,
    '<tr><td align="center">',
    `<table width="${width}" cellpadding="0" cellspacing="0" style="max-width:${width}px;width:100%;background:${bg};border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.10)">`,
    `<tr><td style="background:linear-gradient(90deg,${accent},${btn});height:4px;line-height:4px;font-size:4px">&nbsp;</td></tr>`,
    hasBanner ? `<tr><td style="padding:0;line-height:0"><img src="${esc(banner)}" width="${width}" alt="Banner" style="display:block;width:100%;max-height:240px;object-fit:cover"></td></tr>` : '',
    `<tr><td style="padding:36px 40px 28px;background:${bg}">`,
    `<h1 style="margin:0 0 20px;font-size:26px;font-weight:700;color:${textMain};line-height:1.2">${esc(title)}</h1>`,
    `<p style="margin:0 0 14px;font-size:16px;color:${textMain};font-weight:600">${esc(greeting)}</p>`,
    `<p style="margin:0 0 24px;font-size:15px;color:${textSub};line-height:1.7">${body}</p>`,
    showEvent && (eDate || eLoc || eTime || agendaItems) ? [
      `<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:24px;background:${cardBg};border-radius:8px;border:1px solid ${borderC}">`,
      `<tr><td style="padding:18px 20px">`,
      `<p style="margin:0 0 12px;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${accent}">Event Details</p>`,
      eDate ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:8px"><tr><td width="24" style="vertical-align:top;padding-top:2px"><span style="color:${accent};font-size:15px">&#128197;</span></td><td style="font-size:14px;color:${textMain};font-weight:600">${esc(eDate)}${eTime ? ` &nbsp;&middot;&nbsp; <span style="font-weight:400;color:${textSub}">${esc(eTime)}</span>` : ''}</td></tr></table>` : '',
      eLoc ? `<table width="100%" cellpadding="0" cellspacing="0" style="margin-bottom:8px"><tr><td width="24" style="vertical-align:top;padding-top:2px"><span style="color:${accent};font-size:15px">&#128205;</span></td><td style="font-size:14px;color:${textMain}">${esc(eLoc)}</td></tr></table>` : '',
      agendaItems ? `<p style="margin:12px 0 6px;font-size:11px;font-weight:700;letter-spacing:0.07em;text-transform:uppercase;color:${textSub}">Agenda</p><table width="100%" cellpadding="0" cellspacing="0">${agendaItems}</table>` : '',
      '</td></tr></table>',
    ].join('') : '',
    btnUrl && btnText.trim() ? [
      `<table cellpadding="0" cellspacing="0" style="margin-bottom:28px">`,
      `<tr><td style="border-radius:8px;background:${btn}">`,
      `<a href="${esc(btnUrl)}" target="_blank" style="display:inline-block;padding:14px 32px;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;border-radius:8px;letter-spacing:0.02em">${esc(btnText)}</a>`,
      `</td></tr></table>`,
    ].join('') : '',
    sigBlock,
    '</td></tr>',
    `<tr><td style="background:${cardBg};border-top:1px solid ${borderC};padding:20px 40px;text-align:center">`,
    `<p style="margin:0 0 6px;font-size:13px;font-weight:600;color:${textMain}"><a href="${esc(orgUrl)}" style="color:${accent};text-decoration:none">${esc(orgName)}</a></p>`,
    `<p style="margin:0;font-size:11px;color:${textSub};line-height:1.6">${esc(footer).replace(/\n/g, '<br>')}</p>`,
    `<p style="margin:8px 0 0;font-size:10px;color:${textSub}"><a href="{{unsubscribe_url}}" style="color:${textSub}">Unsubscribe</a> &nbsp;&middot;&nbsp; <a href="${esc(orgUrl)}" style="color:${textSub}">${esc(orgName)}</a></p>`,
    `<p data-mp-branding="1" style="margin:10px 0 0;font-size:10px;color:${textSub}">Sent with <a href="https://www.mailpilot.cv" target="_blank" style="color:${accent};font-weight:700;text-decoration:none">MailPilot Studio</a> &nbsp;&middot;&nbsp; Powered by <a href="https://ascentcircle.in" target="_blank" style="color:${textMain};font-weight:600;text-decoration:none">Ascent Circle</a></p>`,
    '</td></tr>',
    `<tr><td style="background:linear-gradient(90deg,${btn},${accent});height:3px;line-height:3px;font-size:3px">&nbsp;</td></tr>`,
    '</table>',
    '</td></tr>',
    '</table>',
    '</body>',
    '</html>',
  ].join('\n');
}

function scheduleUpdate() {
  clearTimeout(updateTimer);
  updateTimer = setTimeout(updatePreview, 120);
}

function readInlineSignatureOverrides() {
  const get = (id) => {
    const el = document.getElementById(id);
    return el ? el.value.trim() : '';
  };
  const overrides = {};
  const layout = get('csig-layout');
  const name = get('csig-name');
  const role = get('csig-role');
  const phone = get('csig-phone');
  const email = get('csig-email');
  const website = get('csig-website');
  const color = get('csig-color');
  if (layout) overrides.sigLayout = layout;
  if (name) overrides.sigName = name;
  if (role) overrides.sigRole = role;
  if (phone) overrides.sigPhone = phone;
  if (email) overrides.sigEmail = email;
  if (website) overrides.sigWebsite = website;
  if (color) overrides.sigColor = color;
  return overrides;
}

function loadInlineSignatureInputs() {
  const stored = typeof window.loadStoredOrgSettings === 'function' ? window.loadStoredOrgSettings() : {};
  const set = (id, val) => { const el = document.getElementById(id); if (el && val) el.value = val; };
  set('csig-layout', stored.sigLayout || 'accent');
  set('csig-name', stored.sigName || '');
  set('csig-role', stored.sigRole || '');
  set('csig-phone', stored.sigPhone || '');
  set('csig-email', stored.sigEmail || '');
  set('csig-website', stored.sigWebsite || stored.orgUrl || '');
  set('csig-color', stored.sigColor || stored.accentColor || '#1f6feb');
}

function saveInlineSignatureDefaults() {
  const btn = document.getElementById('btn-save-csig');
  try {
    const stored = typeof window.loadStoredOrgSettings === 'function' ? window.loadStoredOrgSettings() : {};
    const next = { ...stored, ...readInlineSignatureOverrides(), sigEnabled: true };
    localStorage.setItem('mf_settings', JSON.stringify(next));
    if (btn && typeof window.mpBtnTick === 'function') window.mpBtnTick(btn, 'Saved');
    if (typeof showToast === 'function') showToast('Default signature saved!');
  } catch {
    if (typeof showToast === 'function') showToast('Could not save signature right now. Please try again.', 'err');
  }
}

function buildComposerSignatureBlock({ closing = '', orgName = '', orgUrl = '', includeCard = true, isDark = false, accent = '#1f6feb', font = 'Arial, sans-serif', textSub = '#555' } = {}) {
  const orgSettings = typeof window.loadStoredOrgSettings === 'function' ? window.loadStoredOrgSettings() : {};
  const merged = {
    ...orgSettings,
    ...readInlineSignatureOverrides(),
    signature: closing,
    orgName: orgName || orgSettings.orgName,
    orgUrl: orgUrl || orgSettings.orgUrl,
    sigEnabled: true
  };
  const inner = includeCard && typeof window.buildOrgSignatureHTML === 'function'
    ? window.buildOrgSignatureHTML(merged, { isDark, accentFallback: accent, font })
    : (closing ? `<p style="margin:0 0 4px;font-size:14px;color:${textSub}">${esc(closing)}</p>` : '');
  return inner ? `<!-- MP_SIG_START -->\n${inner}\n<!-- MP_SIG_END -->` : '';
}

function syncSignatureInCustomHtml() {
  const codeArea = document.getElementById('code-textarea');
  if (!codeArea || !codeArea.value.trim()) return;
  const sigToggleEl = document.getElementById('toggle-org-signature');
  const includeCard = sigToggleEl ? sigToggleEl.checked : false;
  const closing = (document.getElementById('input-signature')?.value || '').trim();
  const orgName = (document.getElementById('input-org-name')?.value || '').trim();
  const orgUrl = (document.getElementById('input-org-url')?.value || '').trim();
  const isDark = STATE.bgColor === '#0d1117';
  const block = includeCard
    ? `<div style="margin:18px 0 8px">${buildComposerSignatureBlock({
        closing,
        orgName,
        orgUrl,
        includeCard: true,
        isDark,
        accent: STATE.accentColor,
        font: STATE.fontFamily,
        textSub: isDark ? '#8b949e' : '#555'
      })}</div>`
    : '';

  let html = codeArea.value;
  const markerRe = /<div style="margin:18px 0 8px"><!-- MP_SIG_START -->[\s\S]*?<!-- MP_SIG_END --><\/div>\s*|<!-- MP_SIG_START -->[\s\S]*?<!-- MP_SIG_END -->\s*/i;
  if (markerRe.test(html)) {
    html = html.replace(markerRe, block ? `${block}\n` : '');
  } else if (block) {
    // Insert right before unsubscribe link, closing table, or </body> — preserving the rest of the email intact.
    if (/<p[^>]*>[\s\S]{0,120}unsubscribe/i.test(html)) {
      html = html.replace(/(<p[^>]*>[\s\S]{0,120}unsubscribe)/i, `${block}\n$1`);
    } else if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, `${block}\n</body>`);
    } else {
      html = `${html}\n${block}`;
    }
  }
  codeArea.value = html;
}

function syncFooterNoteInCustomHtml() {
  const codeArea = document.getElementById('code-textarea');
  if (!codeArea || !codeArea.value.trim()) return;
  const note = (document.getElementById('input-footer-text')?.value || '').trim();
  const orgName = (document.getElementById('input-org-name')?.value || '').trim();
  const orgUrl = safeEmailHref(document.getElementById('input-org-url')?.value);
  const isDark = STATE.bgColor === '#0d1117';
  const textSub = isDark ? '#9aa5b1' : '#6b7280';

  const parts = [];
  if (orgName) {
    parts.push(orgUrl
      ? `<a href="${esc(orgUrl)}" target="_blank" style="color:${STATE.accentColor};font-weight:600;text-decoration:none">${esc(orgName)}</a>`
      : `<strong>${esc(orgName)}</strong>`);
  }
  if (note) parts.push(esc(note).replace(/\n/g, '<br>'));

  const block = parts.length
    ? `<!-- MP_FOOTER_START --><div data-mp-footer-note="1" style="margin:12px auto 0;max-width:600px;padding:10px 16px;text-align:center;font-family:${esc(STATE.fontFamily)};font-size:11px;line-height:1.5;color:${textSub}">${parts.join('<br>')}</div><!-- MP_FOOTER_END -->`
    : '';

  let html = codeArea.value;
  const re = /<!-- MP_FOOTER_START -->[\s\S]*?<!-- MP_FOOTER_END -->\s*/i;
  if (re.test(html)) {
    html = html.replace(re, block ? `${block}\n` : '');
  } else if (block) {
    if (/<div data-mp-branding=/i.test(html)) {
      html = html.replace(/(<!-- MailPilot Branding -->|<(?:div|p)[^>]*data-mp-branding=)/i, `${block}\n$1`);
    } else if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, `${block}\n</body>`);
    } else {
      html = `${html}\n${block}`;
    }
  }
  codeArea.value = html;
}

function visibleMember(m) {
  return !m.is_deleted && !m.custom?.user_hidden;
}

function updatePreview(persist = true) {
  syncComposerControls();
  const member = STATE.members.find(m => visibleMember(m) && m.id === STATE.previewMemberId) || STATE.members.find(visibleMember) || null;
  const html = buildEmailHTML(member);
  const codeArea = document.getElementById('code-textarea');
  if (!STATE.codeEdited && document.activeElement !== codeArea) codeArea.value = buildEmailHTML(null);

  const iframe = document.getElementById('email-preview-iframe');
  if (iframe) {
    iframe.srcdoc = html;
  }

  const subj = document.getElementById('input-subject');
  if (subj && document.getElementById('preview-subject')) {
    document.getElementById('preview-subject').textContent = mergeTags(subj.value, member);
  }
  const toPreview = document.getElementById('preview-to');
  if (toPreview) {
    toPreview.textContent = member ? `${member.name} <${member.email}>` : '(select a member)';
  }

  if (persist) saveComposerState();
}

function renderComposerMembers(filter = '') {
  const list = document.getElementById('composer-member-list');
  if (!list) return;

  const filtered = STATE.members.filter(m => {
    if (!visibleMember(m)) return false;
    const q = filter.toLowerCase();
    return !q || (m.name || '').toLowerCase().includes(q) || (m.email || '').toLowerCase().includes(q);
  });

  if (!filtered.length) {
    list.innerHTML = `<div class="empty-list"><i class="fa-solid fa-users-slash"></i>
      ${filter ? 'No matching members.' : 'No members yet. <a href="members.html">Add members</a>'}</div>`;
    return;
  }

  list.innerHTML = filtered.map(m => `
    <button type="button" class="member-item ${STATE.previewMemberId === m.id ? 'selected' : ''}" aria-pressed="${STATE.previewMemberId === m.id}" data-id="${esc(m.id)}">
      <span class="member-avatar" aria-hidden="true" style="background:${avatarColor(m.name)}">${esc(initials(m.name))}</span>
      <span class="member-info">
        <span class="member-name">${esc(m.name)}</span>
        <span class="member-email">${esc(m.email)}</span>
      </span>
      ${m.group ? `<span class="member-tag">${esc(m.group)}</span>` : ''}
    </button>`).join('');

  // Bind click event to each item dynamically
  list.querySelectorAll('.member-item').forEach(item => {
    item.addEventListener('click', () => {
      selectPreviewMember(item.dataset.id);
      if (matchMedia('(max-width:820px)').matches) showComposerPane('preview');
      if (codeView.classList.contains('visible')) setViewport('desktop');
    });
  });
}

function selectPreviewMember(id) {
  STATE.previewMemberId = STATE.members.find(m => String(m.id) === id)?.id;
  const searchInput = document.getElementById('composer-member-search');
  renderComposerMembers(searchInput ? searchInput.value : '');
  updatePreview(false);
}

function applyTemplateDefaults(t) {
  const defaults = {
    event: { title: 'You\'re Invited to Something Special', btn: 'Reserve Your Spot Now', greeting: 'Hi {{Name}},' },
    newsletter: { title: 'This Month at {{College}}', btn: 'Read More Online', greeting: 'Hello {{Name}},' },
    announcement: { title: 'Important Announcement for Our Community', btn: 'Learn More', greeting: 'Dear {{Name}},' },
    welcome: { title: 'Welcome to the Community, {{Name}}!', btn: 'Explore Now', greeting: 'Hi {{Name}}! 👋' },
    promotion: { title: 'Exclusive Offer Just for You, {{Name}}', btn: 'Claim Your Offer', greeting: 'Hey {{Name}},' },
    reminder: { title: 'Friendly Reminder: Don\'t Miss Out!', btn: 'Take Action Now', greeting: 'Hi {{Name}},' },
  };
  const d = defaults[t];
  if (!d) return;
  if (d.title && document.getElementById('input-title')) document.getElementById('input-title').value = d.title;
  if (d.btn && document.getElementById('input-btn-text')) document.getElementById('input-btn-text').value = d.btn;
  if (d.greeting && document.getElementById('input-greeting')) document.getElementById('input-greeting').value = d.greeting;
}

// ── VIEWPORT CONTROLS ─────────────────────────────────────
const previewArea = document.getElementById('preview-area');
const codeView = document.getElementById('code-view');
const previewShell = document.getElementById('preview-shell');

function setViewport(mode) {
  for (const btn of document.querySelectorAll('.vp-btn')) {
    const selected = btn.id === 'vp-' + mode;
    btn.classList.toggle('active', selected);
    btn.setAttribute('aria-pressed', String(selected));
  }
  
  if (mode === 'code') {
    previewArea?.classList.add('hidden');
    codeView?.classList.add('visible');
    if (!STATE.codeEdited) document.getElementById('code-textarea').value = buildEmailHTML(null);
  } else {
    previewArea?.classList.remove('hidden');
    codeView?.classList.remove('visible');
    previewShell?.classList.toggle('mobile', mode === 'mobile');
    if (STATE.codeEdited) {
      updatePreview();
    }
  }
}

async function copyHTML(html) {
  try {
    await navigator.clipboard.writeText(html);
    showToast('HTML copied!');
  } catch {
    setViewport('code');
    if (matchMedia('(max-width:820px)').matches) showComposerPane('preview');
    const source = document.getElementById('code-textarea');
    source.focus();
    source.select();
    showToast('Clipboard unavailable. Copy the selected HTML manually.', 'warn');
  }
}

function downloadFile(name, content) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: 'text/html' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ── EXPORT CSV ALL MEMBERS ─────────────────────────────────
function exportToCSV() {
  if (!STATE.members.length) {
    showToast('No members to export!', 'warn');
    return;
  }
  let csv = 'name,email,college,phone,group,customKey,customValue\n';
  STATE.members.forEach(m => {
    const customKey = m.custom ? Object.keys(m.custom)[0] : '';
    const customVal = m.custom && customKey ? m.custom[customKey] : '';
    csv += `"${m.name.replace(/"/g, '""')}","${m.email.replace(/"/g, '""')}","${(m.college || '').replace(/"/g, '""')}","${(m.phone || '').replace(/"/g, '""')}","${(m.group || '').replace(/"/g, '""')}","${customKey.replace(/"/g, '""')}","${customVal.replace(/"/g, '""')}"\n`;
  });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'mailpilot_members.csv';
  a.click();
}

// ── INITIALIZE COMPOSER ────────────────────────────────────
function showComposerPane(pane) {
  document.getElementById('panel-composer').dataset.current = pane;

  for (const button of document.querySelectorAll('[data-pane]')) {
    button.setAttribute('aria-pressed', String(button.dataset.pane === pane));
  }
}

function refreshComposerMembers() {
  if (!STATE.members.some(member => member.id === STATE.previewMemberId && visibleMember(member))) {
    STATE.previewMemberId = STATE.members.find(visibleMember)?.id;
  }
  renderComposerMembers(document.getElementById('composer-member-search').value);
  updatePreview(false);
}

function initComposer() {
  loadComposer();
  loadInlineSignatureInputs();
  
  refreshComposerMembers();

  if (window.composerInitialized) {
    return;
  }
  window.composerInitialized = true;
  // A sandboxed srcdoc loaded inside a hidden pane can remain blank in Chrome.
  // Mount a fresh frame only when the preview gets its layout back.
  const wrap = document.querySelector('.preview-frame-wrap');
  let hidden = !wrap.offsetWidth;
  new ResizeObserver(([entry]) => {
    const visible = entry.contentRect.width > 0;
    if (visible && hidden) {
      const frame = document.getElementById('email-preview-iframe');
      frame.replaceWith(frame.cloneNode(true));
    }
    hidden = !visible;
  }).observe(wrap);
  for (const button of document.querySelectorAll('[data-pane]')) {
    button.addEventListener('click', () => showComposerPane(button.dataset.pane));
  }

  // Sidebar design/content/style tabs
  document.querySelectorAll('.stab').forEach(stab => {
    stab.addEventListener('click', () => {
      document.querySelectorAll('.stab').forEach(s => s.classList.remove('active'));
      document.querySelectorAll('.stab-panel').forEach(p => p.classList.remove('active'));
      stab.classList.add('active');
      document.getElementById('stab-' + stab.dataset.stab)?.classList.add('active');
    });
  });

  // Viewport buttons
  document.getElementById('vp-desktop')?.addEventListener('click', () => setViewport('desktop'));
  document.getElementById('vp-mobile')?.addEventListener('click', () => setViewport('mobile'));
  document.getElementById('vp-code')?.addEventListener('click', () => setViewport('code'));

  // Live input change watchers — never discard custom/Block Builder/AI HTML when
  // editing subject, closing line, signature card, or footer metadata.
  const keepCustomIds = new Set([
    'input-subject',
    'input-signature',
    'toggle-org-signature',
    'input-footer-text',
    'input-org-name',
    'input-org-url'
  ]);
  document.querySelectorAll('.composer-sidebar input, .composer-sidebar textarea, .composer-sidebar select').forEach(el => {
    if (keepCustomIds.has(el.id) || el.closest('#composer-sig-editor')) return;
    el.addEventListener('input', () => {
      STATE.codeEdited = false;
      scheduleUpdate();
    });
    el.addEventListener('change', () => {
      STATE.codeEdited = false;
      scheduleUpdate();
    });
  });

  // Inline signature card & footer controls update custom HTML surgically without replacing the email
  const onSigChange = () => {
    if (STATE.codeEdited) syncSignatureInCustomHtml();
    scheduleUpdate();
  };
  const onFooterChange = () => {
    if (STATE.codeEdited) syncFooterNoteInCustomHtml();
    scheduleUpdate();
  };
  document.getElementById('input-subject')?.addEventListener('input', scheduleUpdate);
  document.getElementById('input-signature')?.addEventListener('input', onSigChange);
  document.getElementById('toggle-org-signature')?.addEventListener('change', onSigChange);
  document.getElementById('input-footer-text')?.addEventListener('input', onFooterChange);
  document.getElementById('input-org-name')?.addEventListener('input', onFooterChange);
  document.getElementById('input-org-url')?.addEventListener('input', onFooterChange);
  document.querySelectorAll('#composer-sig-editor input, #composer-sig-editor select').forEach(el => {
    el.addEventListener('input', onSigChange);
    el.addEventListener('change', onSigChange);
  });
  document.getElementById('btn-save-csig')?.addEventListener('click', saveInlineSignatureDefaults);

  // Manual code editor editing
  document.getElementById('code-textarea')?.addEventListener('input', () => {
    STATE.codeEdited = true;
    scheduleUpdate();
  });

  // Template cards
  document.querySelectorAll('.tpl-card').forEach(card => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.tpl-card').forEach(c => c.classList.remove('active'));
      card.classList.add('active');
      STATE.codeEdited = false;
      STATE.template = card.dataset.template;
      applyTemplateDefaults(card.dataset.template);
      scheduleUpdate();
    });
  });

  // Banner dropdown
  document.getElementById('select-banner')?.addEventListener('change', function () {
    const customField = document.getElementById('custom-banner-field');
    if (customField) customField.style.display = this.value === 'custom' ? 'block' : 'none';
    scheduleUpdate();
  });

  // Event details toggle
  document.getElementById('toggle-event-details')?.addEventListener('change', function () {
    STATE.showEventDetails = this.checked;
    const details = document.getElementById('event-details-fields');
    if (details) details.style.display = this.checked ? 'block' : 'none';
    scheduleUpdate();
  });

  // Color selection
  document.querySelectorAll('.c-dot:not(.accent-dot)').forEach(dot => {
    dot.addEventListener('click', () => {
      document.querySelectorAll('.c-dot:not(.accent-dot)').forEach(d => d.classList.remove('active'));
      dot.classList.add('active');
      STATE.btnColor = dot.dataset.color;
      const customColorInput = document.getElementById('custom-btn-color');
      if (customColorInput) customColorInput.value = dot.dataset.color;
      scheduleUpdate();
    });
  });
  document.getElementById('custom-btn-color')?.addEventListener('input', function () {
    STATE.btnColor = this.value;
    document.querySelectorAll('.c-dot:not(.accent-dot)').forEach(d => d.classList.remove('active'));
    scheduleUpdate();
  });

  // Accent selector
  document.querySelectorAll('.accent-dot').forEach(dot => {
    dot.addEventListener('click', () => {
      document.querySelectorAll('.accent-dot').forEach(d => d.classList.remove('active'));
      dot.classList.add('active');
      STATE.accentColor = dot.dataset.color;
      const customAccentInput = document.getElementById('custom-accent-color');
      if (customAccentInput) customAccentInput.value = dot.dataset.color;
      scheduleUpdate();
    });
  });
  document.getElementById('custom-accent-color')?.addEventListener('input', function () {
    STATE.accentColor = this.value;
    document.querySelectorAll('.accent-dot').forEach(d => d.classList.remove('active'));
    scheduleUpdate();
  });

  // Background selection options
  document.querySelectorAll('#bg-color-opts .radio-opt').forEach(opt => {
    opt.addEventListener('click', () => {
      document.querySelectorAll('#bg-color-opts .radio-opt').forEach(o => o.classList.remove('active'));
      opt.classList.add('active');
      STATE.bgColor = opt.dataset.bg;
      scheduleUpdate();
    });
  });

  // Font options selection
  document.querySelectorAll('#font-opts .radio-opt').forEach(opt => {
    opt.addEventListener('click', () => {
      document.querySelectorAll('#font-opts .radio-opt').forEach(o => o.classList.remove('active'));
      opt.classList.add('active');
      STATE.fontFamily = opt.dataset.font;
      scheduleUpdate();
    });
  });

  // Width selection options
  document.querySelectorAll('#width-opts .radio-opt').forEach(opt => {
    opt.addEventListener('click', () => {
      document.querySelectorAll('#width-opts .radio-opt').forEach(o => o.classList.remove('active'));
      opt.classList.add('active');
      STATE.emailWidth = parseInt(opt.dataset.width);
      scheduleUpdate();
    });
  });

  // Action button events
  document.getElementById('btn-copy-html')?.addEventListener('click', () => {
    copyHTML(buildEmailHTML(null));
  });
  document.getElementById('btn-download-html')?.addEventListener('click', () => {
    downloadFile('email-template.html', buildEmailHTML(null));
  });
  document.getElementById('btn-copy-code')?.addEventListener('click', () => {
    const textarea = document.getElementById('code-textarea');
    if (textarea) {
      copyHTML(textarea.value);
    }
  });
  document.getElementById('btn-dl-code')?.addEventListener('click', () => {
    const textarea = document.getElementById('code-textarea');
    if (textarea) {
      downloadFile('email-template.html', textarea.value);
    }
  });
  document.getElementById('btn-apply-code')?.addEventListener('click', () => {
    if (!document.getElementById('code-textarea').value.trim()) return showToast('Enter HTML first.', 'warn');
    setViewport(previewShell.classList.contains('mobile') ? 'mobile' : 'desktop');
    showToast('Preview updated.');
  });
  document.getElementById('btn-open-sig-editor')?.addEventListener('click', () => {
    showComposerPane('editor');
    const contentTab = document.querySelector('.stab[data-stab="content"]');
    contentTab?.click();
    const toggle = document.getElementById('toggle-org-signature');
    if (toggle && !toggle.checked) {
      toggle.checked = true;
      toggle.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const details = document.getElementById('composer-sig-editor');
    if (details) {
      details.open = true;
      details.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => document.getElementById('csig-name')?.focus(), 180);
    }
  });
  document.getElementById('btn-insert-sig-code')?.addEventListener('click', () => {
    const toggle = document.getElementById('toggle-org-signature');
    if (toggle) toggle.checked = true;
    STATE.codeEdited = true;
    syncSignatureInCustomHtml();
    updatePreview(true);
    showToast('Signature card inserted / updated in HTML!', 'ok');
  });

  // Topbar export CSV click handler
  document.getElementById('btn-export-csv')?.addEventListener('click', exportToCSV);

  // Search input in sidebar member switcher
  document.getElementById('composer-member-search')?.addEventListener('input', debounce(function () {
    renderComposerMembers(this.value);
  }, 160));

  for (const id of ['btn-open-broadcast-from-composer','btn-quick-send']) {
    const sendBtn = document.getElementById(id);
    if (!sendBtn || sendBtn.dataset.mpSendBound) continue;
    sendBtn.dataset.mpSendBound = '1';
    sendBtn.addEventListener('click', async event => {
      event.preventDefault();
      if (sendBtn.disabled) return;
      sendBtn.disabled = true;
      sendBtn.classList.add('mp-btn-loading');
      try {
        try {
          if (typeof saveComposerState === 'function') saveComposerState();
        } catch {}
        const synced = await flushCampaign().catch(() => false);
        if (typeof window.completeSetupStep === 'function') {
          window.completeSetupStep('email', { autoNavigate: false });
        }
        if (!synced && typeof showToast === 'function') {
          showToast('Saved locally — opening Broadcast.', 'warn');
        }
        location.href = 'broadcast.html';
      } finally {
        sendBtn.disabled = false;
        sendBtn.classList.remove('mp-btn-loading');
      }
    });
  }

  // Save current Composer design as a reusable personal template
  document.getElementById('btn-save-custom-template')?.addEventListener('click', async () => {
    saveComposerState();
    const subject = (document.getElementById('input-subject')?.value || '').trim();
    const defaultName = subject || 'My Custom Template';
    const name = await window.mpPrompt({
      title: 'Save as template',
      message: 'Give your reusable template a clear name.',
      defaultValue: defaultName,
      placeholder: 'e.g. Monthly Newsletter',
      confirmText: 'Save template'
    });
    if (!name || !name.trim()) return;
    const html = typeof buildEmailHTML === 'function' ? buildEmailHTML(null) : (document.getElementById('code-textarea')?.value || '');
    if (!html) { showToast('Write or generate an email first.', 'warn'); return; }
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json', 'Idempotency-Key': createIdempotencyKey() });
      const res = await fetch(`${window.API_BASE_URL}/api/templates`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: name.trim(), subject, html, category: 'Custom' })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) { showToast(data.error || 'Could not save template.', 'err'); return; }
      showToast(`Saved "${name.trim()}" to My Templates!`);
    } catch {
      showToast('Network error saving template.', 'err');
    }
  });

  // 1-Click Send Test Email to Myself from Composer
  document.getElementById('btn-composer-test-send')?.addEventListener('click', async () => {
    const defaultTo = typeof getCurrentUserEmail === 'function' ? getCurrentUserEmail() : '';
    const to = await window.mpPrompt({
      title: 'Send a test email',
      message: 'Preview how this email looks in your real inbox before sending to everyone.',
      defaultValue: defaultTo,
      placeholder: 'you@example.com',
      confirmText: 'Send test'
    });
    if (!to || !to.trim()) return;
    if (!isValidEmail(to.trim())) { showToast('Enter a valid email address.', 'warn'); return; }
    const sampleMember = { name: (typeof getCurrentUserName === 'function' && getCurrentUserName()) || 'Friend', email: to.trim(), college: 'Your Org', phone: '', group: 'Test' };
    const subject = '[TEST] ' + mergeTags(document.getElementById('input-subject').value.trim() || 'MailPilot Test Email', sampleMember);
    const html = typeof buildEmailHTML === 'function' ? buildEmailHTML(sampleMember) : (document.getElementById('code-textarea')?.value || '<p>Test email from MailPilot Studio</p>');
    const btn = document.getElementById('btn-composer-test-send');
    if (btn) btn.disabled = true;
    try {
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json', 'Idempotency-Key': createIdempotencyKey() });
      const res = await fetch(`${window.API_BASE_URL}/send`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ to: to.trim(), subject, html, memberId: 'test', table: 'users' })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) { showToast(data.error || 'Test email failed. Connect Gmail or SMTP in Settings.', 'err'); return; }
      showToast(`Test email sent to ${to.trim()}!`);
    } catch {
      showToast('Network error sending test email.', 'err');
    } finally {
      if (btn) btn.disabled = false;
    }
  });
}

document.addEventListener('DOMContentLoaded', initComposer);
