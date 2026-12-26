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
    'Pilot is warming up the engine…',
    'Choosing the cleanest layout for Gmail & Outlook…',
    'Adding a warm human touch to your message…',
    'Polishing the subject line so people open it…',
    'Tip: Tap LAND NOW or press Space before the plane flies away!',
    'Checking mobile spacing so it shines on phones…',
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

  function loadBestScore() { return Number(localStorage.getItem('mp_aviator_best') || 0); }
  function loadBestMult() { return Number(localStorage.getItem('mp_aviator_best_mult') || 1); }

  function sampleCrashMultiplier() {
    // Fun fair distribution: mostly 1.2x–4x with occasional thrilling 5x–12x flights
    const r = Math.random();
    if (r < 0.08) return 1 + Math.random() * 0.25;
    const raw = 0.94 / (1 - Math.random() * 0.92);
    return Math.min(18, Math.max(1.12, Number(raw.toFixed(2))));
  }

  function renderHistory() {
    const strip = document.getElementById('ai-aviator-history');
    if (!strip || !gameState) return;
    if (!gameState.history.length) {
      strip.innerHTML = '<span class="avi-hist avi-low">Ready for takeoff</span>';
      return;
    }
    strip.innerHTML = gameState.history.slice(0, 6).map(v => {
      const cls = v >= 3.5 ? 'avi-gold' : v >= 1.8 ? 'avi-blue' : 'avi-low';
      return `<span class="avi-hist ${cls}">${v.toFixed(2)}x</span>`;
    }).join('');
  }

  function syncGameHud() {
    const g = gameState;
    if (!g) return;
    const scoreEl = document.getElementById('ai-game-score');
    const bestEl = document.getElementById('ai-game-best');
    const btn = document.getElementById('ai-aviator-btn');
    if (scoreEl) scoreEl.textContent = String(g.score);
    if (bestEl) bestEl.textContent = `${g.bestMult.toFixed(2)}x`;
    if (!btn) return;
    if (g.phase === 'flying') {
      const pts = Math.round(100 * g.mult);
      btn.textContent = `LAND NOW (+${pts} pts)`;
      btn.className = 'btn btn-sm avi-btn avi-btn-land';
    } else if (g.phase === 'landed') {
      btn.textContent = `FLY AGAIN (Streak ${g.streak})`;
      btn.className = 'btn btn-sm avi-btn avi-btn-go';
    } else if (g.phase === 'crashed') {
      btn.textContent = 'FLY AGAIN';
      btn.className = 'btn btn-sm avi-btn avi-btn-go';
    } else {
      btn.textContent = 'TAKE OFF';
      btn.className = 'btn btn-sm avi-btn avi-btn-go';
    }
  }

  function resetGame() {
    let savedHistory = [];
    try { savedHistory = JSON.parse(localStorage.getItem('mp_aviator_hist') || '[]').slice(0, 6); } catch {}
    gameState = {
      phase: 'idle', // idle | flying | landed | crashed
      mult: 1.0,
      crashAt: 2.5,
      elapsed: 0,
      lastTs: 0,
      score: 0,
      streak: 0,
      best: loadBestScore(),
      bestMult: loadBestMult(),
      history: savedHistory,
      lastReward: 0,
      planeX: 46,
      planeY: 122,
      flyAwayOffset: 0,
      particles: [],
      stars: Array.from({ length: 28 }, () => ({
        x: Math.random() * 560,
        y: Math.random() * 145,
        r: 0.7 + Math.random() * 1.4,
        tw: Math.random() * Math.PI * 2
      }))
    };
    renderHistory();
    syncGameHud();
  }

  function startFlight() {
    if (!gameState) resetGame();
    const g = gameState;
    g.phase = 'flying';
    g.mult = 1.0;
    g.elapsed = 0;
    g.lastTs = performance.now();
    g.crashAt = sampleCrashMultiplier();
    g.flyAwayOffset = 0;
    g.lastReward = 0;
    g.particles = [];
    syncGameHud();
  }

  function landPlane() {
    const g = gameState;
    if (!g || g.phase !== 'flying') return;
    g.phase = 'landed';
    g.streak++;
    const streakBonus = g.streak >= 3 ? Math.round(g.streak * 15) : 0;
    g.lastReward = Math.round(100 * g.mult) + streakBonus;
    g.score += g.lastReward;
    if (g.score > g.best) {
      g.best = g.score;
      localStorage.setItem('mp_aviator_best', String(g.best));
    }
    if (g.mult > g.bestMult) {
      g.bestMult = g.mult;
      localStorage.setItem('mp_aviator_best_mult', String(g.bestMult));
    }
    g.history.unshift(Number(g.mult.toFixed(2)));
    g.history = g.history.slice(0, 6);
    localStorage.setItem('mp_aviator_hist', JSON.stringify(g.history));
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 1.2 + Math.random() * 3.4;
      g.particles.push({ x: g.planeX, y: g.planeY, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, color: i % 2 ? '#ffd641' : '#34d399' });
    }
    renderHistory();
    syncGameHud();
  }

  function aviatorAction() {
    if (!gameState) resetGame();
    if (gameState.phase === 'flying') landPlane();
    else startFlight();
  }

  function drawAviatorPlane(ctx, x, y, tilt, tick) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);

    // Glow halo
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
    glow.addColorStop(0, 'rgba(255, 77, 94, 0.55)');
    glow.addColorStop(1, 'rgba(255, 77, 94, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();

    // Tail fin
    ctx.fillStyle = '#e11d48';
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.lineTo(-22, -10);
    ctx.lineTo(-10, -2);
    ctx.closePath();
    ctx.fill();

    // Fuselage
    ctx.fillStyle = '#ff3b5c';
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.quadraticCurveTo(6, -7, -18, -2);
    ctx.lineTo(-18, 3);
    ctx.quadraticCurveTo(6, 7, 18, 0);
    ctx.closePath();
    ctx.fill();

    // Cockpit window
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.ellipse(2, -3, 5.5, 2.8, -0.1, 0, Math.PI * 2);
    ctx.fill();

    // Wing stripe
    ctx.fillStyle = '#ffd641';
    ctx.beginPath();
    ctx.moveTo(4, 1);
    ctx.lineTo(-10, 8);
    ctx.lineTo(-13, 6);
    ctx.lineTo(-2, 0);
    ctx.closePath();
    ctx.fill();

    // Spinning propeller
    const propH = 5 + Math.abs(Math.sin(tick * 0.9)) * 9;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(19, -propH);
    ctx.lineTo(19, propH);
    ctx.stroke();

    ctx.restore();
  }

  function drawGameFrame(now = performance.now()) {
    const canvas = document.getElementById('ai-game-canvas');
    if (!canvas || !gameRunning) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const g = gameState;
    const dt = g.lastTs ? Math.min(0.05, (now - g.lastTs) / 1000) : 0.016;
    g.lastTs = now;

    // Deep aviator radar sky
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#090f24');
    sky.addColorStop(0.65, '#121f46');
    sky.addColorStop(1, '#1d3169');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Subtle radar grid
    ctx.strokeStyle = 'rgba(126, 165, 255, 0.1)';
    ctx.lineWidth = 1;
    for (let x = 40; x < W; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 26; y < H; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    // Twinkling stars
    const starSpeed = g.phase === 'flying' ? 32 : 8;
    for (const s of g.stars) {
      s.x -= starSpeed * dt;
      if (s.x < 0) { s.x = W; s.y = Math.random() * (H - 12); }
      const alpha = 0.3 + 0.5 * Math.abs(Math.sin(now / 650 + s.tw));
      ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    }

    // Advance flight physics
    if (g.phase === 'flying') {
      g.elapsed += dt;
      g.mult = Math.max(1.0, Math.exp(g.elapsed * 0.24));
      if (g.mult >= g.crashAt) {
        g.mult = g.crashAt;
        g.phase = 'crashed';
        g.streak = 0;
        g.history.unshift(Number(g.crashAt.toFixed(2)));
        g.history = g.history.slice(0, 6);
        localStorage.setItem('mp_aviator_hist', JSON.stringify(g.history));
        renderHistory();
        syncGameHud();
      } else {
        syncGameHud();
      }
    } else if (g.phase === 'crashed') {
      g.flyAwayOffset += dt * 360;
    }

    // Compute curve progress
    const p = g.phase === 'idle' ? 0.08 : Math.min(1, g.elapsed / 7.5);
    const startX = 28;
    const startY = H - 20;
    const targetX = startX + p * (W - 115);
    const targetY = startY - Math.pow(p, 0.85) * (H - 48);
    g.planeX = g.phase === 'crashed' ? targetX + g.flyAwayOffset : targetX;
    g.planeY = g.phase === 'crashed' ? targetY - g.flyAwayOffset * 0.45 : targetY;

    // Draw glowing curve & fill
    if (g.phase !== 'crashed') {
      const curveGrad = ctx.createLinearGradient(startX, startY, targetX, targetY);
      if (g.phase === 'landed') {
        curveGrad.addColorStop(0, 'rgba(16,185,129,0.06)');
        curveGrad.addColorStop(1, 'rgba(52,211,153,0.45)');
      } else {
        curveGrad.addColorStop(0, 'rgba(255,59,92,0.08)');
        curveGrad.addColorStop(1, 'rgba(255,59,92,0.46)');
      }

      ctx.beginPath();
      ctx.moveTo(startX, startY);
      const cpX = startX + (targetX - startX) * 0.58;
      const cpY = startY;
      ctx.quadraticCurveTo(cpX, cpY, targetX, targetY);
      ctx.lineTo(targetX, startY);
      ctx.closePath();
      ctx.fillStyle = curveGrad;
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(cpX, cpY, targetX, targetY);
      ctx.strokeStyle = g.phase === 'landed' ? '#34d399' : '#ff3b5c';
      ctx.lineWidth = 3.2;
      ctx.shadowColor = g.phase === 'landed' ? '#10b981' : '#ff3b5c';
      ctx.shadowBlur = 10;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Draw landing sparkles
    for (const pt of g.particles) {
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.life -= dt * 1.9;
      if (pt.life > 0) {
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = pt.life;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 2.8, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    g.particles = g.particles.filter(pt => pt.life > 0);

    // Draw Aviator plane
    const bob = g.phase === 'idle' ? Math.sin(now / 260) * 5 : 0;
    const tilt = g.phase === 'idle' ? -0.18 : -0.34;
    if (g.planeX < W + 60) {
      drawAviatorPlane(ctx, g.planeX, g.planeY + bob, tilt, now / 30);
    }

    // Central HUD multiplier
    ctx.textAlign = 'center';
    if (g.phase === 'idle') {
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 22px system-ui, -apple-system, sans-serif';
      ctx.fillText('PILOT AVIATOR', W / 2, H / 2 - 4);
      ctx.fillStyle = '#ffd641';
      ctx.font = '600 12.5px system-ui, -apple-system, sans-serif';
      ctx.fillText('Tap TAKE OFF or press Space · Land before fly-away!', W / 2, H / 2 + 18);
    } else if (g.phase === 'flying') {
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 38px system-ui, -apple-system, sans-serif';
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = 14;
      ctx.fillText(`${g.mult.toFixed(2)}x`, W / 2, H / 2 + 12);
      ctx.shadowBlur = 0;
    } else if (g.phase === 'landed') {
      ctx.fillStyle = '#34d399';
      ctx.font = '800 32px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${g.mult.toFixed(2)}x`, W / 2, H / 2 + 2);
      ctx.fillStyle = '#ffd641';
      ctx.font = '700 13px system-ui, -apple-system, sans-serif';
      ctx.fillText(`LANDED SAFELY · +${g.lastReward} pts`, W / 2, H / 2 + 24);
    } else {
      ctx.fillStyle = '#ff5a6e';
      ctx.font = '800 22px system-ui, -apple-system, sans-serif';
      ctx.fillText('FLEW AWAY!', W / 2, H / 2 - 4);
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 28px system-ui, -apple-system, sans-serif';
      ctx.fillText(`${g.crashAt.toFixed(2)}x`, W / 2, H / 2 + 26);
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
                    <span class="ai-caption" id="ai-caption">Pilot is warming up the engine…</span>
                    <span class="ai-game-meta">Pts: <b id="ai-game-score">0</b> &middot; Best: <b id="ai-game-best">1.00x</b></span>
                  </div>
                  <div class="avi-history" id="ai-aviator-history"></div>
                  <canvas class="ai-game-canvas" id="ai-game-canvas" width="560" height="150" aria-label="Pilot Aviator mini-game"></canvas>
                  <div class="avi-controls">
                    <button type="button" class="btn btn-sm avi-btn avi-btn-go" id="ai-aviator-btn">TAKE OFF</button>
                    <span class="avi-note">For fun only · Space or click to play</span>
                  </div>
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
          aviatorAction();
        }
      }
    });
    document.getElementById('ai-game-canvas')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      aviatorAction();
    });
    document.getElementById('ai-aviator-btn')?.addEventListener('click', aviatorAction);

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
