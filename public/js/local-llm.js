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

  async function chat({ system, user, temperature = 0.45, maxTokens = 2048, onToken }) {
    if (!engine) throw new Error('Local LLM is not loaded yet.');
    const messages = [];
    if (system) messages.push({ role: 'system', content: system });
    messages.push({ role: 'user', content: user });

    if (typeof onToken === 'function') {
      let full = '';
      const stream = await engine.chat.completions.create({
        messages,
        stream: true,
        temperature,
        max_tokens: maxTokens
      });
      for await (const chunk of stream) {
        const delta = chunk.choices?.[0]?.delta?.content || '';
        if (delta) {
          full += delta;
          onToken(delta, full);
        }
      }
      return full.trim();
    }

    const reply = await engine.chat.completions.create({
      messages,
      temperature,
      max_tokens: maxTokens
    });
    return (reply.choices?.[0]?.message?.content || '').trim();
  }

  async function generateEmailHtml(options = {}, { modelId, onProgress, onToken } = {}) {
    await load(modelId || getSelectedModelId(), onProgress);

    const {
      prompt = '',
      tone = 'modern clean',
      currentHtml = '',
      subject = '',
      includeSignature = false,
      signatureHtml = '',
      includeUnsubscribe = true,
      orgName = '',
      orgUrl = '',
      accentColor = '#ffd641'
    } = options;

    const parts = [
      `Task: ${prompt.trim()}`,
      `Style/Tone: ${String(tone || 'modern clean').slice(0, 60)}`,
      `Preferred accent color: ${String(accentColor || '#ffd641').slice(0, 30)}`
    ];
    if (subject) parts.push(`Subject: ${String(subject).slice(0, 160)}`);
    if (orgName) parts.push(`Organization: ${String(orgName).slice(0, 100)}`);
    if (orgUrl) parts.push(`Website: ${String(orgUrl).slice(0, 160)}`);
    if (includeUnsubscribe) parts.push('Include an unsubscribe link in the footer using exact href="{{unsubscribe_url}}".');
    if (currentHtml && currentHtml.trim()) {
      const snippet = currentHtml.length > 1800 ? currentHtml.slice(0, 1800) : currentHtml;
      parts.push(`Update/refine this existing email:\n${snippet}`);
    }

    const raw = await chat({
      system: EMAIL_SYSTEM_PROMPT,
      user: parts.join('\n\n'),
      temperature: 0.35,
      maxTokens: 1200,
      onToken
    });

    const sanitized = stripAndSanitizeHtml(raw);
    const finalHtml = ensureEmailHtmlWrapper(sanitized, {
      title: subject || orgName || 'MailPilot Email',
      includeSignature,
      signatureHtml,
      includeUnsubscribe
    });

    if (!finalHtml) {
      throw new Error('Smart AI could not finish this design. Try Quality mode or rephrase your description.');
    }

    return {
      html: finalHtml,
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
    chat,
    stripAndSanitizeHtml,
    generateEmailHtml,
    suggestSubjects,
    askPilot
  };
})();
