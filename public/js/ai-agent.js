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
    'Pilot is folding your paper plane…',
    'Choosing the cleanest layout for Gmail & Outlook…',
    'Adding a warm human touch to your message…',
    'Polishing the subject line so people open it…',
    'Checking mobile spacing so it shines on phones…',
    'Tip: Tap or press Space to fly through the clouds!',
    'Almost landed — finishing your button & footer…'
  ];

  const llm = () => window.MailPilotLocalLLM;
  let webGpuAvailable = null;
  let switchToInstant = false;
  let gameRaf = 0;
  let captionTimer = 0;
  let gameRunning = false;
  let captionIdx = 0;
  let gameState = null;

  function resetGame() {
    gameState = {
      planeY: 75,
      vel: 0,
      score: 0,
      best: Number(localStorage.getItem('mp_pilot_game_best') || 0),
      over: false,
      started: false,
      tick: 0,
      clouds: [],
      coins: []
    };
    const scoreEl = document.getElementById('ai-game-score');
    const bestEl = document.getElementById('ai-game-best');
    if (scoreEl) scoreEl.textContent = '0';
    if (bestEl) bestEl.textContent = String(gameState.best);
  }

  function flapPlane() {
    if (!gameState) resetGame();
    if (gameState.over) {
      resetGame();
      gameState.started = true;
      gameState.vel = -4.3;
      return;
    }
    gameState.started = true;
    gameState.vel = -4.3;
  }

  function drawPlane(ctx, x, y, tilt) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.max(-0.45, Math.min(0.55, tilt)));
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-12, -9);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-12, 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#dbeafe';
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-7, 0);
    ctx.lineTo(-12, 9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffd641';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-13, 0);
    ctx.lineTo(-22, 0);
    ctx.stroke();
    ctx.restore();
  }

  function drawGameFrame() {
    const canvas = document.getElementById('ai-game-canvas');
    if (!canvas || !gameRunning) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const g = gameState;

    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#0f2c82');
    sky.addColorStop(0.7, '#2959ed');
    sky.addColorStop(1, '#7ea5ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Subtle moving distant stars/clouds
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 110 - g.tick * 0.6) % (W + 120) + (W + 120)) % (W + 120) - 40;
      const cy = 22 + (i % 3) * 34;
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.arc(cx + 12, cy + 2, 10, 0, Math.PI * 2);
      ctx.fill();
    }

    if (g.started && !g.over) {
      g.tick++;
      g.vel += 0.24;
      g.planeY += g.vel;

      if (g.tick % 78 === 0) {
        const gap = 58;
        const topH = 22 + Math.random() * (H - gap - 44);
        g.clouds.push({ x: W + 20, topH, gap, passed: false });
        g.coins.push({ x: W + 34, y: topH + gap / 2, taken: false });
      }

      for (const c of g.clouds) {
        c.x -= 2.4;
        if (!c.passed && c.x + 28 < 74) {
          c.passed = true;
          g.score++;
        }
        if (74 + 11 > c.x && 74 - 10 < c.x + 26) {
          if (g.planeY - 7 < c.topH || g.planeY + 7 > c.topH + c.gap) {
            g.over = true;
          }
        }
      }
      g.clouds = g.clouds.filter(c => c.x > -40);

      for (const coin of g.coins) {
        coin.x -= 2.4;
        if (!coin.taken && Math.hypot(coin.x - 74, coin.y - g.planeY) < 16) {
          coin.taken = true;
          g.score += 2;
        }
      }
      g.coins = g.coins.filter(c => c.x > -20 && !c.taken);

      if (g.planeY < 8 || g.planeY > H - 8) g.over = true;

      if (g.score > g.best) {
        g.best = g.score;
        localStorage.setItem('mp_pilot_game_best', String(g.best));
      }
      const scoreEl = document.getElementById('ai-game-score');
      const bestEl = document.getElementById('ai-game-best');
      if (scoreEl) scoreEl.textContent = String(g.score);
      if (bestEl) bestEl.textContent = String(g.best);
    } else if (!g.started) {
      g.tick++;
      g.planeY = H / 2 + Math.sin(g.tick * 0.08) * 10;
    }

    // Draw cloud gates
    for (const c of g.clouds) {
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillRect(c.x, 0, 26, c.topH);
      ctx.fillRect(c.x, c.topH + c.gap, 26, H - (c.topH + c.gap));
      ctx.fillStyle = '#dbeafe';
      ctx.fillRect(c.x - 2, c.topH - 8, 30, 8);
      ctx.fillRect(c.x - 2, c.topH + c.gap, 30, 8);
    }

    // Draw golden mail coins
    for (const coin of g.coins) {
      ctx.save();
      ctx.translate(coin.x, coin.y);
      ctx.fillStyle = '#ffd641';
      ctx.fillRect(-7, -5, 14, 10);
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-7, -5);
      ctx.lineTo(0, 1);
      ctx.lineTo(7, -5);
      ctx.stroke();
      ctx.restore();
    }

    drawPlane(ctx, 74, g.planeY, g.vel * 0.08);

    if (!g.started || g.over) {
      ctx.fillStyle = 'rgba(10, 21, 59, 0.42)';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 14px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(g.over ? `Score: ${g.score} — Click or press Space to fly again` : 'Pilot Mail Run · Click or press Space to play!', W / 2, H / 2 + 5);
    }

    gameRaf = requestAnimationFrame(drawGameFrame);
  }

  function startLounge() {
    const lounge = document.getElementById('ai-lounge');
    if (lounge) lounge.hidden = false;
    if (!gameRunning) {
      gameRunning = true;
      resetGame();
      drawGameFrame();
    }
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
      }, 2600);
    }
  }

  function stopLounge() {
    gameRunning = false;
    if (gameRaf) { cancelAnimationFrame(gameRaf); gameRaf = 0; }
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
                    <span class="ai-caption" id="ai-caption">Pilot is folding your paper plane…</span>
                    <span class="ai-game-meta">Score: <b id="ai-game-score">0</b> &middot; Best: <b id="ai-game-best">0</b></span>
                  </div>
                  <canvas class="ai-game-canvas" id="ai-game-canvas" width="560" height="150" aria-label="Pilot Mail Run mini-game"></canvas>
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
      if ((e.code === 'Space' || e.key === 'ArrowUp') && gameRunning && modal.classList.contains('open')) {
        const tag = document.activeElement?.tagName;
        if (tag !== 'TEXTAREA' && tag !== 'INPUT' && tag !== 'SELECT') {
          e.preventDefault();
          flapPlane();
        }
      }
    });
    document.getElementById('ai-game-canvas')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      flapPlane();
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
      iframe.srcdoc = mergeTags(html, member);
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
        subject: refine ? (document.getElementById('input-subject')?.value || '') : '',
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
