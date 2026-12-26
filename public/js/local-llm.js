/* ══════════════════════════════════════════════════════════
   MAILPILOT — In-Browser Local LLM (WebLLM / WebGPU)
   Runs Qwen2.5 0.5B / 1.5B locally in the user's browser.
   Zero API keys, zero server RAM, cached locally after 1st load.
   ══════════════════════════════════════════════════════════ */
(() => {
  const CDN_URL = 'https://cdn.jsdelivr.net/npm/@mlc-ai/web-llm/+esm';
  const STORAGE_MODEL_KEY = 'mp_local_llm_model';
  const STORAGE_ENGINE_KEY = 'mp_ai_engine_v2';

  const MODELS = [
    {
      id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC',
      short: 'Fast AI',
      label: 'Fast (~400 MB)',
      approxMB: 400
    },
    {
      id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
      short: 'Quality AI',
      label: 'Quality (~1 GB)',
      approxMB: 1000
    }
  ];

  const EMAIL_SYSTEM_PROMPT = [
    'You are an expert HTML email developer inside MailPilot Studio.',
    'Write a complete, responsive, email-client-safe HTML email using nested <table> layouts and inline CSS.',
    'Rules:',
    '- Output ONLY raw HTML starting with <!DOCTYPE html> and ending with </html>. No markdown fences or prose.',
    '- Max width 600px centered table container, clean spacing, accessible contrast, and a styled <a> CTA button inside a <td>.',
    '- NEVER include <script>, <iframe>, <style> external imports, or inline on* handlers.',
    '- Keep personalization tags like {{Name}}, {{Email}}, {{College}}, {{Phone}}, {{Group}} when requested.',
    '- If asked to include unsubscribe, include a link with exact href="{{unsubscribe_url}}".'
  ].join('\n');

  let webllmModule = null;
  let engine = null;
  let loadedModelId = '';
  let loadingPromise = null;
  let webGpuCache = null;

  function getSelectedModelId() {
    const saved = localStorage.getItem(STORAGE_MODEL_KEY);
    return MODELS.some(m => m.id === saved) ? saved : MODELS[0].id;
  }

  function setSelectedModelId(id) {
    if (MODELS.some(m => m.id === id)) {
      localStorage.setItem(STORAGE_MODEL_KEY, id);
    }
  }

  function getModelMeta(id) {
    return MODELS.find(m => m.id === (id || getSelectedModelId())) || MODELS[0];
  }

  function getEnginePreference() {
    const saved = localStorage.getItem(STORAGE_ENGINE_KEY);
    if (saved === 'template' || saved === 'webllm') return saved;
    return 'template';
  }

  function setEnginePreference(pref) {
    if (pref === 'template' || pref === 'webllm') {
      localStorage.setItem(STORAGE_ENGINE_KEY, pref);
    }
  }

  async function isWebGPUSupported() {
    if (webGpuCache !== null) return webGpuCache;
    try {
      if (typeof navigator === 'undefined' || !navigator.gpu) {
        webGpuCache = false;
        return false;
      }
      const adapter = await navigator.gpu.requestAdapter();
      webGpuCache = Boolean(adapter);
      return webGpuCache;
    } catch {
      webGpuCache = false;
      return false;
    }
  }

  function isLoaded() {
    return Boolean(engine && loadedModelId);
  }

  function getLoadedModelId() {
    return loadedModelId;
  }

  async function load(modelId, onProgress) {
    const targetId = getModelMeta(modelId).id;
    setSelectedModelId(targetId);

    if (engine && loadedModelId === targetId) {
      if (onProgress) onProgress({ progress: 1, text: `${getModelMeta(targetId).short} is ready.` });
      return engine;
    }

    if (loadingPromise) return loadingPromise;

    loadingPromise = (async () => {
      const supported = await isWebGPUSupported();
      if (!supported) {
        throw new Error('Smart AI is not supported on this device or browser. Try Chrome or Edge on desktop, or switch to Instant Templates.');
      }

      if (onProgress) onProgress({ progress: 0.02, text: 'Preparing Smart AI…' });
      if (!webllmModule) {
        webllmModule = await import(CDN_URL);
      }

      if (engine && loadedModelId !== targetId) {
        try { await engine.unload(); } catch { /* ignore */ }
        engine = null;
        loadedModelId = '';
      }

      const nextEngine = await webllmModule.CreateMLCEngine(targetId, {
        initProgressCallback: (report) => {
          if (onProgress) {
            const pct = typeof report.progress === 'number' ? report.progress : 0;
            const rawText = String(report.text || '').toLowerCase();
            let friendly = 'Preparing Smart AI…';
            if (/fetch|download|cache/.test(rawText)) friendly = `Downloading Smart AI… ${Math.round(pct * 100)}%`;
            else if (/load|init|compil|shader|finish/.test(rawText)) friendly = `Starting Smart AI… ${Math.round(pct * 100)}%`;
            onProgress({ progress: pct, text: friendly });
          }
        }
      });

      engine = nextEngine;
      loadedModelId = targetId;
      return engine;
    })();

    try {
      return await loadingPromise;
    } finally {
      loadingPromise = null;
    }
  }

  async function unload() {
    if (engine) {
      try { await engine.unload(); } catch { /* ignore */ }
    }
    engine = null;
    loadedModelId = '';
  }

  function stripAndSanitizeHtml(raw) {
    let out = String(raw || '').trim();
    const fenced = out.match(/```(?:html)?\s*([\s\S]*?)```/i);
    if (fenced) out = fenced[1].trim();
    const docStart = out.search(/<!doctype\s+html|<html\b|<table\b/i);
    if (docStart > 0) out = out.slice(docStart);
    const docEnd = out.search(/<\/html>/i);
    if (docEnd !== -1) out = out.slice(0, docEnd + 7);
    return out
      .replace(/<script\b[\s\S]*?<\/script>/gi, '')
      .replace(/<iframe\b[\s\S]*?<\/iframe>/gi, '')
      .replace(/<(?:object|embed)\b[\s\S]*?(?:<\/(?:object|embed)>|\/>|>)/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2')
      .trim();
  }

  function ensureEmailHtmlWrapper(html, { title = 'Email', includeSignature = false, signatureHtml = '', includeUnsubscribe = false } = {}) {
    let out = html.trim();
    if (!/<table\b|<div\b|<p\b|<h1\b|<h2\b/i.test(out)) return '';

    if (!/<!doctype\s+html|<html\b/i.test(out)) {
      const safeTitle = String(title || 'Email').replace(/[<>&"]/g, '');
      out = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safeTitle}</title></head><body style="margin:0;padding:24px 12px;background:#f4f6fa;font-family:Arial,Helvetica,sans-serif;color:#111827">${out}</body></html>`;
    }

    if (includeSignature && signatureHtml && !out.includes('MP_SIG_START')) {
      const sigBlock = `\n<!-- MP_SIG_START -->\n${signatureHtml}\n<!-- MP_SIG_END -->\n`;
      if (/<\/body>/i.test(out)) {
        out = out.replace(/<\/body>/i, `${sigBlock}</body>`);
      } else {
        out += sigBlock;
      }
    }

    if (includeUnsubscribe && !out.includes('{{unsubscribe_url}}')) {
      const unsubBlock = '\n<div style="text-align:center;font-size:12px;color:#6b7280;margin:18px auto 8px;font-family:Arial,Helvetica,sans-serif"><a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline">Unsubscribe</a></div>\n';
      if (/<\/body>/i.test(out)) {
        out = out.replace(/<\/body>/i, `${unsubBlock}</body>`);
      } else {
        out += unsubBlock;
      }
    }
    return out;
  }

  const COPY_SYSTEM_PROMPT = [
    'You write email copy for MailPilot Studio. Output ONLY a single compact JSON object — no markdown, no code fences, no explanation.',
    'Keys: {"subject":"","badge":"","headline":"","body":"","date":"","time":"","venue":"","highlights":[],"cta":""}',
    'Rules:',
    '- Keep every field concise and natural. Never repeat sentences.',
    '- body: 2-3 warm, polished sentences tailored to the user request (do NOT repeat the prompt words robotically).',
    '- badge: 1-3 uppercase words (e.g. "WEDDING INVITATION", "EVENT INVITE", "NEWSLETTER", "SPECIAL OFFER").',
    '- highlights: up to 3 short bullet strings (empty array [] if not needed).',
    '- date/time/venue: only fill if relevant (otherwise "").',
    '- cta: 2-4 words (e.g. "RSVP Now", "Reserve Spot", "Learn More").'
  ].join('\n');

  function escHtml(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeHex(raw, fallback = '#2959ed') {
    const v = String(raw || '').trim();
    return /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(v) ? v : fallback;
  }

  function isLightColor(hex) {
    const clean = safeHex(hex).slice(1);
    const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 155;
  }

  function parseJsonCopy(raw) {
    const text = String(raw || '').trim();
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    try {
      const parsed = JSON.parse(match[0]);
      if (parsed && typeof parsed === 'object' && (parsed.headline || parsed.body || parsed.subject)) {
        return parsed;
      }
    } catch { /* fallback below */ }
    return null;
  }

  function renderEmailFromCopy(copy, options = {}) {
    const {
      prompt = '',
      tone = 'modern clean',
      orgName = 'MailPilot',
      orgUrl = 'https://www.mailpilot.cv',
      accentColor = '#2959ed',
      includeButton = true,
      buttonText = '',
      buttonUrl = '',
      includeEventDetails = false,
      eventDate = '',
      eventTime = '',
      eventLocation = '',
      includeSignature = false,
      signatureHtml = '',
      includeUnsubscribe = true
    } = options;

    const combo = `${tone} ${prompt}`.toLowerCase();
    const isDark = /\b(?:dark|black|night|midnight|obsidian|charcoal|amoled|noir|slate)\b/.test(combo) &&
      !/\blight\s+theme/i.test(prompt);
    const pureBlack = /\b(?:black|amoled|noir)\b/.test(combo) && isDark;
    const accent = safeHex(accentColor, isDark ? '#ffd641' : '#2959ed');
    const ctaText = isLightColor(accent) ? '#181b19' : '#ffffff';

    const outerBg = isDark ? (pureBlack ? '#000000' : '#0d1117') : '#f3f5f9';
    const cardBg = isDark ? (pureBlack ? '#111111' : '#161b22') : '#ffffff';
    const softBg = isDark ? (pureBlack ? '#1a1a1a' : '#1f2630') : '#f7f8fc';
    const textMain = isDark ? '#f5f5f5' : '#141926';
    const textSub = isDark ? '#b8bcc2' : '#4d5566';
    const border = isDark ? (pureBlack ? '#2a2a2a' : '#30363d') : '#e2e6ef';

    const cleanOrg = String(orgName || 'MailPilot').trim();
    const cleanUrl = /^https?:\/\//i.test(orgUrl) ? orgUrl : 'https://www.mailpilot.cv';
    const finalBtnUrl = /^https?:\/\//i.test(buttonUrl) ? buttonUrl : cleanUrl;
    const title = String(copy.subject || copy.headline || `Update from ${cleanOrg}`).trim();
    const badge = String(copy.badge || 'MESSAGE').trim().toUpperCase().slice(0, 32);
    const headline = String(copy.headline || title).trim();
    const body = String(copy.body || '').trim();
    const cta = String(buttonText || copy.cta || 'View Details').trim().slice(0, 40);

    const dDate = String(eventDate || copy.date || '').trim();
    const dTime = String(eventTime || copy.time || '').trim();
    const dVenue = String(eventLocation || copy.venue || '').trim();
    const hasDetails = Boolean(includeEventDetails || dDate || dTime || dVenue) && Boolean(dDate || dTime || dVenue);
    const detailsHtml = hasDetails ? `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;background:${softBg};border:1px solid ${border};border-radius:12px">
        <tr><td style="padding:18px 20px">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.09em;color:${accent};text-transform:uppercase;margin-bottom:8px">Details</div>
          <table width="100%" cellpadding="0" cellspacing="0" border="0" style="font-size:14px;color:${textMain};line-height:1.75">
            ${dDate ? `<tr><td width="82" style="color:${textSub};padding:2px 0"><strong>Date</strong></td><td style="padding:2px 0">${escHtml(dDate)}</td></tr>` : ''}
            ${dTime ? `<tr><td width="82" style="color:${textSub};padding:2px 0"><strong>Time</strong></td><td style="padding:2px 0">${escHtml(dTime)}</td></tr>` : ''}
            ${dVenue ? `<tr><td width="82" style="color:${textSub};padding:2px 0"><strong>Venue</strong></td><td style="padding:2px 0">${escHtml(dVenue)}</td></tr>` : ''}
          </table>
        </td></tr>
      </table>` : '';

    const bullets = Array.isArray(copy.highlights) ? copy.highlights.map(x => String(x || '').trim()).filter(Boolean).slice(0, 4) : [];
    const bulletsHtml = bullets.length ? `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;background:${softBg};border-left:3px solid ${accent};border-radius:8px">
        <tr><td style="padding:14px 18px;font-size:14px;color:${textMain};line-height:1.75">
          ${bullets.map(b => `&bull; ${escHtml(b)}`).join('<br>')}
        </td></tr>
      </table>` : '';

    const ctaHtml = includeButton !== false ? `
          <table cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 6px">
            <tr><td style="background:${accent};border-radius:10px">
              <a href="${escHtml(finalBtnUrl)}" target="_blank" style="display:inline-block;padding:13px 28px;color:${ctaText};font-size:14px;font-weight:700;text-decoration:none">${escHtml(cta)}</a>
            </td></tr>
          </table>` : '';

    const sigBlock = includeSignature && signatureHtml
      ? `<div style="margin:18px 0 8px"><!-- MP_SIG_START -->${signatureHtml}<!-- MP_SIG_END --></div>`
      : '';
    const unsubHtml = includeUnsubscribe
      ? `<p style="margin:8px 0 0;font-size:11px;color:${textSub}"><a href="{{unsubscribe_url}}" style="color:${textSub};text-decoration:underline">Unsubscribe</a> &nbsp;&middot;&nbsp; <a href="${escHtml(cleanUrl)}" style="color:${textSub};text-decoration:none">${escHtml(cleanOrg)}</a></p>`
      : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:${outerBg};font-family:Arial,'Helvetica Neue',Helvetica,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${outerBg};padding:28px 12px">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:${cardBg};border:1px solid ${border};border-radius:16px;overflow:hidden">
        <tr><td style="height:5px;background:${accent};font-size:0;line-height:0">&nbsp;</td></tr>
        <tr><td style="padding:32px 36px 14px">
          <div style="display:inline-block;padding:4px 11px;border-radius:999px;background:${softBg};border:1px solid ${border};color:${accent};font-size:11px;font-weight:700;letter-spacing:0.08em">${escHtml(badge)}</div>
          <h1 style="margin:14px 0 12px;font-size:26px;line-height:1.25;color:${textMain};font-weight:700">${escHtml(headline)}</h1>
          <p style="margin:0 0 12px;font-size:15px;color:${textMain};font-weight:600">Hi {{Name}},</p>
          <p style="margin:0 0 10px;font-size:15px;line-height:1.7;color:${textSub}">${escHtml(body)}</p>
          ${detailsHtml}
          ${bulletsHtml}
          ${ctaHtml}
          ${sigBlock}
        </td></tr>
        <tr><td style="padding:20px 36px 26px;background:${softBg};border-top:1px solid ${border};text-align:center">
          <p style="margin:0 0 4px;font-size:13px;font-weight:700;color:${textMain}"><a href="${escHtml(cleanUrl)}" style="color:${accent};text-decoration:none">${escHtml(cleanOrg)}</a></p>
          <p style="margin:0;font-size:11px;color:${textSub};line-height:1.6">Sent to {{Email}} &middot; Written with Pilot AI Writer</p>
          ${unsubHtml}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
  }

  function interrupt() {
    try { engine?.interruptGenerate?.(); } catch { /* ignore */ }
  }

  async function chat({ system, user, temperature = 0.45, maxTokens = 280, stop, stopOnJsonEnd = false, onToken }) {
    if (!engine) throw new Error('Smart AI is not loaded yet.');
    const messages = [];
    if (system) messages.push({ role: 'system', content: system });
    messages.push({ role: 'user', content: user });

    const req = {
      messages,
      temperature,
      max_tokens: maxTokens,
      frequency_penalty: 0.45,
      presence_penalty: 0.25
    };
    if (Array.isArray(stop) && stop.length) req.stop = stop;

    if (typeof onToken === 'function') {
      let full = '';
      let braceDepth = 0;
      let sawBrace = false;
      const stream = await engine.chat.completions.create({ ...req, stream: true });
      for await (const chunk of stream) {
        const delta = chunk.choices?.[0]?.delta?.content || '';
        if (delta) {
          full += delta;
          onToken(delta, full);
          if (stopOnJsonEnd) {
            for (const ch of delta) {
              if (ch === '{') { braceDepth++; sawBrace = true; }
              else if (ch === '}') { braceDepth--; }
            }
            if (sawBrace && braceDepth <= 0) {
              interrupt();
              break;
            }
          }
          if (full.length > 1400 && stopOnJsonEnd) {
            interrupt();
            break;
          }
        }
      }
      return full.trim();
    }

    const reply = await engine.chat.completions.create(req);
    return (reply.choices?.[0]?.message?.content || '').trim();
  }

  async function generateEmailHtml(options = {}, { modelId, onProgress, onToken } = {}) {
    await load(modelId || getSelectedModelId(), onProgress);

    const { prompt = '', tone = 'modern clean', orgName = '' } = options;
    const userPrompt = [
      `Request: ${prompt.trim()}`,
      `Tone: ${String(tone || 'modern clean').slice(0, 50)}`,
      orgName ? `Sender: ${String(orgName).slice(0, 80)}` : '',
      'Return ONLY the JSON object now.'
    ].filter(Boolean).join('\n');

    const raw = await chat({
      system: COPY_SYSTEM_PROMPT,
      user: userPrompt,
      temperature: 0.4,
      maxTokens: 280,
      stopOnJsonEnd: true,
      onToken
    });

    const copy = parseJsonCopy(raw);
    if (!copy) {
      throw new Error('Smart AI could not finish cleanly — switching to Instant Templates.');
    }

    return {
      html: renderEmailFromCopy(copy, options),
      copy,
      model: 'Pilot Smart AI'
    };
  }

  async function suggestSubjects(topic, detail = '') {
    if (!isLoaded()) return null;
    const raw = await chat({
      system: 'Write three concise email subject lines and one preview snippet. Return exactly four plain text lines with no bullets, quotes, numbers, or prefixes. Keep the original language.',
      user: `Topic: ${topic}\nDetail: ${detail}`,
      temperature: 0.55,
      maxTokens: 160
    });
    const lines = raw.split(/\r?\n/).map(l => l.replace(/^\s*(?:\d+[.)]\s*|[-*•]\s*)/, '').trim()).filter(Boolean);
    if (lines.length < 3) return null;
    return {
      answer: lines.slice(0, 4).join('\n'),
      mode: 'Pilot Smart AI'
    };
  }

  async function askPilot(prompt) {
    if (!isLoaded()) return null;
    const raw = await chat({
      system: 'You are Pilot, a concise MailPilot Studio helper. Answer in 2-4 plain sentences. Composer writes emails and publishes designs. Campaign tools has Calendar, Automations, Signup forms, Segments, Reports, and Team designs. Broadcast sends or schedules. Settings connects email. Never claim to perform actions or know private data.',
      user: String(prompt || '').slice(0, 800),
      temperature: 0.4,
      maxTokens: 220
    });
    if (!raw) return null;
    return {
      answer: raw,
      mode: 'Pilot Smart AI'
    };
  }

  window.MailPilotLocalLLM = {
    MODELS,
    isWebGPUSupported,
    getSelectedModelId,
    setSelectedModelId,
    getModelMeta,
    getEnginePreference,
    setEnginePreference,
    isLoaded,
    getLoadedModelId,
    load,
    unload,
    interrupt,
    chat,
    stripAndSanitizeHtml,
    generateEmailHtml,
    suggestSubjects,
    askPilot
  };
})();
