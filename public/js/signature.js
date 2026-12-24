/* ══════════════════════════════════════════════════════════
   MAILPILOT — Shared Organization Email Signature Builder
   ══════════════════════════════════════════════════════════ */
(() => {
  function escHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(raw, allowDataImage = false) {
    const val = String(raw || '').trim();
    if (!val) return '';
    if (allowDataImage && /^data:image\/(?:png|jpeg|jpg|gif|webp|svg\+xml);base64,/i.test(val)) return val;
    if (/^(?:https?:\/\/|mailto:|tel:)/i.test(val)) return val;
    if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(val)) return `https://${val}`;
    return '';
  }

  function safeColor(raw, fallback = '#1f6feb') {
    const val = String(raw || '').trim();
    return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(val) ? val : fallback;
  }

  /**
   * Build email-client-safe, table-based inline HTML for an organization signature.
   * Works in Gmail, Outlook, Apple Mail, and MailPilot live previews.
   */
  function buildOrgSignatureHTML(cfg = {}, options = {}) {
    const closing = String(cfg.signature || '').trim();
    const name = String(cfg.sigName || '').trim();
    const role = String(cfg.sigRole || '').trim();
    const org = String(cfg.sigOrg || cfg.orgName || '').trim();
    const email = String(cfg.sigEmail || cfg.fromEmail || '').trim();
    const phone = String(cfg.sigPhone || '').trim();
    const website = safeUrl(cfg.sigWebsite || cfg.orgUrl || '');
    const websiteLabel = String(cfg.sigWebsite || cfg.orgUrl || '').trim().replace(/^https?:\/\//i, '').replace(/\/$/, '');
    const address = String(cfg.sigAddress || '').trim();
    const tagline = String(cfg.sigTagline || '').trim();
    const logo = safeUrl(cfg.sigLogo || cfg.logo || '', true);
    const layout = ['accent', 'horizontal', 'minimal'].includes(cfg.sigLayout) ? cfg.sigLayout : 'accent';
    const accent = safeColor(cfg.sigColor || cfg.accentColor || options.accentFallback || '#1f6feb');
    const isDark = Boolean(options.isDark);
    const font = String(options.font || cfg.fontFamily || 'Arial, sans-serif');

    const textMain = isDark ? '#f0f3f6' : '#181b19';
    const textSub = isDark ? '#b4bcc6' : '#4f5450';
    const textMuted = isDark ? '#8b949e' : '#6e736f';
    const borderCol = isDark ? '#30363d' : '#e1e4e0';

    const hasDetails = Boolean(name || role || org || email || phone || website || address || tagline || logo);
    if (!cfg.sigEnabled && !hasDetails) {
      return closing
        ? `<p style="margin:0 0 6px;font-family:${escHtml(font)};font-size:14px;color:${textSub};line-height:1.5">${escHtml(closing)}</p>`
        : '';
    }
    if (cfg.sigEnabled === false) {
      return closing
        ? `<p style="margin:0 0 6px;font-family:${escHtml(font)};font-size:14px;color:${textSub};line-height:1.5">${escHtml(closing)}</p>`
        : '';
    }

    const socialDefs = [
      ['LinkedIn', cfg.sigLinkedin],
      ['X', cfg.sigTwitter],
      ['Instagram', cfg.sigInstagram],
      ['GitHub', cfg.sigGithub],
      ['YouTube', cfg.sigYoutube]
    ];
    const socialLinks = socialDefs
      .map(([label, raw]) => {
        const url = safeUrl(raw);
        return url
          ? `<a href="${escHtml(url)}" target="_blank" style="color:${accent};text-decoration:none;font-weight:600;font-size:12px">${label}</a>`
          : '';
      })
      .filter(Boolean)
      .join(`<span style="color:${textMuted};padding:0 6px">&middot;</span>`);

    const contactParts = [];
    if (phone) contactParts.push(`<a href="tel:${escHtml(phone.replace(/[^\d+]/g, ''))}" style="color:${textSub};text-decoration:none">${escHtml(phone)}</a>`);
    if (email) contactParts.push(`<a href="mailto:${escHtml(email)}" style="color:${textSub};text-decoration:none">${escHtml(email)}</a>`);
    if (website) contactParts.push(`<a href="${escHtml(website)}" target="_blank" style="color:${accent};text-decoration:none;font-weight:600">${escHtml(websiteLabel || website)}</a>`);

    const titleLine = [
      role ? escHtml(role) : '',
      org ? (website ? `<a href="${escHtml(website)}" target="_blank" style="color:${textSub};text-decoration:none;font-weight:600">${escHtml(org)}</a>` : `<strong style="color:${textMain};font-weight:600">${escHtml(org)}</strong>`) : ''
    ].filter(Boolean).join(`<span style="color:${textMuted}"> &nbsp;|&nbsp; </span>`);

    const logoHtml = logo
      ? `<img src="${escHtml(logo)}" alt="${escHtml(org || name || 'Logo')}" width="56" style="display:block;width:56px;height:56px;object-fit:contain;border-radius:10px;border:1px solid ${borderCol};background:#ffffff;padding:3px">`
      : '';

    const detailsBlock = [
      name ? `<div style="font-size:15px;font-weight:700;color:${textMain};line-height:1.3">${escHtml(name)}</div>` : '',
      titleLine ? `<div style="font-size:13px;color:${textSub};line-height:1.45;margin-top:2px">${titleLine}</div>` : '',
      contactParts.length ? `<div style="font-size:12px;color:${textSub};line-height:1.6;margin-top:6px">${contactParts.join(`<span style="color:${textMuted};padding:0 6px">&bull;</span>`)}</div>` : '',
      address ? `<div style="font-size:12px;color:${textMuted};line-height:1.45;margin-top:3px">${escHtml(address)}</div>` : '',
      socialLinks ? `<div style="margin-top:7px;line-height:1.4">${socialLinks}</div>` : '',
      tagline ? `<div style="font-size:11px;font-style:italic;color:${textMuted};margin-top:7px;line-height:1.45">${escHtml(tagline)}</div>` : ''
    ].filter(Boolean).join('');

    const closingHtml = closing
      ? `<p style="margin:0 0 12px;font-family:${escHtml(font)};font-size:14px;color:${textSub};line-height:1.5">${escHtml(closing)}</p>`
      : '';

    if (layout === 'minimal') {
      return [
        `<!-- Organization Signature -->`,
        closingHtml,
        `<table cellpadding="0" cellspacing="0" border="0" style="font-family:${escHtml(font)};border-top:1px solid ${borderCol};padding-top:12px;width:100%;max-width:520px">`,
        `<tr><td style="padding-top:12px">`,
        logoHtml ? `<div style="margin-bottom:8px">${logoHtml}</div>` : '',
        detailsBlock,
        `</td></tr></table>`
      ].join('\n');
    }

    if (layout === 'horizontal') {
      return [
        `<!-- Organization Signature -->`,
        closingHtml,
        `<table cellpadding="0" cellspacing="0" border="0" style="font-family:${escHtml(font)};max-width:540px">`,
        `<tr>`,
        logoHtml ? `<td valign="top" style="padding:2px 16px 2px 0;border-right:2px solid ${accent}">${logoHtml}</td><td valign="top" style="padding:0 0 0 16px">` : `<td valign="top" style="padding:0">`,
        detailsBlock,
        `</td></tr></table>`
      ].join('\n');
    }

    // Default: 'accent' bar layout
    return [
      `<!-- Organization Signature -->`,
      closingHtml,
      `<table cellpadding="0" cellspacing="0" border="0" style="font-family:${escHtml(font)};max-width:540px">`,
      `<tr>`,
      `<td width="4" style="background:${accent};border-radius:4px;font-size:0;line-height:0">&nbsp;</td>`,
      logoHtml ? `<td valign="top" style="padding:2px 0 2px 14px">${logoHtml}</td>` : '',
      `<td valign="top" style="padding:0 0 0 14px">${detailsBlock}</td>`,
      `</tr></table>`
    ].join('\n');
  }

  function loadStoredOrgSettings() {
    try {
      const raw = localStorage.getItem('mf_settings');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  window.buildOrgSignatureHTML = buildOrgSignatureHTML;
  window.loadStoredOrgSettings = loadStoredOrgSettings;
})();
