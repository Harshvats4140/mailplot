const express = require('express');
const { encrypt, decrypt } = require('../lib/crypto');
const { isAdminUser } = require('../middleware/auth');
const { generateLocalEmailHtml } = require('../lib/localHtmlAgent');
const { logger } = require('../lib/logger');
const { hasPaidFeature } = require('../lib/config');

const SYSTEM_OWNER = '__system__';
const SYSTEM_AI_KIND = 'ai';

const SYSTEM_PROMPT = [
  'You are an expert HTML email developer inside MailPilot Studio.',
  'Generate complete, responsive, email-client-safe HTML email code using nested <table> layouts and inline CSS.',
  'Rules:',
  '- Output ONLY valid HTML starting with <!DOCTYPE html> and ending with </html>. No markdown fences or prose.',
  '- Keep width responsive (max-width: 600px centered container) and mobile-friendly.',
  '- Do NOT include <script> tags, external CSS stylesheets, or JavaScript event handlers.',
  '- Preserve personalization merge tags like {{Name}}, {{Email}}, {{College}}, {{Phone}}, {{Group}} where appropriate.',
  '- If asked to include unsubscribe, include a link with exact href="{{unsubscribe_url}}".',
  '- If an organization signature HTML snippet is provided, embed it cleanly above the footer.',
  '- Use crisp typography, strong visual hierarchy, accessible contrast, and bulletproof CTA buttons (styled <a> inside <td>).'
].join('\n');

function stripMarkdownFences(text) {
  let out = String(text || '').trim();
  const fenced = out.match(/```(?:html)?\s*([\s\S]*?)```/i);
  if (fenced) out = fenced[1].trim();
  const docStart = out.search(/<!doctype\s+html|<html\b/i);
  if (docStart > 0) out = out.slice(docStart);
  return out.trim();
}

function sanitizeGeneratedHtml(html) {
  return String(html || '')
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .trim();
}

function resolveAiConfig(store) {
  const adminCfg = store?.read(SYSTEM_OWNER, SYSTEM_AI_KIND) || {};
  const adminKey = decrypt(adminCfg.apiKey || '');
  const adminProvider = (adminCfg.provider || 'gemini').toLowerCase();
  const adminModel = (adminCfg.model || '').trim();
  const adminBaseUrl = (adminCfg.baseUrl || '').trim();

  if (adminKey) {
    if (adminProvider === 'openai' || adminProvider === 'custom') {
      return {
        provider: adminProvider,
        apiKey: adminKey,
        model: adminModel || 'gpt-4o-mini',
        baseUrl: (adminBaseUrl || 'https://api.openai.com/v1').replace(/\/$/, ''),
        source: 'admin'
      };
    }
    return {
      provider: 'gemini',
      apiKey: adminKey,
      model: adminModel || 'gemini-3.5-flash-lite',
      baseUrl: '',
      source: 'admin'
    };
  }

  if (process.env.GEMINI_API_KEY) {
    return {
      provider: 'gemini',
      apiKey: process.env.GEMINI_API_KEY,
      model: process.env.AI_MODEL || 'gemini-3.5-flash-lite',
      baseUrl: '',
      source: 'env'
    };
  }

  if (process.env.OPENAI_API_KEY) {
    return {
      provider: 'openai',
      apiKey: process.env.OPENAI_API_KEY,
      model: process.env.AI_MODEL || 'gpt-4o-mini',
      baseUrl: (process.env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, ''),
      source: 'env'
    };
  }

  return null;
}

async function callGemini({ apiKey, model }, userPrompt, system = SYSTEM_PROMPT) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey
    },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { temperature: 0.5, maxOutputTokens: 8192 }
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error?.message || `Gemini API error (HTTP ${res.status})`);
  }
  const text = data.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
  if (!text) throw new Error('AI returned an empty response.');
  return text;
}

async function callOpenAiCompatible({ apiKey, model, baseUrl }, userPrompt, system = SYSTEM_PROMPT) {
  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify({
      model,
      temperature: 0.5,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: userPrompt }
      ]
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error?.message || `AI API error (HTTP ${res.status})`);
  }
  const text = data.choices?.[0]?.message?.content || '';
  if (!text) throw new Error('AI returned an empty response.');
  return text;
}

function createAiRouter(store, requireAuth, sendLimiter) {
  const router = express.Router();

  // Public to signed-in users: never exposes keys or admin settings
  router.get('/api/ai/status', requireAuth, (req, res) => {
    const cfg = resolveAiConfig(store);
    res.json({
      success: true,
      configured: true,
      mode: cfg ? 'api' : 'local',
      model: cfg ? cfg.model : 'Built-in Template Agent (Free)'
    });
  });

  // Admin-only: read shared server-side AI configuration (key always masked)
  router.get('/api/admin/ai', requireAuth, (req, res) => {
    if (!isAdminUser(req)) {
      return res.status(403).json({ success: false, error: 'Admin access required.' });
    }
    const stored = store.read(SYSTEM_OWNER, SYSTEM_AI_KIND) || {};
    const cfg = resolveAiConfig(store);
    res.json({
      success: true,
      configured: Boolean(cfg),
      source: cfg?.source || 'none',
      provider: stored.provider || cfg?.provider || 'gemini',
      model: stored.model || cfg?.model || 'gemini-3.5-flash-lite',
      baseUrl: stored.baseUrl || cfg?.baseUrl || '',
      apiKey: stored.apiKey ? '••••••••' : ''
    });
  });

  // Admin-only: save shared server-side AI configuration (encrypted AES-256-GCM)
  router.post('/api/admin/ai', requireAuth, (req, res) => {
    if (!isAdminUser(req)) {
      return res.status(403).json({ success: false, error: 'Admin access required.' });
    }
    const { provider = 'gemini', model = '', baseUrl = '', apiKey } = req.body || {};
    const cleanProvider = ['gemini', 'openai', 'custom'].includes(provider) ? provider : 'gemini';
    const current = store.read(SYSTEM_OWNER, SYSTEM_AI_KIND) || {};
    let nextKey = current.apiKey || '';

    if (apiKey !== undefined && apiKey !== '••••••••') {
      nextKey = apiKey ? encrypt(String(apiKey).trim()) : '';
      if (apiKey && !nextKey) {
        return res.status(400).json({ success: false, error: 'Could not encrypt API key.' });
      }
    }

    const saved = {
      provider: cleanProvider,
      model: String(model || '').trim().slice(0, 120),
      baseUrl: String(baseUrl || '').trim().slice(0, 300),
      apiKey: nextKey
    };
    store.write(SYSTEM_OWNER, SYSTEM_AI_KIND, saved);
    const cfg = resolveAiConfig(store);
    res.json({
      success: true,
      configured: Boolean(cfg),
      source: cfg?.source || 'none',
      provider: saved.provider,
      model: saved.model || cfg?.model || '',
      baseUrl: saved.baseUrl,
      apiKey: saved.apiKey ? '••••••••' : ''
    });
  });

  router.post('/api/ai/pilot', requireAuth, sendLimiter, async (req,res) => {
    const prompt = String(req.body.prompt || '').trim().slice(0,1800);
    if (!prompt) return res.status(400).json({success:false,error:'Enter a question or subject.'});
    const cfg = resolveAiConfig(store);
    const writing = req.body.task === 'subject';
    if (cfg) {
      const instruction = writing ?
        'Write three distinct concise email subject lines and one preview snippet. Return exactly four plain text lines without prefixes. Keep the original language. No invented facts or dates.' :
        'You are Pilot, a MailPilot Studio helper. Give brief plain text guidance. Composer edits emails and saves designs. Campaign tools has Calendar, Automations, Signup forms, Segments, Reports and Team. Broadcast sends or schedules. Settings connects email. Never claim to take actions or know private data.';
      try {
        const call = cfg.provider === 'gemini' ? callGemini : callOpenAiCompatible;
        const answer = await call(cfg,prompt,instruction);
        return res.json({success:true,answer:answer.trim(),mode:cfg.model});
      } catch { /* Use the local coach if the configured provider is unavailable. */ }
    }
    const topic = prompt.split('\n')[0].replace(/\s+/g,' ').replace(/[!?.]+$/,'').slice(0,60);
    const choices = [topic, 'A closer look at ' + topic, '{{Name}}, ' + topic, prompt.split('\n')[1]?.slice(0,95) || 'Explore the details of ' + topic + ' and see what comes next.'];
    const help = [
      [/signup|subscribe|form/i,'Campaign tools → Signup forms lets you publish a link or embed a form. Review opt-in requests there before adding people to Members.'],
      [/automat|drip|welcome|birthday/i,'Save a design in Composer. In Campaign tools → Automations choose a trigger and set each step’s delay from that event.'],
      [/test|schedul|send|broadcast/i,'Connect a sender in Settings. In Broadcast, select your audience and review the checks. Send a test first. Schedule uses a connected Gmail, Outlook or Zoho account.'],
      [/member|import|contact/i,'In Members choose Add member to import a CSV or Excel file. Use the sample file for column names.'],
      [/report|open|click|stats/i,'Open Campaign tools → Reports to compare campaigns, inspect the link heatmap and download a CSV.'],
      [/edit|design|compose|subject|template/i,'In Composer open Block builder to arrange content, then apply your design. The More menu contains subject suggestions and version history.']
    ];
    res.json({success:true,mode:'Local guide',answer:writing ? choices.join('\n') :
      help.find(([rule])=>rule.test(prompt))?.[1] || 'Ask about importing contacts, designing an email, signup forms, scheduling, automation or reports.'});
  });

  router.post('/api/ai/generate-html', requireAuth, sendLimiter, async (req, res) => {
    if (!hasPaidFeature(store, req.user.id)) {
      return res.status(403).json({
        success: false,
        code: 'PLAN_REQUIRED',
        error: 'AI Writer is included in Campaign tools (₹449/30 days) and Unlimited plans. Upgrade to unlock AI email generation.'
      });
    }
    const {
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
      orgName = '',
      orgUrl = '',
      accentColor = '#ffd641'
    } = req.body || {};

    if (typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ success: false, error: 'Describe the email HTML you want the AI agent to write.' });
    }
    if (prompt.length > 4000) {
      return res.status(400).json({ success: false, error: 'Prompt is too long (max 4,000 characters).' });
    }

    const cfg = resolveAiConfig(store);
    const userSettings = store.read(req.user.id, 'settings') || {};
    const resolvedOrgName = String(orgName || userSettings.orgName || userSettings.fromName || userSettings.sigName || '').trim();
    const resolvedOrgUrl = String(orgUrl || userSettings.orgUrl || userSettings.sigWebsite || 'https://www.mailpilot.cv').trim();

    // Free, zero-API built-in HTML email generator when no paid LLM key is active
    if (!cfg) {
      const html = sanitizeGeneratedHtml(generateLocalEmailHtml({
        prompt,
        currentHtml,
        tone,
        subject,
        includeSignature,
        signatureHtml,
        includeUnsubscribe,
        includeButton: includeButton !== false,
        buttonText: String(buttonText || '').trim().slice(0, 80),
        buttonUrl: String(buttonUrl || '').trim().slice(0, 500),
        includeEventDetails: Boolean(includeEventDetails),
        eventDate: String(eventDate || '').trim().slice(0, 120),
        eventTime: String(eventTime || '').trim().slice(0, 120),
        eventLocation: String(eventLocation || '').trim().slice(0, 200),
        orgName: resolvedOrgName || undefined,
        orgUrl: resolvedOrgUrl,
        accentColor
      }));
      return res.json({
        success: true,
        html,
        mode: 'local',
        model: 'Built-in Template Agent (Free)'
      });
    }

    const parts = [
      `Task: ${prompt.trim()}`,
      `Style/Tone: ${String(tone || 'modern clean').slice(0, 80)}`,
      `Preferred accent color: ${String(accentColor || '#ffd641').slice(0, 30)}`
    ];
    if (subject) parts.push(`Current subject line: ${String(subject).slice(0, 200)}`);
    if (orgName || userSettings.orgName) parts.push(`Organization: ${String(orgName || userSettings.orgName).slice(0, 120)}`);
    if (orgUrl || userSettings.orgUrl) parts.push(`Website URL: ${String(orgUrl || userSettings.orgUrl).slice(0, 200)}`);
    if (includeUnsubscribe) parts.push('Include an unsubscribe link in the footer using exact href="{{unsubscribe_url}}".');
    if (includeSignature && signatureHtml) {
      parts.push(`Embed this exact Organization Signature HTML right before the footer:\n${String(signatureHtml).slice(0, 8000)}`);
    }
    if (currentHtml && typeof currentHtml === 'string' && currentHtml.trim()) {
      parts.push(`Refine / update this existing HTML email according to the task:\n${currentHtml.slice(0, 40000)}`);
    }

    try {
      const raw = cfg.provider === 'gemini'
        ? await callGemini(cfg, parts.join('\n\n'))
        : await callOpenAiCompatible(cfg, parts.join('\n\n'));
      const html = sanitizeGeneratedHtml(stripMarkdownFences(raw));
      if (!html) {
        return res.status(502).json({ success: false, error: 'AI returned empty HTML output.' });
      }
      res.json({
        success: true,
        html,
        model: cfg.model
      });
    } catch (err) {
      logger.error('ai_html_generation_failed', { error_name: err?.name || 'Error', error_code: err?.code });
      res.status(502).json({
        success: false,
        error: err.message || 'AI generation failed. Please try again later.'
      });
    }
  });

  return router;
}

module.exports = { createAiRouter, resolveAiConfig, stripMarkdownFences, sanitizeGeneratedHtml };
