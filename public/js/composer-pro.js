/* ══════════════════════════════════════════════════════════
   MAILPILOT — Composer Pro UX Enhancements
   1-Click Theme Presets, Cursor-Aware Merge Tag Chips, Live Counters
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

  function applyThemePreset(preset) {
    if (typeof STATE === 'undefined') return;
    STATE.bgColor = preset.bg;
    STATE.accentColor = preset.accent;
    STATE.btnColor = preset.btn;
    STATE.codeEdited = false;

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

    if (typeof renderPreview === 'function') renderPreview();
    if (typeof saveComposerState === 'function') saveComposerState();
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
        <button type="button" id="cp-open-ai">Ask AI Agent</button>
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

  document.addEventListener('DOMContentLoaded', () => {
    injectThemePresets();
    injectCountersAndAiNudge();
  });
})();
