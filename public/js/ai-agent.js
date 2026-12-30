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

  const CAPTIONS = [
    'Pilot is warming up the engines…',
    'Testing subject lines for higher open rates…',
    'Polishing layout so it looks sharp on phones…',
    'Checking spacing for Gmail, Outlook & Apple Mail…',
    'Tip: Pick a Vibe or test your inbox IQ below while you wait!',
    'Finalizing button contrast & footer details…'
  ];

  const VIBES = [
    { name: 'Royal Blue', accent: '#2959ed', bg: '#ffffff', text: '#141926' },
    { name: 'Midnight Gold', accent: '#ffd641', bg: '#11141c', text: '#f5f5f5' },
    { name: 'Emerald Mint', accent: '#10b981', bg: '#f4fbf8', text: '#0f2920' },
    { name: 'Rose Velvet', accent: '#e11d48', bg: '#1a1116', text: '#fdf2f4' },
    { name: 'Sunset Coral', accent: '#ea580c', bg: '#fff8f3', text: '#2a1810' },
    { name: 'Clean Slate', accent: '#4f46e5', bg: '#f7f8fc', text: '#181b25' }
  ];

  const QUIZ = [
    {
      q: 'Which subject line gets more opens?',
      a: '{{Name}}, your invite is inside',
      b: 'NEWSLETTER ISSUE #14 — PLEASE READ NOW!!!',
      win: 'a',
      why: 'Personal, short, and calm beats all-caps spam words every time.'
    },
    {
      q: 'Best length for a mobile email subject?',
      a: '30–50 characters',
      b: '90–120 characters',
      win: 'a',
      why: 'Mobile inboxes cut off long subjects before readers see the point.'
    },
    {
      q: 'Best way to boost button clicks?',
      a: 'One clear primary button',
      b: 'Five different buttons stacked together',
      win: 'a',
      why: 'Too many choices freeze readers — one strong action wins clicks.'
    },
    {
      q: 'When should you send a test email?',
      a: 'Always before every broadcast',
      b: 'Only if there is an error later',
      win: 'a',
      why: 'A 10-second test catches broken links and spacing issues instantly.'
    },
    {
      q: 'Best way to keep emails out of Spam?',
      a: 'Include a clear unsubscribe link',
      b: 'Hide the unsubscribe link',
      win: 'a',
      why: 'Easy unsubscribes protect your sender score and inbox placement.'
    }
  ];

  const llm = () => window.MailPilotLocalLLM;
  let webGpuAvailable = null;
  let switchToInstant = false;
  let captionTimer = 0;
  let captionIdx = 0;
  let loungeActive = false;
  let loungeTab = 'quiz';
  let quizIdx = 0;
  let quizScore = 0;
  let quizAnswered = false;
  let selectedVibe = VIBES[0];

  function renderLoungeTab() {
    const body = document.getElementById('ai-lounge-body');
    if (!body) return;

    document.querySelectorAll('.lounge-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === loungeTab);
    });

    if (loungeTab === 'quiz') {
      const item = QUIZ[quizIdx % QUIZ.length];
      body.innerHTML = `
        <div class="lounge-quiz-q">${item.q}</div>
        <div class="lounge-quiz-opts">
          <button type="button" class="lounge-opt" data-pick="a">${item.a}</button>
          <button type="button" class="lounge-opt" data-pick="b">${item.b}</button>
        </div>
        <div class="lounge-quiz-foot">
          <span id="lounge-quiz-msg">Inbox IQ score: <b>${quizScore}/${QUIZ.length}</b></span>
          <button type="button" class="lounge-next" id="lounge-quiz-next" hidden>Next →</button>
        </div>`;
      body.querySelectorAll('.lounge-opt').forEach(opt => {
        opt.addEventListener('click', () => {
          if (quizAnswered) return;
          quizAnswered = true;
          const ok = opt.dataset.pick === item.win;
          if (ok) quizScore++;
          opt.classList.add(ok ? 'correct' : 'wrong');
          const right = body.querySelector(`.lounge-opt[data-pick="${item.win}"]`);
          if (right) right.classList.add('correct');
          const msg = document.getElementById('lounge-quiz-msg');
          if (msg) msg.innerHTML = `${ok ? '<b>Spot on!</b>' : '<b>Good try!</b>'} ${item.why} (${quizScore}/${QUIZ.length})`;
          const next = document.getElementById('lounge-quiz-next');
          if (next) next.hidden = false;
        });
      });
      document.getElementById('lounge-quiz-next')?.addEventListener('click', () => {
        quizAnswered = false;
        quizIdx = (quizIdx + 1) % QUIZ.length;
        if (quizIdx === 0) quizScore = 0;
        renderLoungeTab();
      });
      return;
    }

    if (loungeTab === 'vibe') {
      body.innerHTML = `
        <div class="lounge-vibes">
          ${VIBES.map((v, i) => `
            <button type="button" class="lounge-vibe${selectedVibe.name === v.name ? ' active' : ''}" data-vibe="${i}">
              <span class="vibe-swatch" style="background:${v.bg};border-color:${v.accent}">
                <i style="background:${v.accent}"></i>
                <em style="background:${v.text}"></em>
              </span>
              <span>${v.name}</span>
            </button>`).join('')}
        </div>
        <div class="lounge-vibe-tip">Tap any palette to apply it as your email’s accent color.</div>`;
      body.querySelectorAll('.lounge-vibe').forEach(btn => {
        btn.addEventListener('click', () => {
          const vibe = VIBES[Number(btn.dataset.vibe)];
          if (!vibe) return;
          selectedVibe = vibe;
          STATE.accentColor = vibe.accent;
          const colorInput = document.getElementById('input-accent-color');
          if (colorInput) colorInput.value = vibe.accent;
          renderLoungeTab();
          if (typeof showToast === 'function') showToast(`${vibe.name} vibe selected!`);
        });
      });
      return;
    }

    // Checklist / Flight Tracker tab
    const rawPrompt = (document.getElementById('ai-prompt-input')?.value || '').trim();
    const shortTopic = rawPrompt ? rawPrompt.slice(0, 44) + (rawPrompt.length > 44 ? '…' : '') : 'Your email draft';
    body.innerHTML = `
      <div class="lounge-inbox">
        <div class="lounge-inbox-row">
          <span class="lounge-dot"></span>
          <div>
            <strong>${(document.getElementById('input-org-name')?.value || 'MailPilot').replace(/</g, '&lt;')}</strong>
            <small>${shortTopic.replace(/</g, '&lt;')}</small>
          </div>
          <span class="lounge-time">Now</span>
        </div>
        <div class="lounge-steps">
          <span class="done">✓ Prompt read</span>
          <span class="active">● Writing copy</span>
          <span>○ Styling layout</span>
          <span>○ Ready to send</span>
        </div>
      </div>`;
  }

  function startLounge() {
    const lounge = document.getElementById('ai-lounge');
    if (lounge) lounge.hidden = false;
    if (loungeActive) return;
    loungeActive = true;
    renderLoungeTab();
    if (!captionTimer) {
      const capEl = document.getElementById('ai-caption');
      if (capEl) capEl.textContent = CAPTIONS[captionIdx % CAPTIONS.length];
      captionTimer = setInterval(() => {
        const el = document.getElementById('ai-caption');
        if (!el) return;
        captionIdx = (captionIdx + 1) % CAPTIONS.length;
        el.classList.add('fade');
        setTimeout(() => {
          el.textContent = CAPTIONS[captionIdx];
          el.classList.remove('fade');
        }, 200);
      }, 2800);
    }
  }

  function stopLounge() {
    loungeActive = false;
    if (captionTimer) { clearInterval(captionTimer); captionTimer = 0; }
    const lounge = document.getElementById('ai-lounge');
    if (lounge) lounge.hidden = true;
  }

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
                <div class="ai-lounge" id="ai-lounge" hidden>
                  <div class="ai-lounge-head">
                    <span class="ai-caption" id="ai-caption">Pilot is warming up the engines…</span>
                    <div class="lounge-tabs" role="tablist">
                      <button type="button" class="lounge-tab active" data-tab="quiz">Inbox IQ</button>
                      <button type="button" class="lounge-tab" data-tab="vibe">Vibe</button>
                      <button type="button" class="lounge-tab" data-tab="flight">Preview</button>
                    </div>
                  </div>
                  <div id="ai-lounge-body"></div>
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
              <label for="ai-prompt-input" style="display:block;font-size:13px;font-weight:600;margin-bottom:6px">What should this email say?</label>
              <textarea id="ai-prompt-input" placeholder="e.g. Write a wedding invitation with a warm tone, or a product launch update for members."></textarea>
            </div>
            <div class="ai-details-card">
              <div class="ai-details-head">
                <span>Brand, button &amp; details</span>
                <small>Auto-saved to your email</small>
              </div>
              <div class="ai-details-grid">
                <label class="ai-engine-field">
                  <span>Organization / Sender name</span>
                  <input type="text" id="ai-org-name" placeholder="e.g. Ascent Circle">
                </label>
                <label class="ai-engine-field">
                  <span>Website URL</span>
                  <input type="url" id="ai-org-url" placeholder="https://yourwebsite.com">
                </label>
              </div>
              <div class="ai-details-grid" id="ai-cta-row">
                <label class="ai-engine-field">
                  <span>Button text (optional)</span>
                  <input type="text" id="ai-btn-text" placeholder="Auto (e.g. RSVP Now)">
                </label>
                <label class="ai-engine-field">
                  <span>Button link (URL)</span>
                  <input type="url" id="ai-btn-url" placeholder="https://yourlink.com">
                </label>
              </div>
              <div class="ai-details-grid ai-details-3" id="ai-event-row" hidden>
                <label class="ai-engine-field">
                  <span>Date</span>
                  <input type="text" id="ai-event-date" placeholder="e.g. Sun, 14 Feb">
                </label>
                <label class="ai-engine-field">
                  <span>Time</span>
                  <input type="text" id="ai-event-time" placeholder="e.g. 6:00 PM">
                </label>
                <label class="ai-engine-field">
                  <span>Venue / Location</span>
                  <input type="text" id="ai-event-loc" placeholder="e.g. City Hall">
                </label>
              </div>
              <div class="ai-options-row ai-include-row">
                <label>Tone
                  <select id="ai-tone-select">
                    <option value="modern clean">Modern Clean</option>
                    <option value="bold dark">Bold Dark</option>
                    <option value="corporate professional">Corporate</option>
                    <option value="minimal friendly">Minimal Friendly</option>
                  </select>
                </label>
                <label><input type="checkbox" id="ai-opt-cta" checked> Button</label>
                <label><input type="checkbox" id="ai-opt-event"> Event details</label>
                <label><input type="checkbox" id="ai-opt-signature" checked> Signature</label>
                <label><input type="checkbox" id="ai-opt-unsub" checked> Unsubscribe</label>
                <label><input type="checkbox" id="ai-opt-refine"> Update current</label>
              </div>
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
    const close = () => {
      switchToInstant = true;
      llm()?.interrupt?.();
      stopLounge();
      modal.classList.remove('open');
    };
    document.getElementById('ai-agent-close').addEventListener('click', close);
    document.getElementById('ai-agent-cancel').addEventListener('click', close);
    modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });
    modal.querySelectorAll('.lounge-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        loungeTab = tab.dataset.tab;
        renderLoungeTab();
      });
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

    document.getElementById('ai-opt-cta')?.addEventListener('change', (e) => {
      const row = document.getElementById('ai-cta-row');
      if (row) row.hidden = !e.target.checked;
    });
    document.getElementById('ai-opt-event')?.addEventListener('change', (e) => {
      const row = document.getElementById('ai-event-row');
      if (row) row.hidden = !e.target.checked;
    });
    document.getElementById('ai-load-model-btn').addEventListener('click', handleLoadOrUnload);
    document.getElementById('ai-use-instant-now').addEventListener('click', () => {
      switchToInstant = true;
      llm()?.interrupt?.();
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
    if (visible) startLounge();
    else stopLounge();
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

  function extractContentFromHtml(html) {
    try {
      const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
      const subject = (doc.querySelector('title')?.textContent || '').trim();
      const headline = (doc.querySelector('h1, h2')?.textContent || '').trim();
      const paragraphs = [...doc.querySelectorAll('p')]
        .map(p => p.textContent.replace(/\s+/g, ' ').trim())
        .filter(t => t && !/^hi\s+/i.test(t) && !/^sent to\s+/i.test(t) && !/unsubscribe/i.test(t) && t.length > 20);
      const body = paragraphs[0] || '';
      const cta = (doc.querySelector('td a[target="_blank"]')?.textContent || '').trim();
      return { subject, headline, body, cta };
    } catch {
      return {};
    }
  }

  function setInputVal(id, value) {
    const el = document.getElementById(id);
    if (!el || value === undefined || value === null || String(value).trim() === '') return;
    el.value = String(value).trim();
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function applyGeneratedHtml(html, modelLabel, copy = null) {
    const codeArea = document.getElementById('code-textarea');
    if (codeArea) codeArea.value = html;

    const extracted = extractContentFromHtml(html);
    const nextSubject = (copy?.subject || extracted.subject || '').trim();
    const nextHeadline = (copy?.headline || extracted.headline || '').trim();
    const nextBody = (copy?.body || extracted.body || '').trim();
    const nextCta = (copy?.cta || extracted.cta || '').trim();

    // Always sync Subject Line AND Write-tab email content fields with the generated email
    if (nextSubject) setInputVal('input-subject', nextSubject);
    if (nextHeadline) setInputVal('input-title', nextHeadline);
    if (nextBody) setInputVal('input-body', nextBody);
    if (nextCta) setInputVal('input-btn-text', nextCta);
    if (copy?.date) setInputVal('input-event-date', copy.date);
    if (copy?.time) setInputVal('input-event-time', copy.time);
    if (copy?.venue) setInputVal('input-event-location', copy.venue);

    // Keep custom HTML active (after input events so listeners don't overwrite generated design)
    STATE.codeEdited = true;

    const subjInput = document.getElementById('input-subject');
    const iframe = document.getElementById('email-preview-iframe');
    const member = STATE.members.find(m => m.id === STATE.previewMemberId) || STATE.members.find(m => !m.is_deleted) || null;
    if (iframe && typeof mergeTags === 'function') {
      iframe.srcdoc = mergeTags(html, member, true, true);
    } else if (iframe) {
      iframe.srcdoc = html;
    }
    if (subjInput && document.getElementById('preview-subject')) {
      document.getElementById('preview-subject').textContent = typeof mergeTags === 'function' ? mergeTags(subjInput.value, member) : subjInput.value;
    }
    if (typeof saveComposerState === 'function') saveComposerState();
    setAlert(`Written with ${modelLabel}. Subject and email content updated.`);
    stopLounge();
    if (typeof showToast === 'function') showToast('Subject & email content applied!');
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
      const includeButton = document.getElementById('ai-opt-cta')?.checked !== false;
      const includeEventDetails = Boolean(document.getElementById('ai-opt-event')?.checked);
      const includeSignature = document.getElementById('ai-opt-signature').checked;
      const includeUnsubscribe = document.getElementById('ai-opt-unsub').checked;
      const tone = document.getElementById('ai-tone-select').value;
      const engineChoice = document.getElementById('ai-engine-select')?.value || 'webllm';
      const selectedModelId = document.getElementById('ai-model-select')?.value || llm()?.getSelectedModelId();
      const codeArea = document.getElementById('code-textarea');
      const stored = typeof window.loadStoredOrgSettings === 'function' ? window.loadStoredOrgSettings() : {};
      const userOrgName = (document.getElementById('ai-org-name')?.value || document.getElementById('input-org-name')?.value || stored.orgName || stored.fromName || stored.sigName || '').trim();
      const userOrgUrl = (document.getElementById('ai-org-url')?.value || document.getElementById('input-org-url')?.value || stored.orgUrl || stored.sigWebsite || 'https://www.mailpilot.cv').trim();
      const buttonText = (document.getElementById('ai-btn-text')?.value || '').trim();
      const buttonUrl = (document.getElementById('ai-btn-url')?.value || document.getElementById('input-btn-url')?.value || userOrgUrl).trim();
      const eventDate = (document.getElementById('ai-event-date')?.value || '').trim();
      const eventTime = (document.getElementById('ai-event-time')?.value || '').trim();
      const eventLocation = (document.getElementById('ai-event-loc')?.value || '').trim();

      // Sync details back to Composer fields immediately so everything stays consistent
      if (userOrgName) setInputVal('input-org-name', userOrgName);
      if (userOrgUrl) setInputVal('input-org-url', userOrgUrl);
      if (buttonUrl) setInputVal('input-btn-url', buttonUrl);
      if (buttonText) setInputVal('input-btn-text', buttonText);
      if (eventDate) setInputVal('input-event-date', eventDate);
      if (eventTime) setInputVal('input-event-time', eventTime);
      if (eventLocation) setInputVal('input-event-location', eventLocation);

      const isDarkOutput = /\b(?:dark|black|night|midnight|obsidian|charcoal|amoled|noir|slate)\b/i.test(`${tone} ${prompt}`) &&
        !/\blight\s+theme/i.test(prompt);
      const sigHtml = includeSignature && typeof window.buildOrgSignatureHTML === 'function'
        ? window.buildOrgSignatureHTML({
            ...stored,
            signature: document.getElementById('input-signature')?.value || stored.signature,
            orgName: userOrgName || stored.orgName,
            orgUrl: userOrgUrl || stored.orgUrl,
            sigEnabled: true
          }, { isDark: isDarkOutput, font: STATE.fontFamily })
        : '';

      const payload = {
        prompt,
        tone,
        currentHtml: refine ? (codeArea?.value || '') : '',
        subject: refine ? (document.getElementById('input-subject')?.value || '') : '',
        includeSignature,
        signatureHtml: sigHtml,
        includeUnsubscribe,
        includeButton,
        buttonText,
        buttonUrl,
        includeEventDetails,
        eventDate,
        eventTime,
        eventLocation,
        orgName: userOrgName || 'MailPilot',
        orgUrl: userOrgUrl,
        accentColor: STATE.accentColor || '#2959ed'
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
              const pct = Math.min(0.95, 0.25 + full.length / 650);
              setProgress(pct, 'Writing your email copy…', true);
            }
          });
          applyGeneratedHtml(result.html, result.model, result.copy || null);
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

  function prefillDetailsFromComposer() {
    const stored = typeof window.loadStoredOrgSettings === 'function' ? window.loadStoredOrgSettings() : {};
    const fill = (id, val) => {
      const el = document.getElementById(id);
      if (el && !el.value.trim() && val) el.value = String(val).trim();
    };
    const rawOrg = document.getElementById('input-org-name')?.value || stored.orgName || stored.fromName || stored.sigName || '';
    const cleanOrg = /^your organization$/i.test(rawOrg.trim()) ? (stored.fromName || stored.sigName || '') : rawOrg;
    fill('ai-org-name', cleanOrg);
    fill('ai-org-url', document.getElementById('input-org-url')?.value || stored.orgUrl || stored.sigWebsite || '');
    fill('ai-btn-url', document.getElementById('input-btn-url')?.value || stored.orgUrl || stored.sigWebsite || '');
    fill('ai-event-date', document.getElementById('input-event-date')?.value || '');
    fill('ai-event-time', document.getElementById('input-event-time')?.value || '');
    fill('ai-event-loc', document.getElementById('input-event-location')?.value || '');
  }

  async function openAiAgent() {
    try {
      const sub = await workspaceRequest('/api/subscription');
      const pid = String(sub?.current?.plan || 'free').toLowerCase();
      const unlocked = ['campaigns', 'unlimited-month', 'unlimited-year', 'pro', 'premium', 'business', 'enterprise'].includes(pid);
      if (!unlocked) {
        const go = typeof window.mpConfirm === 'function'
          ? await window.mpConfirm({
              title: '🔒 AI Writer is locked',
              message: 'AI email generation is included in Campaign tools (₹449 / 30 days) and Unlimited plans. Upgrade to unlock AI Writer.',
              confirmText: 'View plans',
              cancelText: 'Close'
            })
          : false;
        if (go) location.href = 'plans.html';
        return;
      }
    } catch { /* fall through to modal; server still enforces 403 */ }
    createModal();
    setAlert('');
    prefillDetailsFromComposer();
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
