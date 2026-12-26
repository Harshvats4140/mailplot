/**
 * Free, zero-API built-in HTML Email Agent.
 * Generates responsive, table-based, inline-CSS email HTML locally
 * when no external LLM API key is configured.
 */

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeColor(raw, fallback = '#ffd641') {
  const val = String(raw || '').trim();
  return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(val) ? val : fallback;
}

function safeHref(raw, fallback = '#') {
  const val = String(raw || '').trim();
  if (!val) return fallback;
  if (/^(?:https?:\/\/|mailto:|tel:|\{\{unsubscribe_url\}\})/i.test(val)) return val;
  return fallback;
}

function isLightHex(hex) {
  const clean = safeColor(hex, '#1f6feb').slice(1);
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

function isDarkThemeRequested(prompt, tone = '') {
  return /\b(?:dark|black|night|midnight|obsidian|charcoal|amoled|noir|slate)\b/i.test(`${tone} ${prompt}`);
}

function isLightThemeRequested(prompt, tone = '') {
  return /\b(?:light|white|bright|clean white|day)\b/i.test(`${tone} ${prompt}`);
}

function detectTemplateType(prompt) {
  const p = prompt.toLowerCase();
  if (/(wedding|marriage|shaadi|nikah|engagement|reception|bride|groom|baraat|sangeet|haldi|mehendi)/.test(p)) return 'wedding';
  if (/(birthday|bday|b'day|anniversary|party|celebration|farewell|housewarming)/.test(p)) return 'birthday';
  if (/(hackathon|workshop|webinar|invite|invitation|event|conference|meetup|summit|rsvp|seminar)/.test(p)) return 'event';
  if (/(newsletter|digest|roundup|monthly|weekly|recap)/.test(p)) return 'newsletter';
  if (/(welcome|onboard|joined|getting started|glad you)/.test(p)) return 'welcome';
  if (/(promo|discount|offer|sale|coupon|deal|launch|% off|off on|code)/.test(p)) return 'promotion';
  if (/(remind|deadline|follow[\s-]?up|last chance|don't miss|pending|due)/.test(p)) return 'reminder';
  if (/(thank|thanks|grateful|appreciate|feedback|congrat|congrats|well done|proud)/.test(p)) return 'thankyou';
  if (/(announce|update|important|notice|release|news)/.test(p)) return 'announcement';
  if (/\b(?:hi|hello|hey|greet|greetings|check[\s-]?in|saying hi)\b/.test(p)) return 'greeting';
  return 'general';
}

function cleanTopicFromPrompt(prompt) {
  let t = String(prompt || '').trim();
  t = t.replace(/https?:\/\/[^\s"'<>)]+/gi, '').replace(/#(?:[0-9a-f]{3}|[0-9a-f]{6})\b/gi, '');
  t = t.replace(/^(?:please\s+)?(?:write|create|draft|make|build|generate|send|compose)\s+(?:a|an|me\s+a|me\s+an|the)?\s*/i, '');
  t = t.replace(/\b(?:dark|black|light|white|modern|clean|minimal|sleek|bold|professional|corporate|warm|friendly)\s+(?:themed?|style[d]?|color(?:ed)?)\s*/gi, '');
  t = t.replace(/\b(?:with\s+(?:a|an|the)\s+(?:rsvp|cta|button|link|yellow|blue|red|green|purple|gold|pink)[^.,;]*)/gi, '');
  t = t.replace(/\b(?:email|mail|template|html|message)\b/gi, '');
  t = t.replace(/\s+/g, ' ').replace(/^[\s:,\-–]+|[\s:,\-–.!?]+$/g, '');
  if (!t || t.length < 3) return '';
  return t.length > 62 ? t.slice(0, 62).replace(/\s+\S*$/, '') : t;
}

function titleCase(str) {
  const minor = new Set(['a', 'an', 'the', 'and', 'or', 'for', 'of', 'to', 'in', 'on', 'at', 'with', 'by']);
  return String(str || '').split(/\s+/).map((w, i) => {
    const low = w.toLowerCase();
    if (i > 0 && minor.has(low)) return low;
    return w.charAt(0).toUpperCase() + w.slice(1);
  }).join(' ');
}

function extractColorFromPrompt(prompt, fallback) {
  const hex = prompt.match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/i);
  if (hex) return hex[0];
  const map = {
    yellow: '#ffd641', gold: '#eab308', blue: '#2563eb', indigo: '#4f46e5',
    purple: '#7c3aed', green: '#16a34a', emerald: '#10b981', teal: '#0d9488',
    red: '#dc2626', rose: '#e11d48', orange: '#ea580c', pink: '#db2777'
  };
  const p = prompt.toLowerCase();
  for (const [name, value] of Object.entries(map)) {
    if (new RegExp(`\\b${name}\\b`).test(p)) return value;
  }
  return safeColor(fallback, '#ffd641');
}

function extractUrlFromPrompt(prompt, fallback) {
  const m = prompt.match(/https?:\/\/[^\s"'<>)]+/i);
  return m ? m[0] : safeHref(fallback, 'https://www.mailpilot.cv');
}

function extractDetail(prompt, labelRegex) {
  const m = prompt.match(labelRegex);
  return m ? m[1].trim().replace(/[.,;]+$/, '') : '';
}

function buildSectionContent(type, { prompt, orgName, accent, textMain, textSub, cardBg, border }) {
  const dateText = extractDetail(prompt, /\bdate\s*[:\-]\s*([^\n.;]+)/i);
  const timeText = extractDetail(prompt, /\btime\s*[:\-]\s*([^\n.;]+)/i);
  const venueText = extractDetail(prompt, /\b(?:venue|location|where)\s*[:\-]\s*([^\n.;]+)/i);

  const topicRaw = cleanTopicFromPrompt(prompt);
  const topicTitle = topicRaw ? titleCase(topicRaw) : '';
  const pctMatch = prompt.match(/\b(\d{1,2})\s*%\s*(?:off|discount)?/i);
  const codeMatch = prompt.match(/\b(?:code|coupon)\s*[:\-]?\s*([A-Z0-9_-]{3,18})\b/i);
  const promoHeadline = pctMatch ? `Save ${pctMatch[1]}% — Limited-Time Offer!` : 'An Exclusive Offer Just for You';

  const labelByType = {
    wedding: {
      badge: 'WEDDING INVITATION',
      headline: "You're Invited to Celebrate Our Wedding",
      cta: 'RSVP Now',
      body: 'With the blessings of our families, we joyfully invite you to join us in celebrating this special milestone. Your presence, warmth, and blessings will make our day truly unforgettable.'
    },
    birthday: {
      badge: 'CELEBRATION INVITATION',
      headline: "You're Invited to Celebrate With Us!",
      cta: 'Count Me In',
      body: "We're getting together for a joyful celebration filled with great food, music, laughter, and unforgettable memories — and we'd love to have you there!"
    },
    event: {
      badge: 'EVENT INVITATION',
      headline: topicTitle && topicTitle.length < 52 ? `You're Invited: ${topicTitle}` : "You're Invited to Join Us",
      cta: 'Reserve Your Spot',
      body: `We're thrilled to invite you to join ${orgName} for an exciting upcoming session. Check the event details below and confirm your spot early — we can't wait to see you there!`
    },
    newsletter: {
      badge: 'MONTHLY DIGEST',
      headline: `${orgName} Newsletter & Highlights`,
      cta: 'Read Full Update',
      body: `Here's your quick roundup of the biggest updates, stories, and upcoming moments from ${orgName}. Take two minutes to catch up on everything we've been building for you.`
    },
    welcome: {
      badge: 'WELCOME',
      headline: `Welcome to ${orgName}!`,
      cta: 'Get Started',
      body: `We're so glad to have you with us! Your spot in the ${orgName} community is ready — here are three quick steps to get the most out of your experience from day one.`
    },
    promotion: {
      badge: 'SPECIAL OFFER',
      headline: promoHeadline,
      cta: 'Claim Offer Now',
      body: `As a valued member of ${orgName}, you get early access to this limited-time offer.${codeMatch ? ` Use code ${codeMatch[1].toUpperCase()} at checkout before it expires.` : ''} Don't miss out — tap below to grab yours today!`
    },
    reminder: {
      badge: 'FRIENDLY REMINDER',
      headline: topicTitle ? `Reminder: ${topicTitle}` : 'Quick Reminder — Don’t Miss Out',
      cta: 'Complete Now',
      body: `Just a quick, friendly nudge from ${orgName} so nothing slips through the cracks.${dateText ? ` Please complete this by ${dateText}.` : ''} Tap the button below to take action in under a minute.`
    },
    thankyou: {
      badge: 'THANK YOU',
      headline: topicTitle && /congrat/i.test(prompt) ? topicTitle : `Thank You from ${orgName}!`,
      cta: 'Share Your Feedback',
      body: /congrat/i.test(prompt)
        ? `A huge congratulations from all of us at ${orgName}! Your hard work, passion, and dedication truly stood out — we're cheering for everything you achieve next.`
        : `Thank you so much for being part of ${orgName}! Your time, energy, and support mean the world to our team. We'd love to hear your thoughts so we can keep making things even better.`
    },
    announcement: {
      badge: 'ANNOUNCEMENT',
      headline: topicTitle ? topicTitle : `Important Update from ${orgName}`,
      cta: 'Learn More',
      body: `We're excited to share an important update with you from ${orgName}. Everything you need to know is right below — tap the button to explore the full details.`
    },
    greeting: {
      badge: 'HELLO',
      headline: `Just Saying Hi from ${orgName}!`,
      cta: `Visit ${orgName}`,
      body: `We wanted to drop a quick note to say hello and thank you for being part of ${orgName}. We're excited about what's coming next and would love to hear how things are going on your end — feel free to reply anytime!`
    },
    general: {
      badge: 'MESSAGE',
      headline: topicTitle ? topicTitle : `A Quick Note from ${orgName}`,
      cta: 'View Details',
      body: `We're reaching out from ${orgName} with a quick update prepared especially for you. Take a moment to check the details below, and feel free to reply directly if you have any questions — we're always happy to help!`
    }
  };

  const meta = labelByType[type] || labelByType.general;
  const ctaOverride = extractDetail(prompt, /\b(?:button|cta)\s*[:\-]?\s*["']([^"']+)["']/i);
  if (ctaOverride) meta.cta = ctaOverride;

  let extraBlock = '';
  if (type === 'wedding') {
    extraBlock = `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;background:${cardBg};border:1px solid ${border};border-radius:12px">
        <tr><td style="padding:20px 22px;text-align:center">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;color:${accent};text-transform:uppercase;margin-bottom:10px">Wedding Details</div>
          <div style="font-size:18px;font-weight:700;color:${textMain};margin-bottom:12px">Bride &amp; Groom</div>
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;color:${textMain};line-height:1.8;text-align:left">
            <tr><td width="90" style="color:${textSub};padding:3px 0"><strong>Date</strong></td><td style="padding:3px 0">${esc(dateText || 'Add wedding date')}</td></tr>
            <tr><td width="90" style="color:${textSub};padding:3px 0"><strong>Time</strong></td><td style="padding:3px 0">${esc(timeText || 'Ceremony & Reception time')}</td></tr>
            <tr><td width="90" style="color:${textSub};padding:3px 0"><strong>Venue</strong></td><td style="padding:3px 0">${esc(venueText || 'Add venue name & address')}</td></tr>
          </table>
          <div style="margin-top:12px;padding-top:10px;border-top:1px solid ${border};font-size:13px;color:${textSub};line-height:1.6">
            <strong style="color:${textMain}">Dress Code:</strong> Festive / Traditional Elegance
          </div>
        </td></tr>
      </table>`;
  } else if (type === 'birthday') {
    extraBlock = `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;background:${cardBg};border:1px solid ${border};border-radius:12px">
        <tr><td style="padding:18px 20px">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;color:${accent};text-transform:uppercase;margin-bottom:10px">Party Details</div>
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;color:${textMain};line-height:1.7">
            <tr><td width="90" style="color:${textSub};padding:3px 0"><strong>Date</strong></td><td style="padding:3px 0">${esc(dateText || 'Add party date')}</td></tr>
            <tr><td width="90" style="color:${textSub};padding:3px 0"><strong>Time</strong></td><td style="padding:3px 0">${esc(timeText || 'Add start time')}</td></tr>
            <tr><td width="90" style="color:${textSub};padding:3px 0"><strong>Venue</strong></td><td style="padding:3px 0">${esc(venueText || 'Add venue or location')}</td></tr>
          </table>
        </td></tr>
      </table>`;
  } else if (type === 'event') {
    extraBlock = `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;background:${cardBg};border:1px solid ${border};border-radius:10px">
        <tr><td style="padding:18px 20px">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;color:${accent};text-transform:uppercase;margin-bottom:10px">Event Details</div>
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;color:${textMain};line-height:1.7">
            <tr><td width="90" style="color:${textSub};padding:3px 0"><strong>Date</strong></td><td style="padding:3px 0">${esc(dateText || 'TBA — Add event date')}</td></tr>
            <tr><td width="90" style="color:${textSub};padding:3px 0"><strong>Time</strong></td><td style="padding:3px 0">${esc(timeText || 'TBA — Add start & end time')}</td></tr>
            <tr><td width="90" style="color:${textSub};padding:3px 0"><strong>Location</strong></td><td style="padding:3px 0">${esc(venueText || 'TBA — Venue or meeting link')}</td></tr>
          </table>
          <div style="margin-top:12px;padding-top:10px;border-top:1px solid ${border};font-size:13px;color:${textSub};line-height:1.6">
            <strong style="color:${textMain}">Agenda:</strong><br>
            &bull; Welcome &amp; Registration<br>
            &bull; Main Session / Keynote<br>
            &bull; Q&amp;A &amp; Networking
          </div>
        </td></tr>
      </table>`;
  } else if (type === 'newsletter') {
    extraBlock = `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0">
        <tr>
          <td width="48%" valign="top" style="background:${cardBg};border:1px solid ${border};border-radius:10px;padding:16px">
            <div style="font-size:11px;font-weight:700;color:${accent};letter-spacing:0.06em;text-transform:uppercase;margin-bottom:6px">Highlight 01</div>
            <div style="font-size:15px;font-weight:700;color:${textMain};margin-bottom:6px">Key Milestone</div>
            <div style="font-size:13px;color:${textSub};line-height:1.55">Share your top win, announcement, or feature update from this cycle.</div>
          </td>
          <td width="4%">&nbsp;</td>
          <td width="48%" valign="top" style="background:${cardBg};border:1px solid ${border};border-radius:10px;padding:16px">
            <div style="font-size:11px;font-weight:700;color:${accent};letter-spacing:0.06em;text-transform:uppercase;margin-bottom:6px">Highlight 02</div>
            <div style="font-size:15px;font-weight:700;color:${textMain};margin-bottom:6px">Coming Up Next</div>
            <div style="font-size:13px;color:${textSub};line-height:1.55">Preview upcoming events, resources, or opportunities for your members.</div>
          </td>
        </tr>
      </table>`;
  } else if (type === 'welcome') {
    extraBlock = `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;background:${cardBg};border:1px solid ${border};border-radius:10px">
        <tr><td style="padding:18px 20px;font-size:14px;color:${textSub};line-height:1.8">
          <div style="font-size:11px;font-weight:700;color:${accent};letter-spacing:0.08em;text-transform:uppercase;margin-bottom:8px">3 Quick Next Steps</div>
          <strong style="color:${textMain}">1.</strong> Complete your profile and preferences.<br>
          <strong style="color:${textMain}">2.</strong> Explore our latest resources and community updates.<br>
          <strong style="color:${textMain}">3.</strong> Reply anytime if you have questions — we're happy to help.
        </td></tr>
      </table>`;
  } else if (type === 'announcement' || type === 'promotion') {
    const highlightLine = type === 'promotion' && codeMatch
      ? `Promo Code: ${codeMatch[1].toUpperCase()}${pctMatch ? ` (${pctMatch[1]}% OFF)` : ''}`
      : (topicTitle || `Key update from ${orgName}`);
    extraBlock = `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0;background:${cardBg};border-left:4px solid ${accent};border-radius:8px">
        <tr><td style="padding:16px 18px;font-size:14px;color:${textMain};line-height:1.6">
          <strong>${type === 'promotion' ? 'Offer Highlight' : 'What’s New'}:</strong> ${esc(highlightLine)}${dateText ? ` &middot; By ${esc(dateText)}` : ''}
        </td></tr>
      </table>`;
  }

  return { ...meta, extraBlock };
}

function refineExistingHtml({ currentHtml, prompt, tone = '', accentColor, includeSignature, signatureHtml, includeUnsubscribe }) {
  let html = String(currentHtml || '');
  const wantDark = isDarkThemeRequested(prompt, tone) && !isLightThemeRequested(prompt, '');
  const wantLight = isLightThemeRequested(prompt, tone) && !isDarkThemeRequested(prompt, '');

  // Swap theme to dark/black if requested
  if (wantDark) {
    html = html
      .replace(/background(?:-color)?:\s*#(?:ffffff|fff|f2f3f5|f4f5f7|f6f8fa|f7f7f5|f7f8fa|f8f9fc|eef2ff)/gi, 'background:#111111')
      .replace(/background(?:-color)?:\s*#e8ecf0/gi, 'background:#000000')
      .replace(/border(?:-top|-left|-right|-bottom)?:\s*1px\s+solid\s+#(?:e3e6ea|e8ecf0|e1e4e0|d6d8d4)/gi, 'border:1px solid #2b2b2b')
      .replace(/color:\s*#(?:1a1a2e|181b19|111827|191b19|000000|000)/gi, 'color:#f5f5f5')
      .replace(/color:\s*#(?:555|555555|4f5450|6e736f|666963)/gi, 'color:#b8bcc2');
  } else if (wantLight) {
    html = html
      .replace(/background(?:-color)?:\s*#(?:000000|000|0d1117)/gi, 'background:#f2f3f5')
      .replace(/background(?:-color)?:\s*#(?:111111|111|161b22|1f2630)/gi, 'background:#ffffff')
      .replace(/color:\s*#(?:f5f5f5|f0f3f6|e6edf3)/gi, 'color:#181b19')
      .replace(/color:\s*#(?:b8bcc2|b4bcc6)/gi, 'color:#4f5450');
  }

  // Update CTA / accent color if explicitly mentioned
  const newColor = extractColorFromPrompt(prompt, '');
  if (newColor) {
    const oldAccent = safeColor(accentColor, '#1f6feb');
    if (oldAccent && oldAccent.toLowerCase() !== newColor.toLowerCase()) {
      html = html.replace(new RegExp(oldAccent.replace('#', '#'), 'gi'), newColor);
    }
  }

  // Ensure signature is embedded when requested (deduplicated with MP_SIG_START)
  if (includeSignature && signatureHtml && !html.includes('MP_SIG_START') && !html.includes('Organization Signature')) {
    const wrapped = `<div style="margin:18px 0 8px"><!-- MP_SIG_START -->${signatureHtml}<!-- MP_SIG_END --></div>`;
    if (html.includes('</body>')) {
      html = html.replace('</body>', `<div style="padding:0 32px">${wrapped}</div></body>`);
    } else {
      html += `\n${wrapped}`;
    }
  }

  // Ensure unsubscribe placeholder exists when requested
  if (includeUnsubscribe && !/\{\{unsubscribe_url\}\}/i.test(html)) {
    const unsub = '<p style="margin:12px 0;text-align:center;font-size:11px;color:#7b8189"><a href="{{unsubscribe_url}}" style="color:#7b8189">Unsubscribe</a></p>';
    html = html.includes('</body>') ? html.replace('</body>', `${unsub}</body>`) : `${html}\n${unsub}`;
  }

  return html;
}

function generateLocalEmailHtml({
  prompt,
  currentHtml = '',
  tone = 'modern clean',
  subject = '',
  includeSignature = true,
  signatureHtml = '',
  includeUnsubscribe = true,
  includeButton = true,
  buttonText = '',
  buttonUrl = '',
  includeEventDetails = false,
  eventDate = '',
  eventTime = '',
  eventLocation = '',
  orgName = 'MailPilot',
  orgUrl = 'https://www.mailpilot.cv',
  accentColor = '#ffd641'
}) {
  const isThemeOrStyleEdit = /\b(?:dark|black|light|white|color|accent|unsubscribe|signature|swap|change|update|make it|switch)\b/i.test(prompt);
  const isNewIntent = /\b(?:say hi|hello|hey|write|create|draft|build|generate|wedding|marriage|shaadi|nikah|engagement|reception|birthday|bday|anniversary|party|invite|invitation|newsletter|welcome|announcement|promo|offer|event|hackathon|workshop|webinar|reminder)\b/i.test(prompt);
  if (currentHtml && currentHtml.trim() && isThemeOrStyleEdit && !isNewIntent) {
    return refineExistingHtml({ currentHtml, prompt, tone, accentColor, includeSignature, signatureHtml, includeUnsubscribe });
  }

  const cleanOrg = String(orgName || 'MailPilot').trim();
  const cleanOrgUrl = safeHref(orgUrl, 'https://www.mailpilot.cv');
  const type = detectTemplateType(prompt);
  const dark = isDarkThemeRequested(prompt, tone) && !/\blight\s+theme/i.test(prompt);
  const pureBlack = /\b(?:black|amoled|noir)\b/i.test(prompt) && dark;
  const accent = extractColorFromPrompt(prompt, accentColor);
  const ctaUrl = safeHref(buttonUrl, extractUrlFromPrompt(prompt, cleanOrgUrl));
  const ctaTextColor = isLightHex(accent) ? '#181b19' : '#ffffff';

  const outerBg = dark ? (pureBlack ? '#000000' : '#0d1117') : '#f2f3f5';
  const cardBg = dark ? (pureBlack ? '#111111' : '#161b22') : '#ffffff';
  const softBg = dark ? (pureBlack ? '#1a1a1a' : '#1f2630') : '#f7f8fa';
  const textMain = dark ? '#f5f5f5' : '#181b19';
  const textSub = dark ? '#b8bcc2' : '#4f5450';
  const border = dark ? (pureBlack ? '#2a2a2a' : '#30363d') : '#e3e6ea';

  const section = buildSectionContent(type, {
    prompt, orgName: cleanOrg, accent, textMain, textSub, cardBg: softBg, border
  });
  const finalCtaText = String(buttonText || '').trim() || section.cta;
  const isGenericSubj = !subject || /^update from\b|^new campaign\b|^untitled\b|\{\{/i.test(subject.trim());
  const displayHeadline = !isGenericSubj ? subject.trim() : section.headline;
  const bodyCopy = section.body;
  const sigBlock = includeSignature && signatureHtml
    ? `<div style="margin:18px 0 8px"><!-- MP_SIG_START -->${signatureHtml}<!-- MP_SIG_END --></div>`
    : '';
  const unsubHtml = includeUnsubscribe
    ? `<p style="margin:8px 0 0;font-size:11px;color:${textSub}"><a href="{{unsubscribe_url}}" style="color:${textSub};text-decoration:underline">Unsubscribe</a> &nbsp;&middot;&nbsp; <a href="${esc(cleanOrgUrl)}" style="color:${textSub};text-decoration:none">${esc(cleanOrg)}</a></p>`
    : '';
  const customDetailsBlock = (includeEventDetails || eventDate || eventTime || eventLocation) && !['wedding','birthday','event'].includes(type)
    ? `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;background:${softBg};border:1px solid ${border};border-radius:10px">
        <tr><td style="padding:16px 20px">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;color:${accent};text-transform:uppercase;margin-bottom:8px">Event Details</div>
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;color:${textMain};line-height:1.7">
            ${eventDate ? `<tr><td width="90" style="color:${textSub};padding:2px 0"><strong>Date</strong></td><td style="padding:2px 0">${esc(eventDate)}</td></tr>` : ''}
            ${eventTime ? `<tr><td width="90" style="color:${textSub};padding:2px 0"><strong>Time</strong></td><td style="padding:2px 0">${esc(eventTime)}</td></tr>` : ''}
            ${eventLocation ? `<tr><td width="90" style="color:${textSub};padding:2px 0"><strong>Venue</strong></td><td style="padding:2px 0">${esc(eventLocation)}</td></tr>` : ''}
          </table>
        </td></tr>
      </table>`
    : '';
  const ctaBlock = includeButton !== false
    ? `<table cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 6px">
            <tr><td style="background:${accent};border-radius:9px">
              <a href="${esc(ctaUrl)}" target="_blank" style="display:inline-block;padding:13px 28px;color:${ctaTextColor};font-size:14px;font-weight:700;text-decoration:none;letter-spacing:0.01em">${esc(finalCtaText)}</a>
            </td></tr>
          </table>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${esc(displayHeadline)}</title>
</head>
<body style="margin:0;padding:0;background:${outerBg};font-family:Arial,'Helvetica Neue',Helvetica,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${outerBg};padding:28px 12px">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:${cardBg};border:1px solid ${border};border-radius:14px;overflow:hidden">
        <tr><td style="height:5px;background:${accent};font-size:0;line-height:0">&nbsp;</td></tr>
        <tr><td style="padding:32px 36px 10px">
          <div style="display:inline-block;padding:4px 10px;border-radius:999px;background:${softBg};border:1px solid ${border};color:${accent};font-size:11px;font-weight:700;letter-spacing:0.08em">${section.badge}</div>
          <h1 style="margin:14px 0 12px;font-size:26px;line-height:1.25;color:${textMain};font-weight:700">${esc(displayHeadline)}</h1>
          <p style="margin:0 0 12px;font-size:15px;color:${textMain};font-weight:600">Hi {{Name}},</p>
          <p style="margin:0 0 10px;font-size:15px;line-height:1.7;color:${textSub}">${esc(bodyCopy)}</p>
          ${section.extraBlock}
          ${customDetailsBlock}
          ${ctaBlock}
          ${sigBlock}
        </td></tr>
        <tr><td style="padding:20px 36px 26px;background:${softBg};border-top:1px solid ${border};text-align:center">
          <p style="margin:0 0 4px;font-size:13px;font-weight:700;color:${textMain}"><a href="${esc(cleanOrgUrl)}" style="color:${accent};text-decoration:none">${esc(cleanOrg)}</a></p>
          <p style="margin:0;font-size:11px;color:${textSub};line-height:1.6">Sent to {{Email}} &middot; Written with Pilot AI Writer</p>
          ${unsubHtml}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

module.exports = { generateLocalEmailHtml };
