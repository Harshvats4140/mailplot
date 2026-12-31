/* ══════════════════════════════════════════════════════════
   MAILPILOT — Composer Pro UX Enhancements
   1-Click Theme Presets (works for BOTH template & custom/AI HTML),
   Cursor-Aware Merge Tag Chips, Live Counters
   ══════════════════════════════════════════════════════════ */
(() => {
  const THEME_PRESETS = [
    { id: 'clean',    name: 'Clean Blue',   bg: '#ffffff', accent: '#4f8ef7', btn: '#4f8ef7' },
    { id: 'midnight', name: 'Midnight',     bg: '#0d1117', accent: '#58a6ff', btn: '#1f6feb' },
    { id: 'black',    name: 'Noir Gold',    bg: '#0d1117', accent: '#ffd641', btn: '#ffd641' },
    { id: 'emerald',  name: 'Emerald',      bg: '#ffffff', accent: '#238636', btn: '#238636' },
    { id: 'warm',     name: 'Warm Cream',   bg: '#fdf6ec', accent: '#fb8500', btn: '#fb8500' },
    { id: 'indigo',   name: 'Soft Indigo',  bg: '#eef2ff', accent: '#4f46e5', btn: '#4f46e5' }
  ];

  const MERGE_TAGS = ['{{Name}}', '{{Email}}', '{{College}}', '{{Group}}', '{{unsubscribe_url}}'];

  function isDarkHex(hex) {
    const clean = String(hex || '').replace('#', '');
    if (clean.length !== 6) return false;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 128;
  }

  function contrastText(hex) {
    return isDarkHex(hex) ? '#ffffff' : '#111827';
  }

  /**
   * Non-destructively re-theme custom / Block Builder / AI-generated HTML
   * by injecting/replacing a clean <style id="mp-theme-override"> block and
   * updating the primary background/button colors WITHOUT losing content.
   */
  function applyThemeToCustomHtml(html, preset) {
    if (!html) return html;
    const dark = isDarkHex(preset.bg);
    const textMain = dark ? '#e6edf3' : '#1a1a2e';
    const textSub = dark ? '#a1acb8' : '#4b5563';
    const outerBg = dark ? '#080b10' : '#e8ecf0';
    const cardBg = dark ? '#161b22' : '#f8f9fc';
    const borderCol = dark ? '#30363d' : '#e5e7eb';
    const btnText = contrastText(preset.btn);

    const styleBlock = [
      '<!-- MP_THEME_START -->',
      '<style id="mp-theme-override">',
      `body { background: ${outerBg} !important; color: ${textMain} !important; }`,
      `body > table, body > table > tbody > tr > td { background: ${outerBg} !important; }`,
      `table[width="600"], table[width="520"], table[width="680"], table[style*="max-width"] { background: ${preset.bg} !important; }`,
      `table[style*="max-width"] > tbody > tr > td { background: ${preset.bg} !important; color: ${textMain} !important; }`,
      `h1, h2, h3, h4 { color: ${textMain} !important; }`,
      `p, li { color: ${textSub} !important; }`,
      `td[style*="border-top"], div[style*="border-top"] { border-color: ${borderCol} !important; }`,
      `table[style*="border:1px solid"] { background: ${cardBg} !important; border-color: ${borderCol} !important; }`,
      `a[style*="display:inline-block"] { background: ${preset.btn} !important; color: ${btnText} !important; }`,
      `td[style*="border-radius:8px"] { background: ${preset.btn} !important; }`,
      `td[style*="height:4px"], td[style*="height:3px"] { background: linear-gradient(90deg, ${preset.accent}, ${preset.btn}) !important; }`,
      '</style>',
      '<!-- MP_THEME_END -->'
    ].join('\n');

    let updated = html.replace(/<!-- MP_THEME_START -->[\s\S]*?<!-- MP_THEME_END -->\s*/gi, '');
    if (/<\/head>/i.test(updated)) {
      updated = updated.replace(/<\/head>/i, `${styleBlock}\n</head>`);
    } else {
      updated = `${styleBlock}\n${updated}`;
    }
    return updated;
  }

  function applyThemePreset(preset) {
    if (typeof STATE === 'undefined') return;
    STATE.bgColor = preset.bg;
    STATE.accentColor = preset.accent;
    STATE.btnColor = preset.btn;

    const btnColorInput = document.getElementById('custom-btn-color');
    const accentColorInput = document.getElementById('custom-accent-color');
    if (btnColorInput) btnColorInput.value = preset.btn;
    if (accentColorInput) accentColorInput.value = preset.accent;

    document.querySelectorAll('#bg-color-opts .radio-opt').forEach(el => {
      el.classList.toggle('active', el.dataset.bg === preset.bg);
    });
    document.querySelectorAll('.c-dot:not(.accent-dot)').forEach(el => {
      el.classList.toggle('active', (el.dataset.color || '').toLowerCase() === preset.btn.toLowerCase());
    });
    document.querySelectorAll('.accent-dot').forEach(el => {
      el.classList.toggle('active', (el.dataset.color || '').toLowerCase() === preset.accent.toLowerCase());
    });
    document.querySelectorAll('.cp-theme-btn').forEach(el => {
      el.classList.toggle('active', el.dataset.preset === preset.id);
    });

    // If the user is editing a custom / Block Builder / AI HTML email, re-theme it
    // non-destructively instead of wiping out their email content!
    if (STATE.codeEdited) {
      const codeArea = document.getElementById('code-textarea');
      if (codeArea && codeArea.value.trim()) {
        codeArea.value = applyThemeToCustomHtml(codeArea.value, preset);
      }
    }

    if (typeof updatePreview === 'function') {
      updatePreview(true);
    } else if (typeof scheduleUpdate === 'function') {
      scheduleUpdate();
    } else if (typeof saveComposerState === 'function') {
      saveComposerState();
    }
    if (typeof showToast === 'function') showToast(`Applied "${preset.name}" theme`);
  }

  function injectThemePresets() {
    const designTab = document.getElementById('stab-design');
    if (!designTab || document.getElementById('cp-theme-grid')) return;

    const head = document.createElement('div');
    head.className = 'sec-head';
    head.textContent = '1-Click Color Theme';

    const grid = document.createElement('div');
    grid.id = 'cp-theme-grid';
    grid.className = 'cp-theme-grid';
    grid.innerHTML = THEME_PRESETS.map(p => `
      <button type="button" class="cp-theme-btn" data-preset="${p.id}">
        <span class="cp-swatch" style="background:${p.bg};--sw-accent:${p.accent}"></span>
        <span>${p.name}</span>
      </button>
    `).join('');

    grid.querySelectorAll('.cp-theme-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const preset = THEME_PRESETS.find(p => p.id === btn.dataset.preset);
        if (preset) applyThemePreset(preset);
      });
    });

    const firstHead = designTab.querySelector('.sec-head');
    if (firstHead) {
      designTab.insertBefore(head, firstHead);
      designTab.insertBefore(grid, firstHead);
    } else {
      designTab.append(head, grid);
    }
  }

  function insertAtCursor(el, token) {
    if (!el) return;
    el.focus();
    const start = typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length;
    const end = typeof el.selectionEnd === 'number' ? el.selectionEnd : el.value.length;
    el.value = el.value.slice(0, start) + token + el.value.slice(end);
    const pos = start + token.length;
    if (typeof el.setSelectionRange === 'function') el.setSelectionRange(pos, pos);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function addMergeChipsFor(inputId, tags) {
    const input = document.getElementById(inputId);
    if (!input || input.parentElement?.querySelector('.cp-merge-chips')) return;
    const bar = document.createElement('div');
    bar.className = 'cp-merge-chips';
    bar.innerHTML = tags.map(t => `<button type="button" class="cp-chip" data-insert="${t}" title="Insert ${t}">+ ${t}</button>`).join('');
    bar.querySelectorAll('.cp-chip').forEach(chip => {
      chip.addEventListener('click', () => insertAtCursor(input, chip.dataset.insert));
    });
    input.insertAdjacentElement('afterend', bar);
  }

  function injectCountersAndAiNudge() {
    const contentTab = document.getElementById('stab-content');
    if (contentTab && !contentTab.querySelector('.cp-ai-nudge')) {
      const nudge = document.createElement('div');
      nudge.className = 'cp-ai-nudge';
      nudge.innerHTML = `
        <span><i class="fa-solid fa-wand-magic-sparkles" style="color:var(--accent)"></i> Want it written for you?</span>
        <button type="button" id="cp-open-ai">Write with Pilot</button>
      `;
      contentTab.prepend(nudge);
      nudge.querySelector('#cp-open-ai')?.addEventListener('click', () => {
        document.getElementById('btn-ai-agent')?.click();
      });
    }

    const subj = document.getElementById('input-subject');
    if (subj && !document.getElementById('cp-subj-count')) {
      const counter = document.createElement('div');
      counter.id = 'cp-subj-count';
      counter.className = 'cp-meta-count';
      const updateSubj = () => {
        const len = subj.value.length;
        const label = len <= 60 ? '<span class="good">Inbox optimal</span>' : '<span class="warn">May truncate on mobile</span>';
        counter.innerHTML = `<span>${len} / 60 chars</span>${label}`;
      };
      subj.addEventListener('input', updateSubj);
      subj.insertAdjacentElement('afterend', counter);
      updateSubj();
    }

    const body = document.getElementById('input-body');
    if (body && !document.getElementById('cp-body-count')) {
      const counter = document.createElement('div');
      counter.id = 'cp-body-count';
      counter.className = 'cp-meta-count';
      const updateBody = () => {
        const words = body.value.trim() ? body.value.trim().split(/\s+/).length : 0;
        const mins = Math.max(1, Math.round(words / 200));
        counter.innerHTML = `<span>${words} word${words === 1 ? '' : 's'}</span><span>~${mins} min read</span>`;
      };
      body.addEventListener('input', updateBody);
      body.insertAdjacentElement('afterend', counter);
      updateBody();
    }

    addMergeChipsFor('input-subject', ['{{Name}}', '{{College}}', '{{Group}}']);
    addMergeChipsFor('input-body', MERGE_TAGS);
  }

  function initCalmLayout() {
    const panel = document.getElementById('panel-composer');
    const toggleBtn = document.getElementById('btn-toggle-rsidebar');
    if (!panel || !toggleBtn) return;

    // Default to spacious full-width preview on desktop; user can toggle member preview anytime.
    const saved = localStorage.getItem('mp_composer_rsidebar');
    const hide = saved !== 'open';
    panel.classList.toggle('cp-rsidebar-hidden', hide);
    toggleBtn.classList.toggle('active', !hide);
    toggleBtn.setAttribute('aria-pressed', String(!hide));

    toggleBtn.addEventListener('click', () => {
      const nextHidden = !panel.classList.contains('cp-rsidebar-hidden');
      panel.classList.toggle('cp-rsidebar-hidden', nextHidden);
      toggleBtn.classList.toggle('active', !nextHidden);
      toggleBtn.setAttribute('aria-pressed', String(!nextHidden));
      try { localStorage.setItem('mp_composer_rsidebar', nextHidden ? 'hidden' : 'open'); } catch {}
    });
  }

  function initStepFlow() {
    const order = ['content', 'design', 'style'];
    const labels = { content: 'Write', design: 'Design', style: 'Style' };
    const prevBtn = document.getElementById('cp-step-prev');
    const nextBtn = document.getElementById('cp-step-next');
    if (!prevBtn || !nextBtn || nextBtn.dataset.cpBound) return;
    nextBtn.dataset.cpBound = '1';

    const getCurrent = () => {
      const active = document.querySelector('.sidebar-tabs .stab.active');
      const id = active?.dataset?.stab || 'content';
      return Math.max(0, order.indexOf(id));
    };

    const syncButtons = () => {
      const idx = getCurrent();
      prevBtn.hidden = idx === 0;
      if (idx > 0) prevBtn.textContent = `← ${labels[order[idx - 1]]}`;
      if (idx < order.length - 1) {
        nextBtn.textContent = `Next: ${labels[order[idx + 1]]} →`;
      } else {
        nextBtn.textContent = 'Next: Send →';
      }
    };

    const activateTab = (stab) => {
      document.querySelectorAll('.sidebar-tabs .stab').forEach(s => {
        s.classList.toggle('active', s.dataset.stab === stab);
      });
      document.querySelectorAll('.stab-panel').forEach(p => {
        p.classList.toggle('active', p.id === `stab-${stab}`);
      });
      const panel = document.getElementById(`stab-${stab}`);
      if (panel) panel.scrollTop = 0;
      syncButtons();
    };

    prevBtn.addEventListener('click', () => {
      const idx = getCurrent();
      if (idx > 0) activateTab(order[idx - 1]);
    });

    nextBtn.addEventListener('click', () => {
      const idx = getCurrent();
      if (idx < order.length - 1) {
        activateTab(order[idx + 1]);
      } else {
        document.getElementById('btn-quick-send')?.click();
      }
    });

    document.querySelectorAll('.sidebar-tabs .stab').forEach(btn => {
      btn.addEventListener('click', () => setTimeout(syncButtons, 0));
    });

    syncButtons();
  }

  function initModeChooser() {
    const STORAGE_KEY = 'mp_composer_mode';
    const applyMode = (mode) => {
      if (mode === 'html') {
        const previewArea = document.getElementById('preview-area');
        const codeView = document.getElementById('code-view');
        const codeArea = document.getElementById('code-textarea');
        if (typeof setViewport === 'function') setViewport('code');
        else document.getElementById('vp-code')?.click();
        previewArea?.classList.add('hidden');
        codeView?.classList.add('visible');
        if (codeArea) {
          codeArea.placeholder = 'Paste your HTML email code here, or click AI Write above to generate one…';
          setTimeout(() => { codeArea.focus(); }, 60);
        }
        if (window.innerWidth <= 768) {
          document.querySelector('.composer-panes button[data-pane="preview"]')?.click();
        }
      } else {
        document.querySelector('.sidebar-tabs .stab[data-stab="content"]')?.click();
        if (typeof setViewport === 'function') setViewport('desktop');
        else document.getElementById('vp-desktop')?.click();
        if (window.innerWidth <= 768) {
          document.querySelector('.composer-panes button[data-pane="editor"]')?.click();
        }
      }
    };

    const showChooser = () => {
      if (document.getElementById('cp-mode-dialog')) return;
      const bd = document.createElement('div');
      bd.id = 'cp-mode-dialog';
      bd.className = 'mp-dialog-backdrop';
      bd.setAttribute('role', 'dialog');
      bd.setAttribute('aria-modal', 'true');
      bd.innerHTML = `<div class="mp-dialog-card cp-mode-card">
        <h3>How would you like to build this email?</h3>
        <p>Choose a starting mode — you can switch anytime from the toolbar.</p>
        <div class="cp-mode-grid">
          <button type="button" class="cp-mode-opt" data-mode="visual">
            <i class="fa-solid fa-sliders"></i>
            <strong>Customize visually</strong>
            <span>Fill in headline, body, button, colors &amp; templates with live preview.</span>
          </button>
          <button type="button" class="cp-mode-opt" data-mode="html">
            <i class="fa-solid fa-code"></i>
            <strong>HTML code</strong>
            <span>Paste or edit custom HTML directly, or generate HTML with AI Writer.</span>
          </button>
        </div>
        <label class="cp-mode-remember">
          <input type="checkbox" id="cp-mode-remember"> Remember my choice next time
        </label>
      </div>`;
      const close = () => { bd.remove(); document.removeEventListener('keydown', onKey); };
      const onKey = e => { if (e.key === 'Escape') close(); };
      bd.addEventListener('click', e => { if (e.target === bd) close(); });
      bd.querySelectorAll('[data-mode]').forEach(btn => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.mode;
          if (bd.querySelector('#cp-mode-remember')?.checked) {
            try { localStorage.setItem(STORAGE_KEY, mode); } catch {}
          }
          applyMode(mode);
          close();
        });
      });
      document.addEventListener('keydown', onKey);
      document.body.appendChild(bd);
    };

    // Add a subtle "Mode" button in the workspace bar so users can switch anytime
    const barActions = document.querySelector('.workspace-bar > div:last-child');
    if (barActions && !document.getElementById('btn-composer-mode')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'btn-composer-mode';
      btn.className = 'btn btn-sm btn-outline';
      btn.title = 'Switch between visual customize and HTML mode';
      btn.innerHTML = '<i class="fa-solid fa-layer-group"></i> Mode';
      btn.addEventListener('click', showChooser);
      barActions.prepend(btn);
    }

    // Ensure Desktop / Mobile always exit the HTML code view cleanly
    for (const id of ['vp-desktop', 'vp-mobile']) {
      document.getElementById(id)?.addEventListener('click', () => {
        document.getElementById('code-view')?.classList.remove('visible');
        document.getElementById('preview-area')?.classList.remove('hidden');
      });
    }

    // Wire the inline "Edit HTML" and "Use form" buttons inside #cp-html-note
    document.getElementById('cp-edit-html')?.addEventListener('click', () => {
      applyMode('html');
    });
    document.getElementById('cp-use-form')?.addEventListener('click', () => {
      if (typeof STATE !== 'undefined') STATE.codeEdited = false;
      const note = document.getElementById('cp-html-note');
      if (note) note.hidden = true;
      document.getElementById('panel-composer')?.classList.remove('cp-custom');
      document.getElementById('code-view')?.classList.remove('visible');
      document.getElementById('preview-area')?.classList.remove('hidden');
      if (typeof setViewport === 'function') setViewport('desktop');
      if (typeof syncComposerControls === 'function') syncComposerControls();
      if (typeof updatePreview === 'function') updatePreview();
      if (typeof saveComposerState === 'function') saveComposerState();
      if (typeof showToast === 'function') showToast('Switched back to the visual form.');
    });

    // Only apply saved mode automatically; don't block first open with a modal
    // (users can switch between Visual Customize and HTML anytime via the Mode button).
    let saved = '';
    try { saved = localStorage.getItem(STORAGE_KEY) || ''; } catch {}
    if (saved === 'html' || saved === 'visual') {
      applyMode(saved);
    }
  }

  function initDeliverabilityCheck() {
    const bodyField = document.getElementById('input-body');
    const subjectField = document.getElementById('input-subject');
    const contentTab = document.getElementById('stab-content');
    if (!bodyField || !subjectField || !contentTab || document.getElementById('cp-check-bar')) return;

    const SPAM_WORDS = [
      'free money', 'act now', 'urgent', 'limited time', '100% free', 'guarantee',
      'winner', 'click here', 'buy now', 'no obligation', 'risk-free', 'cash bonus',
      'make money', 'extra income', 'credit card', 'congratulations'
    ];

    const bar = document.createElement('div');
    bar.id = 'cp-check-bar';
    bar.className = 'cp-check-bar';
    bar.setAttribute('aria-live', 'polite');
    bodyField.closest('.field')?.after(bar);

    const refresh = () => {
      const subject = subjectField.value || '';
      const body = bodyField.value || '';
      const combined = `${subject} ${body}`.toLowerCase();
      const hits = SPAM_WORDS.filter(w => combined.includes(w));
      const allCaps = subject.length >= 12 && subject === subject.toUpperCase() && /[A-Z]/.test(subject);

      const pills = [];
      if (hits.length === 0 && !allCaps) {
        pills.push('<span class="cp-check-pill ok">✓ Looks clean</span>');
      } else {
        if (hits.length) pills.push(`<span class="cp-check-pill warn">⚠ Spam trigger${hits.length > 1 ? 's' : ''}: ${hits.slice(0, 3).join(', ')}</span>`);
        if (allCaps) pills.push('<span class="cp-check-pill warn">⚠ Avoid all-caps subject</span>');
      }
      pills.push('<span class="cp-check-pill ok">✓ Unsubscribe link auto-added</span>');
      bar.innerHTML = pills.join('');
    };

    subjectField.addEventListener('input', refresh);
    bodyField.addEventListener('input', refresh);
    refresh();
  }

  window.applyThemeToCustomHtml = applyThemeToCustomHtml;

  document.addEventListener('DOMContentLoaded', () => {
    injectThemePresets();
    injectCountersAndAiNudge();
    initCalmLayout();
    initStepFlow();
    initDeliverabilityCheck();
    initModeChooser();
  });
})();
