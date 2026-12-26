/* ══════════════════════════════════════════════════════════
   MAILPILOT — AI HTML Email Agent (Local WebLLM + Fallback)
   ══════════════════════════════════════════════════════════ */
(() => {
  const QUICK_PROMPTS = [
    ['Event Invite', 'Write a sleek, modern event invitation email for our upcoming workshop with hero headline, date/time/venue card, 3-item agenda table, and prominent RSVP button. Greet {{Name}}.'],
    ['Newsletter', 'Create a clean monthly community newsletter with a featured highlight block, 2 short update cards in a table layout, and a read-more CTA button.'],
    ['Welcome Email', 'Write a warm welcome email for a new member {{Name}} joining our organization. Include 3 quick next-step bullets and a Get Started button.'],
    ['Announcement', 'Draft a bold, high-contrast announcement email with a short summary box, key dates list, and one primary call-to-action button.'],
    ['Follow-up', 'Write a concise, personal follow-up email thanking {{Name}} for attending our session, with a feedback link button.']
  ];

  const llm = () => window.MailPilotLocalLLM;
  let webGpuAvailable = null;

  function createModal() {
    if (document.getElementById('ai-agent-modal')) return;
    const models = llm()?.MODELS || [];
    const selectedModel = llm()?.getSelectedModelId?.() || '';

    document.body.insertAdjacentHTML('beforeend', `
      <div class="ai-agent-modal" id="ai-agent-modal" role="dialog" aria-modal="true" aria-labelledby="ai-agent-title">
        <div class="ai-agent-dialog">
          <div class="ai-agent-head">
            <h2 id="ai-agent-title"><i class="fa-solid fa-wand-magic-sparkles" style="color:var(--accent)"></i> AI HTML Agent</h2>
            <div style="display:flex;align-items:center;gap:8px">
              <span class="ai-agent-status" id="ai-agent-status">Checking…</span>
              <button type="button" class="icon-btn" id="ai-agent-close" aria-label="Close AI Agent">
                <svg class="mp-icon" aria-hidden="true"><use href="assets/icons.svg#x"/></svg>
              </button>
            </div>
          </div>
          <div class="ai-agent-body">
            <div class="ai-engine-card">
              <div class="ai-engine-row">
                <label class="ai-engine-field">
                  <span>Engine</span>
                  <select id="ai-engine-select">
                    <option value="webllm">Local LLM (In-Browser · WebGPU)</option>
                    <option value="template">Instant Template Agent (No download)</option>
                  </select>
                </label>
                <label class="ai-engine-field" id="ai-model-wrap">
                  <span>Model</span>
                  <select id="ai-model-select">
                    ${models.map(m => `<option value="${m.id}"${m.id === selectedModel ? ' selected' : ''}>${m.label}</option>`).join('')}
                  </select>
                </label>
                <button type="button" class="btn btn-outline btn-sm" id="ai-load-model-btn">Load model</button>
              </div>
              <div class="ai-progress-wrap" id="ai-progress-wrap" hidden>
                <div class="ai-progress-bar"><div class="ai-progress-fill" id="ai-progress-fill"></div></div>
                <div class="ai-progress-text" id="ai-progress-text">Preparing…</div>
              </div>
              <p class="ai-engine-note" id="ai-engine-note">
                Runs privately in your browser using WebGPU. No API key needed — weights cache locally after the first download.
              </p>
            </div>
            <div>
              <div style="font-size:12px;font-weight:600;color:var(--text2);margin-bottom:6px">Starter prompts</div>
              <div class="ai-chips" id="ai-quick-chips">
                ${QUICK_PROMPTS.map(([label], i) => `<button type="button" class="ai-chip" data-idx="${i}">${label}</button>`).join('')}
              </div>
            </div>
            <div>
              <label for="ai-prompt-input" style="display:block;font-size:13px;font-weight:600;margin-bottom:6px">Describe the HTML email (or edits to your current HTML)</label>
              <textarea id="ai-prompt-input" placeholder="e.g. Write a dark-themed Hackathon 2026 invite with yellow CTA button, 3-row agenda table, and greeting for {{Name}}."></textarea>
            </div>
            <div class="ai-options-row">
              <label>Tone
                <select id="ai-tone-select">
                  <option value="modern clean">Modern Clean</option>
                  <option value="bold dark">Bold Dark</option>
                  <option value="corporate professional">Corporate</option>
                  <option value="minimal friendly">Minimal Friendly</option>
                </select>
              </label>
              <label><input type="checkbox" id="ai-opt-refine"> Refine current HTML</label>
              <label><input type="checkbox" id="ai-opt-signature" checked> Include Org Signature</label>
              <label><input type="checkbox" id="ai-opt-unsub" checked> Keep unsubscribe link</label>
            </div>
            <div class="ai-alert" id="ai-agent-alert" role="status"></div>
          </div>
          <div class="ai-agent-foot">
            <span id="ai-agent-foot-note" style="font-size:12.5px;color:var(--text2)">100% local · Zero API key required</span>
            <div class="ai-agent-actions">
              <button type="button" class="btn btn-outline btn-sm" id="ai-agent-cancel">Cancel</button>
              <button type="button" class="btn btn-primary btn-sm" id="ai-agent-generate">
                <i class="fa-solid fa-wand-magic-sparkles"></i> Generate HTML
              </button>
            </div>
          </div>
        </div>
      </div>
    `);

    const modal = document.getElementById('ai-agent-modal');
    const close = () => modal.classList.remove('open');
    document.getElementById('ai-agent-close').addEventListener('click', close);
    document.getElementById('ai-agent-cancel').addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });

    document.getElementById('ai-quick-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('.ai-chip');
      if (!btn) return;
      const entry = QUICK_PROMPTS[Number(btn.dataset.idx)];
      if (entry) document.getElementById('ai-prompt-input').value = entry[1];
    });

    document.getElementById('ai-engine-select').addEventListener('change', (e) => {
      llm()?.setEnginePreference?.(e.target.value);
      syncEngineUi();
    });

    document.getElementById('ai-model-select').addEventListener('change', (e) => {
      llm()?.setSelectedModelId?.(e.target.value);
      syncEngineUi();
    });

    document.getElementById('ai-load-model-btn').addEventListener('click', handleLoadOrUnload);
    document.getElementById('ai-agent-generate').addEventListener('click', runGeneration);
  }

  function setAlert(msg, isError = false) {
    const el = document.getElementById('ai-agent-alert');
    if (!el) return;
    if (!msg) {
      el.className = 'ai-alert';
      el.textContent = '';
      return;
    }
    el.className = `ai-alert show${isError ? ' err' : ''}`;
    el.textContent = msg;
  }

  function setProgress(pct, text, visible = true) {
    const wrap = document.getElementById('ai-progress-wrap');
    const fill = document.getElementById('ai-progress-fill');
    const label = document.getElementById('ai-progress-text');
    if (!wrap || !fill || !label) return;
    wrap.hidden = !visible;
    const safePct = Math.max(0, Math.min(100, Math.round((pct || 0) * 100)));
    fill.style.width = `${safePct}%`;
    label.textContent = text || `${safePct}%`;
  }

  function syncEngineUi() {
    const engineSel = document.getElementById('ai-engine-select');
    const modelSel = document.getElementById('ai-model-select');
    const modelWrap = document.getElementById('ai-model-wrap');
    const loadBtn = document.getElementById('ai-load-model-btn');
    const note = document.getElementById('ai-engine-note');
    const badge = document.getElementById('ai-agent-status');
    const footNote = document.getElementById('ai-agent-foot-note');
    if (!engineSel || !badge) return;

    const useLocalLlm = engineSel.value === 'webllm';
    if (modelWrap) modelWrap.hidden = !useLocalLlm;
    if (loadBtn) loadBtn.hidden = !useLocalLlm;

    if (!useLocalLlm) {
      badge.textContent = 'Ready · Template Agent';
      badge.className = 'ai-agent-status ready';
      if (note) note.textContent = 'Instant, zero-download responsive HTML generator. Great for quick templates and older devices.';
      if (footNote) footNote.textContent = 'Built-in Template Agent · Free, instant, no API key';
      setProgress(0, '', false);
      return;
    }

    const loadedId = llm()?.getLoadedModelId?.() || '';
    const selectedId = modelSel?.value || llm()?.getSelectedModelId?.();
    const meta = llm()?.getModelMeta?.(selectedId);
    const isThisLoaded = Boolean(loadedId && loadedId === selectedId);

    if (webGpuAvailable === false) {
      badge.textContent = 'WebGPU unavailable · Fallback';
      badge.className = 'ai-agent-status missing';
      if (loadBtn) {
        loadBtn.disabled = true;
        loadBtn.textContent = 'Unsupported';
      }
      if (note) note.textContent = 'This browser does not expose WebGPU. Generating will automatically use the built-in Template Agent.';
      if (footNote) footNote.textContent = 'Auto-fallback to Template Agent · No API key needed';
      return;
    }

    if (loadBtn) {
      loadBtn.disabled = false;
      loadBtn.textContent = isThisLoaded ? 'Unload' : 'Load model';
    }

    if (isThisLoaded) {
      badge.textContent = `Local LLM · ${meta.short}`;
      badge.className = 'ai-agent-status ready';
      if (note) note.textContent = `${meta.short} is loaded in your browser GPU memory and also powers Subject ideas & Ask Pilot.`;
      if (footNote) footNote.textContent = `Running ${meta.short} locally in browser · 100% private`;
    } else {
      badge.textContent = webGpuAvailable === null ? 'Checking WebGPU…' : `Ready to load · ${meta.short}`;
      badge.className = 'ai-agent-status';
      if (note) note.textContent = `Click "Load model" (or "Generate HTML") to download ${meta.short} (~${meta.approxMB} MB) once into browser cache. No API key needed.`;
      if (footNote) footNote.textContent = 'In-browser Local LLM (WebGPU) · Zero API key or server cost';
    }
  }

  async function refreshStatus() {
    const engineSel = document.getElementById('ai-engine-select');
    if (engineSel && llm()) {
      engineSel.value = llm().getEnginePreference();
    }
    syncEngineUi();

    if (llm()) {
      webGpuAvailable = await llm().isWebGPUSupported();
      if (!webGpuAvailable && engineSel && engineSel.value === 'webllm') {
        engineSel.value = 'template';
      }
      syncEngineUi();
    }
  }

  async function handleLoadOrUnload() {
    if (!llm()) return;
    const modelSel = document.getElementById('ai-model-select');
    const loadBtn = document.getElementById('ai-load-model-btn');
    const genBtn = document.getElementById('ai-agent-generate');
    const selectedId = modelSel?.value || llm().getSelectedModelId();

    if (llm().getLoadedModelId() === selectedId) {
      await llm().unload();
      setProgress(0, '', false);
      setAlert('Local LLM unloaded from GPU memory.');
      syncEngineUi();
      return;
    }

    loadBtn.disabled = true;
    if (genBtn) genBtn.disabled = true;
    setAlert('');
    setProgress(0.02, 'Preparing local model download…', true);
    try {
      await llm().load(selectedId, ({ progress, text }) => setProgress(progress, text, true));
      setProgress(1, `${llm().getModelMeta(selectedId).short} loaded and ready!`, true);
      setAlert(`${llm().getModelMeta(selectedId).short} is ready in your browser. Subject ideas and Ask Pilot can also use it.`);
    } catch (err) {
      setProgress(0, '', false);
      setAlert(err.message || 'Could not load local model.', true);
    } finally {
      if (genBtn) genBtn.disabled = false;
      syncEngineUi();
    }
  }

  function applyGeneratedHtml(html, modelLabel) {
    const codeArea = document.getElementById('code-textarea');
    if (codeArea) codeArea.value = html;
    STATE.codeEdited = true;

    const subjInput = document.getElementById('input-subject');
    if (subjInput && !subjInput.value.trim()) {
      const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
      if (titleMatch) {
        const decoded = new DOMParser().parseFromString(titleMatch[1], 'text/html').body.textContent.trim();
        if (decoded) subjInput.value = decoded;
      }
    }

    const iframe = document.getElementById('email-preview-iframe');
    const member = STATE.members.find(m => m.id === STATE.previewMemberId) || STATE.members.find(m => !m.is_deleted) || null;
    if (iframe && typeof mergeTags === 'function') {
      iframe.srcdoc = mergeTags(html, member);
    } else if (iframe) {
      iframe.srcdoc = html;
    }
    if (subjInput && document.getElementById('preview-subject')) {
      document.getElementById('preview-subject').textContent = typeof mergeTags === 'function' ? mergeTags(subjInput.value, member) : subjInput.value;
    }
    if (typeof saveComposerState === 'function') saveComposerState();
    setAlert(`Generated with ${modelLabel}. Applied to HTML editor and live preview.`);
    if (typeof showToast === 'function') showToast(`HTML generated with ${modelLabel}!`);
    document.getElementById('ai-opt-refine').checked = true;
    document.getElementById('ai-agent-modal')?.classList.remove('open');
  }

  async function runTemplateFallback(payload) {
    const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
    const res = await fetch(`${window.API_BASE_URL}/api/ai/generate-html`, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Template generation failed.');
    }
    return data;
  }

  async function runGeneration() {
    const prompt = document.getElementById('ai-prompt-input').value.trim();
    if (!prompt) {
      setAlert('Enter a prompt describing the email HTML you want.', true);
      return;
    }

    const genBtn = document.getElementById('ai-agent-generate');
    const loadBtn = document.getElementById('ai-load-model-btn');
    const prevLabel = genBtn.innerHTML;
    genBtn.disabled = true;
    if (loadBtn) loadBtn.disabled = true;
    genBtn.textContent = 'Generating…';

    try {
      const refine = document.getElementById('ai-opt-refine').checked;
      const includeSignature = document.getElementById('ai-opt-signature').checked;
      const includeUnsubscribe = document.getElementById('ai-opt-unsub').checked;
      const tone = document.getElementById('ai-tone-select').value;
      const engineChoice = document.getElementById('ai-engine-select')?.value || 'webllm';
      const selectedModelId = document.getElementById('ai-model-select')?.value || llm()?.getSelectedModelId();
      const codeArea = document.getElementById('code-textarea');
      const stored = typeof window.loadStoredOrgSettings === 'function' ? window.loadStoredOrgSettings() : {};
      const isDarkOutput = /\b(?:dark|black|night|midnight|obsidian|charcoal|amoled|noir|slate)\b/i.test(`${tone} ${prompt}`);
      const sigHtml = includeSignature && typeof window.buildOrgSignatureHTML === 'function'
        ? window.buildOrgSignatureHTML({
            ...stored,
            signature: document.getElementById('input-signature')?.value || stored.signature,
            orgName: document.getElementById('input-org-name')?.value || stored.orgName,
            orgUrl: document.getElementById('input-org-url')?.value || stored.orgUrl,
            sigEnabled: true
          }, { isDark: isDarkOutput, font: STATE.fontFamily })
        : '';

      const payload = {
        prompt,
        tone,
        currentHtml: refine ? (codeArea?.value || '') : '',
        subject: document.getElementById('input-subject')?.value || '',
        includeSignature,
        signatureHtml: sigHtml,
        includeUnsubscribe,
        orgName: document.getElementById('input-org-name')?.value || stored.orgName || '',
        orgUrl: document.getElementById('input-org-url')?.value || stored.orgUrl || '',
        accentColor: STATE.accentColor || '#ffd641'
      };

      if (engineChoice === 'webllm' && llm() && webGpuAvailable !== false) {
        try {
          setAlert(`Running ${llm().getModelMeta(selectedModelId).short} locally in your browser…`);
          const result = await llm().generateEmailHtml(payload, {
            modelId: selectedModelId,
            onProgress: ({ progress, text }) => setProgress(progress, text, true),
            onToken: (_delta, full) => {
              setProgress(1, `Writing HTML locally… (${full.length.toLocaleString()} chars)`, true);
            }
          });
          applyGeneratedHtml(result.html, result.model);
          return;
        } catch (localErr) {
          console.warn('Local WebLLM failed, falling back to built-in Template Agent:', localErr);
          setProgress(0, '', false);
          setAlert(`Local LLM unavailable (${localErr.message}). Falling back to built-in Template Agent…`);
          const fallback = await runTemplateFallback(payload);
          applyGeneratedHtml(fallback.html, `${fallback.model} (fallback)`);
          return;
        }
      }

      setAlert('Generating responsive HTML with built-in Template Agent…');
      const data = await runTemplateFallback(payload);
      applyGeneratedHtml(data.html, data.model);
    } catch (err) {
      setAlert(`Error: ${err.message}`, true);
    } finally {
      genBtn.disabled = false;
      genBtn.innerHTML = prevLabel;
      syncEngineUi();
    }
  }

  function openAiAgent() {
    createModal();
    setAlert('');
    document.getElementById('ai-agent-modal').classList.add('open');
    refreshStatus();
    document.getElementById('ai-prompt-input')?.focus();
  }

  document.addEventListener('DOMContentLoaded', () => {
    for (const id of ['btn-ai-agent', 'btn-ai-agent-code']) {
      document.getElementById(id)?.addEventListener('click', openAiAgent);
    }
  });

  window.openAiAgent = openAiAgent;
})();
