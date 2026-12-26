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
  let switchToInstant = false;

  function createModal() {
    if (document.getElementById('ai-agent-modal')) return;
    const models = llm()?.MODELS || [];
    const selectedModel = llm()?.getSelectedModelId?.() || '';

    document.body.insertAdjacentHTML('beforeend', `
      <div class="ai-agent-modal" id="ai-agent-modal" role="dialog" aria-modal="true" aria-labelledby="ai-agent-title">
        <div class="ai-agent-dialog">
          <div class="ai-agent-head">
            <h2 id="ai-agent-title"><i class="fa-solid fa-wand-magic-sparkles" style="color:var(--accent)"></i> Pilot AI Writer</h2>
            <div style="display:flex;align-items:center;gap:8px">
              <span class="ai-agent-status" id="ai-agent-status">Checking…</span>
              <button type="button" class="icon-btn" id="ai-agent-close" aria-label="Close AI Writer">
                <svg class="mp-icon" aria-hidden="true"><use href="assets/icons.svg#x"/></svg>
              </button>
            </div>
          </div>
          <div class="ai-agent-body">
            <div class="ai-engine-card">
              <div class="ai-engine-row">
                <label class="ai-engine-field">
                  <span>Mode</span>
                  <select id="ai-engine-select">
                    <option value="template">Instant Templates (Recommended · Fastest)</option>
                    <option value="webllm">Smart AI (On-device · Slower first download)</option>
                  </select>
                </label>
                <label class="ai-engine-field" id="ai-model-wrap">
                  <span>Speed</span>
                  <select id="ai-model-select">
                    ${models.map(m => `<option value="${m.id}"${m.id === selectedModel ? ' selected' : ''}>${m.label}</option>`).join('')}
                  </select>
                </label>
                <button type="button" class="btn btn-outline btn-sm" id="ai-load-model-btn">Download AI</button>
              </div>
              <div class="ai-progress-wrap" id="ai-progress-wrap" hidden>
                <div class="ai-progress-bar"><div class="ai-progress-fill" id="ai-progress-fill"></div></div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                  <div class="ai-progress-text" id="ai-progress-text">Preparing…</div>
                  <button type="button" class="btn btn-outline btn-sm" id="ai-use-instant-now" style="padding:3px 9px;font-size:11.5px;flex:0 0 auto">Use Instant instead</button>
                </div>
              </div>
              <p class="ai-engine-note" id="ai-engine-note">
                Runs privately on your device. Downloads once for fast reuse.
              </p>
            </div>
            <div>
              <div style="font-size:12px;font-weight:600;color:var(--text2);margin-bottom:6px">Starter ideas</div>
              <div class="ai-chips" id="ai-quick-chips">
                ${QUICK_PROMPTS.map(([label], i) => `<button type="button" class="ai-chip" data-idx="${i}">${label}</button>`).join('')}
              </div>
            </div>
            <div>
              <label for="ai-prompt-input" style="display:block;font-size:13px;font-weight:600;margin-bottom:6px">Describe the email you want (or changes to make)</label>
              <textarea id="ai-prompt-input" placeholder="e.g. Write a dark-themed birthday invite for a friend with RSVP button and greeting for {{Name}}."></textarea>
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
              <label><input type="checkbox" id="ai-opt-refine"> Update current email</label>
              <label><input type="checkbox" id="ai-opt-signature" checked> Include signature</label>
              <label><input type="checkbox" id="ai-opt-unsub" checked> Keep unsubscribe link</label>
            </div>
            <div class="ai-alert" id="ai-agent-alert" role="status"></div>
          </div>
          <div class="ai-agent-foot">
            <span id="ai-agent-foot-note" style="font-size:12.5px;color:var(--text2)">Private &amp; free — powered by MailPilot</span>
            <div class="ai-agent-actions">
              <button type="button" class="btn btn-outline btn-sm" id="ai-agent-cancel">Cancel</button>
              <button type="button" class="btn btn-primary btn-sm" id="ai-agent-generate">
                <i class="fa-solid fa-wand-magic-sparkles"></i> Write email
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
    document.getElementById('ai-use-instant-now').addEventListener('click', () => {
      switchToInstant = true;
      const engineSel = document.getElementById('ai-engine-select');
      if (engineSel) engineSel.value = 'template';
      llm()?.setEnginePreference?.('template');
      setAlert('Switching to Instant Templates for a fast reply…');
    });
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
      badge.textContent = 'Ready · Instant Templates';
      badge.className = 'ai-agent-status ready';
      if (note) note.textContent = 'Instant email designs with no download required. Great for quick drafts on any device.';
      if (footNote) footNote.textContent = 'Instant Templates — free & private';
      setProgress(0, '', false);
      return;
    }

    const loadedId = llm()?.getLoadedModelId?.() || '';
    const selectedId = modelSel?.value || llm()?.getSelectedModelId?.();
    const meta = llm()?.getModelMeta?.(selectedId);
    const isThisLoaded = Boolean(loadedId && loadedId === selectedId);

    if (webGpuAvailable === false) {
      badge.textContent = 'Using Instant Templates';
      badge.className = 'ai-agent-status missing';
      if (loadBtn) {
        loadBtn.disabled = true;
        loadBtn.textContent = 'Unavailable';
      }
      if (note) note.textContent = 'Smart AI is not supported on this device. Writing will automatically use Instant Templates.';
      if (footNote) footNote.textContent = 'Automatic Instant Templates — free & private';
      return;
    }

    if (loadBtn) {
      loadBtn.disabled = false;
      loadBtn.textContent = isThisLoaded ? 'Clear' : 'Download AI';
    }

    if (isThisLoaded) {
      badge.textContent = `Ready · ${meta.short}`;
      badge.className = 'ai-agent-status ready';
      if (note) note.textContent = `${meta.short} is ready on your device and also powers Subject ideas & Ask Pilot.`;
      if (footNote) footNote.textContent = `Private on-device writing — ${meta.short}`;
    } else {
      badge.textContent = webGpuAvailable === null ? 'Checking…' : `Not downloaded · ${meta.short}`;
      badge.className = 'ai-agent-status';
      if (note) note.textContent = `Click "Download AI" (or "Write email") to save ${meta.short} (~${meta.approxMB} MB) once on your device. Future uses are instant.`;
      if (footNote) footNote.textContent = 'Private & free — powered by MailPilot';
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
      setAlert('Smart AI cleared from memory.');
      syncEngineUi();
      return;
    }

    loadBtn.disabled = true;
    if (genBtn) genBtn.disabled = true;
    setAlert('');
    setProgress(0.02, 'Preparing Smart AI…', true);
    try {
      await llm().load(selectedId, ({ progress, text }) => setProgress(progress, text, true));
      setProgress(1, `${llm().getModelMeta(selectedId).short} is ready!`, true);
      setAlert(`${llm().getModelMeta(selectedId).short} is ready on your device. Subject ideas and Ask Pilot can also use it.`);
    } catch (err) {
      setProgress(0, '', false);
      setAlert(err.message || 'Could not start Smart AI.', true);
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
    const isGenericSubject = !subjInput?.value?.trim() || /^update from\b|^new campaign\b|^untitled\b/i.test(subjInput.value.trim());
    if (subjInput && (isGenericSubject || !document.getElementById('ai-opt-refine')?.checked)) {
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
    setAlert(`Written with ${modelLabel}. Applied to your email preview.`);
    if (typeof showToast === 'function') showToast('Email written and applied!');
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
      setAlert('Describe the email you want to write.', true);
      return;
    }

    const genBtn = document.getElementById('ai-agent-generate');
    const loadBtn = document.getElementById('ai-load-model-btn');
    const prevLabel = genBtn.innerHTML;
    genBtn.disabled = true;
    if (loadBtn) loadBtn.disabled = true;
    genBtn.textContent = 'Writing…';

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
        switchToInstant = false;
        try {
          setAlert(`Writing with ${llm().getModelMeta(selectedModelId).short}…`);
          const result = await llm().generateEmailHtml(payload, {
            modelId: selectedModelId,
            onProgress: ({ progress, text }) => {
              if (switchToInstant) throw new Error('Switched to Instant Templates');
              setProgress(progress, text, true);
            },
            onToken: (_delta, full) => {
              if (switchToInstant) throw new Error('Switched to Instant Templates');
              setProgress(1, `Writing your email… (${full.length.toLocaleString()} characters)`, true);
            }
          });
          applyGeneratedHtml(result.html, result.model);
          return;
        } catch (localErr) {
          console.warn('Smart AI skipped or failed, using Instant Templates:', localErr);
          setProgress(0, '', false);
          setAlert(switchToInstant
            ? 'Finished with Instant Templates.'
            : 'Smart AI is taking too long or unavailable — finishing with Instant Templates…');
          const fallback = await runTemplateFallback(payload);
          applyGeneratedHtml(fallback.html, 'Instant Templates');
          return;
        }
      }

      setAlert('Writing with Instant Templates…');
      const data = await runTemplateFallback(payload);
      applyGeneratedHtml(data.html, 'Instant Templates');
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
