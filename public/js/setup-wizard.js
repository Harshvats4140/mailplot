/* ══════════════════════════════════════════════════════════
   MAILPILOT — Guided 4-Step Setup Wizard
   Shows one step at a time and auto-opens the next when done.
   ══════════════════════════════════════════════════════════ */
(() => {
  const STEPS = [
    {
      id: 'smtp',
      num: 1,
      short: 'Connect email',
      title: 'Step 1: Connect Gmail or Outlook',
      desc: 'Click Connect Gmail or Connect Outlook once — no App Password needed! MailPilot keeps your account connected securely.',
      page: 'setting.html',
      cta: 'Connect email',
      helpUrl: 'setting.html#smtp',
      helpLabel: '1-Click Connect'
    },
    {
      id: 'members',
      num: 2,
      short: 'Add members',
      title: 'Step 2: Add your first contact',
      desc: 'Add one email address manually (even your own for testing) or upload a CSV / Excel sheet.',
      page: 'members.html',
      cta: 'Add members'
    },
    {
      id: 'email',
      num: 3,
      short: 'Create email',
      title: 'Step 3: Design your email',
      desc: 'Write a subject and message in Composer, pick a template, or let the built-in AI HTML Agent build it for you.',
      page: 'composer.html',
      cta: 'Create email'
    },
    {
      id: 'send',
      num: 4,
      short: 'Send broadcast',
      title: 'Step 4: Send your first email',
      desc: 'Choose your audience and hit Start Broadcasting to send your personalized campaign and finish setup.',
      page: 'broadcast.html',
      cta: 'Send broadcast'
    }
  ];

  const STATE_KEY_BASE = 'mp_setup_wizard_v2';
  const DISMISS_KEY_BASE = 'mp_setup_dismissed_v2';
  let advanceTimer = null;

  function storageSuffix() {
    try {
      const s = JSON.parse(localStorage.getItem('mf_session') || '{}');
      const email = String(s?.user?.email || '').trim().toLowerCase();
      return email ? `:${email}` : '';
    } catch {
      return '';
    }
  }

  function loadDoneMap() {
    try {
      const raw = localStorage.getItem(STATE_KEY_BASE + storageSuffix()) || localStorage.getItem(STATE_KEY_BASE) || '{}';
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveDoneMap(map) {
    try {
      localStorage.setItem(STATE_KEY_BASE + storageSuffix(), JSON.stringify(map));
    } catch { /* ignore */ }
  }

  function isDismissed() {
    try {
      return localStorage.getItem(DISMISS_KEY_BASE + storageSuffix()) === 'true';
    } catch {
      return false;
    }
  }

  function setDismissed(val) {
    try {
      localStorage.setItem(DISMISS_KEY_BASE + storageSuffix(), val ? 'true' : 'false');
    } catch { /* ignore */ }
  }

  function detectAutoCompleted(doneMap) {
    let changed = false;
    // 1. SMTP saved?
    if (!doneMap.smtp) {
      try {
        const s = JSON.parse(localStorage.getItem('mf_settings') || '{}');
        const m = JSON.parse(localStorage.getItem('mf_composer_meta') || '{}');
        if (s.gmailConnected || s.outlookConnected || (s.smtpHost && s.fromEmail) || (m.smtpHost && m.smtpFromEmail)) {
          doneMap.smtp = true;
          changed = true;
        }
      } catch { /* ignore */ }
    }
    // 2. Active member added?
    if (!doneMap.members && typeof STATE !== 'undefined' && Array.isArray(STATE.members)) {
      if (STATE.members.some(m => !m.is_deleted)) {
        doneMap.members = true;
        changed = true;
      }
    }
    // 3. Email subject or HTML created?
    if (!doneMap.email) {
      try {
        const m = JSON.parse(localStorage.getItem('mf_composer_meta') || '{}');
        if ((m.subject && String(m.subject).trim()) || (m.customHtml && String(m.customHtml).trim())) {
          doneMap.email = true;
          changed = true;
        }
      } catch { /* ignore */ }
    }
    // 4. Broadcast already completed in an existing campaign?
    if (!doneMap.send && typeof STATE !== 'undefined' && Array.isArray(STATE.campaigns)) {
      if (STATE.campaigns.some(c => c.status === 'completed' || Number(c.sent_count || 0) > 0)) {
        doneMap.send = true;
        changed = true;
      }
    }
    if (changed) saveDoneMap(doneMap);
    return doneMap;
  }

  function getProgress() {
    const doneMap = detectAutoCompleted(loadDoneMap());
    const completedCount = STEPS.filter(s => Boolean(doneMap[s.id])).length;
    const nextStep = STEPS.find(s => !doneMap[s.id]) || null;
    return { doneMap, completedCount, total: STEPS.length, nextStep, allDone: completedCount === STEPS.length };
  }

  function currentPageFile() {
    const p = location.pathname.split('/').pop() || '';
    return p || 'composer.html';
  }

  function closeAdvanceToast() {
    if (advanceTimer) {
      clearTimeout(advanceTimer);
      advanceTimer = null;
    }
    document.getElementById('mp-setup-advance')?.remove();
  }

  function showAdvancePrompt(completedStep, nextStep, autoNavigate = true) {
    closeAdvanceToast();
    const wrap = document.createElement('div');
    wrap.id = 'mp-setup-advance';
    wrap.className = 'mp-setup-advance';
    wrap.setAttribute('role', 'status');

    if (nextStep) {
      wrap.innerHTML = `
        <div class="mp-setup-advance-head">
          <span class="mp-setup-advance-icon">✓</span>
          <div>
            <h4>Step ${completedStep.num} complete!</h4>
            <p>${autoNavigate ? `Opening <strong>Step ${nextStep.num}: ${nextStep.short}</strong> in 3 seconds…` : `Next up: <strong>Step ${nextStep.num}: ${nextStep.short}</strong>`}</p>
          </div>
        </div>
        ${autoNavigate ? '<div class="mp-setup-advance-bar"><span></span></div>' : ''}
        <div class="mp-setup-advance-actions">
          <button type="button" class="btn btn-outline btn-sm" id="mp-adv-stay">Stay here</button>
          <a href="${nextStep.page}" class="btn btn-primary btn-sm" id="mp-adv-go">Open Step ${nextStep.num} →</a>
        </div>
      `;
      document.body.appendChild(wrap);

      wrap.querySelector('#mp-adv-stay')?.addEventListener('click', closeAdvanceToast);
      wrap.querySelector('#mp-adv-go')?.addEventListener('click', () => {
        if (advanceTimer) clearTimeout(advanceTimer);
      });

      if (autoNavigate) {
        const bar = wrap.querySelector('.mp-setup-advance-bar > span');
        if (bar) {
          requestAnimationFrame(() => {
            bar.style.transitionDuration = '3200ms';
            bar.style.transform = 'scaleX(0)';
          });
        }
        advanceTimer = setTimeout(() => {
          location.href = nextStep.page;
        }, 3200);
      }
    } else {
      wrap.innerHTML = `
        <div class="mp-setup-advance-head">
          <span class="mp-setup-advance-icon">🎉</span>
          <div>
            <h4>Setup complete!</h4>
            <p>You finished all 4 steps and sent your first email. Check opens and delivery in Analytics.</p>
          </div>
        </div>
        <div class="mp-setup-advance-actions">
          <button type="button" class="btn btn-outline btn-sm" id="mp-adv-stay">Close</button>
          <a href="stats.html" class="btn btn-primary btn-sm">View Analytics →</a>
        </div>
      `;
      document.body.appendChild(wrap);
      wrap.querySelector('#mp-adv-stay')?.addEventListener('click', closeAdvanceToast);
    }
  }

  function renderDashboardCard() {
    const dash = document.querySelector('.dashboard');
    if (!dash) return;
    document.getElementById('mp-setup-card')?.remove();
    if (isDismissed()) return;

    const { doneMap, completedCount, total, nextStep, allDone } = getProgress();
    if (allDone || !nextStep) return;

    const card = document.createElement('section');
    card.id = 'mp-setup-card';
    card.className = 'mp-setup-card';
    card.setAttribute('aria-label', 'Quick setup wizard');

    const pills = STEPS.map(s => {
      const cls = doneMap[s.id] ? 'done' : (s.id === nextStep.id ? 'current' : '');
      const icon = doneMap[s.id] ? '✓' : s.num;
      return `
        <a class="mp-setup-pill ${cls}" href="${s.page}">
          <span class="mp-setup-pill-num">${icon}</span>
          <span class="mp-setup-pill-label">${s.short}</span>
        </a>
      `;
    }).join('');

    card.innerHTML = `
      <div class="mp-setup-card-top">
        <div class="mp-setup-eyebrow">
          <span class="mp-setup-badge">Step ${nextStep.num} of ${total}</span>
          <span>Quick Setup · ${completedCount}/${total} done</span>
        </div>
        <div class="mp-setup-card-controls">
          <a href="guide.html" class="mp-setup-link">Full guide</a>
          <button type="button" class="mp-setup-link" id="mp-setup-hide">Skip for now</button>
        </div>
      </div>
      <div class="mp-setup-pills">${pills}</div>
      <div class="mp-setup-card-body">
        <div>
          <h3>${nextStep.title}</h3>
          <p>${nextStep.desc}</p>
        </div>
        <div class="mp-setup-card-cta">
          ${nextStep.helpUrl ? `<a href="${nextStep.helpUrl}" class="btn btn-outline btn-sm">${nextStep.helpLabel}</a>` : ''}
          <a href="${nextStep.page}" class="btn btn-primary">${nextStep.cta} →</a>
        </div>
      </div>
    `;

    const welcome = dash.querySelector('.welcome');
    if (welcome && welcome.nextSibling) {
      dash.insertBefore(card, welcome.nextSibling);
    } else {
      dash.prepend(card);
    }

    card.querySelector('#mp-setup-hide')?.addEventListener('click', () => {
      setDismissed(true);
      card.remove();
    });
  }

  function renderPageStepBar() {
    const file = currentPageFile();
    const step = STEPS.find(s => s.page === file);
    if (!step) return;
    document.getElementById('mp-setup-bar')?.remove();
    if (isDismissed()) return;

    const { doneMap, total, allDone } = getProgress();
    if (allDone) return;

    const topbar = document.querySelector('.page-topbar');
    if (!topbar) return;

    const nextStep = STEPS.find(s => s.num > step.num && !doneMap[s.id]) || STEPS.find(s => !doneMap[s.id] && s.id !== step.id) || null;
    const isStepDone = Boolean(doneMap[step.id]);

    const bar = document.createElement('div');
    bar.id = 'mp-setup-bar';
    bar.className = 'mp-setup-bar';
    bar.innerHTML = `
      <div class="mp-setup-bar-left">
        <span class="mp-setup-badge">${isStepDone ? '✓ Done' : `Step ${step.num} of ${total}`}</span>
        <div class="mp-setup-bar-text">
          <strong>${step.short}</strong>
          <span>${isStepDone && nextStep ? `Ready for Step ${nextStep.num}: ${nextStep.short}` : step.desc}</span>
        </div>
      </div>
      <div class="mp-setup-bar-actions">
        ${step.helpUrl ? `<a href="${step.helpUrl}" class="btn btn-outline btn-sm">${step.helpLabel}</a>` : ''}
        ${nextStep ? `<button type="button" class="btn btn-primary btn-sm" id="mp-bar-next">${nextStep.num < step.num ? `← Step ${nextStep.num}: ${nextStep.short}` : `Next: ${nextStep.short} →`}</button>` : ''}
        <button type="button" class="mp-setup-bar-close" id="mp-bar-dismiss" title="Hide setup bar" aria-label="Hide setup bar">✕</button>
      </div>
    `;

    topbar.insertAdjacentElement('afterend', bar);

    bar.querySelector('#mp-bar-next')?.addEventListener('click', () => {
      if (nextStep.num > step.num) {
        const map = loadDoneMap();
        map[step.id] = true;
        saveDoneMap(map);
      }
      location.href = nextStep.page;
    });
    bar.querySelector('#mp-bar-dismiss')?.addEventListener('click', () => {
      setDismissed(true);
      bar.remove();
    });
  }

  function render() {
    const file = currentPageFile();
    if (file === 'dashboard.html') renderDashboardCard();
    else renderPageStepBar();
  }

  window.MailPilotSetup = {
    STEPS,
    getProgress,
    reset() {
      saveDoneMap({});
      setDismissed(false);
      render();
    },
    complete(stepId, { autoNavigate = true, force = false } = {}) {
      const step = STEPS.find(s => s.id === stepId);
      if (!step) return;
      const savedMap = loadDoneMap();
      const alreadyDone = Boolean(savedMap[stepId]);
      const doneMap = detectAutoCompleted({ ...savedMap, [stepId]: true });
      doneMap[stepId] = true;
      saveDoneMap(doneMap);
      render();
      // Auto-popup only when transitioning from incomplete → complete (or forced)
      if (!alreadyDone || force) {
        const nextStep = STEPS.find(s => s.num > step.num && !doneMap[s.id]) || STEPS.find(s => !doneMap[s.id]) || null;
        if (!isDismissed() || force) {
          showAdvancePrompt(step, nextStep, autoNavigate);
        }
      }
    },
    isStepDone(stepId) {
      return Boolean(loadDoneMap()[stepId]);
    },
    refresh: render
  };

  // Convenience alias used by pages
  window.completeSetupStep = (stepId, opts) => window.MailPilotSetup.complete(stepId, opts);

  function boot() {
    const file = currentPageFile();
    if (['login.html', 'register.html', 'reset.html', 'verify.html', 'admin.html', 'unsubscribe.html', 'sample-email.html'].includes(file)) {
      return;
    }
    render();
    // Re-evaluate once async members/settings/campaigns finish loading
    setTimeout(render, 1200);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
