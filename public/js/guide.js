/* ══════════════════════════════════════════════════════════
   MAILPILOT — Getting Started Guide Controller
   ══════════════════════════════════════════════════════════ */
(() => {
  const CHECKLIST_KEY = 'mp_onboarding_checklist_v1';

  function loadChecklistState() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CHECKLIST_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveChecklistState(state) {
    try {
      localStorage.setItem(CHECKLIST_KEY, JSON.stringify(state));
    } catch {
      /* ignore storage errors */
    }
  }

  function setCardOpen(card, isOpen) {
    if (!card) return;
    card.classList.toggle('open', isOpen);
    const btn = card.querySelector('.check-step-toggle');
    if (btn) {
      btn.setAttribute('aria-expanded', String(isOpen));
      btn.textContent = isOpen ? 'Hide' : 'Open';
    }
  }

  function openNextIncompleteStep(cards, startAfterCard = null, scroll = false) {
    const startIdx = startAfterCard ? cards.indexOf(startAfterCard) + 1 : 0;
    const ordered = [...cards.slice(startIdx), ...cards.slice(0, startIdx)];
    const next = ordered.find(card => !card.querySelector('input[data-step]')?.checked) || null;
    for (const card of cards) setCardOpen(card, card === next);
    if (next && scroll) {
      next.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  function updateChecklistProgress(autoAdvanceFromCard = null) {
    const cards = [...document.querySelectorAll('.check-step[data-step-card]')];
    const checkboxes = cards.map(c => c.querySelector('input[data-step]')).filter(Boolean);
    const done = checkboxes.filter(cb => cb.checked).length;
    const total = checkboxes.length;
    const pct = total ? Math.round((done / total) * 100) : 0;

    const bar = document.getElementById('guide-progress-bar');
    const label = document.getElementById('guide-progress-label');
    const count = document.getElementById('guide-progress-count');
    const banner = document.getElementById('guide-complete-banner');

    if (bar) {
      bar.max = total || 1;
      bar.value = done;
    }
    if (label) label.textContent = `${pct}% complete`;
    if (count) count.textContent = `${done} of ${total} steps done`;
    if (banner) banner.classList.toggle('show', total > 0 && done === total);

    for (const card of cards) {
      const cb = card.querySelector('input[data-step]');
      card.classList.toggle('done', Boolean(cb?.checked));
    }

    if (autoAdvanceFromCard) {
      openNextIncompleteStep(cards, autoAdvanceFromCard, true);
    }
  }

  function initChecklist() {
    const state = loadChecklistState();
    const cards = [...document.querySelectorAll('.check-step[data-step-card]')];

    for (const card of cards) {
      const cb = card.querySelector('input[data-step]');
      const head = card.querySelector('.check-step-head');
      const toggle = card.querySelector('.check-step-toggle');
      const completeBtn = card.querySelector('[data-complete-step]');

      if (cb) {
        cb.checked = Boolean(state[cb.dataset.step]);
        cb.addEventListener('change', () => {
          const next = loadChecklistState();
          next[cb.dataset.step] = cb.checked;
          saveChecklistState(next);
          updateChecklistProgress(cb.checked ? card : null);
          if (!cb.checked) {
            for (const c of cards) setCardOpen(c, c === card);
          }
        });
      }

      head?.addEventListener('click', (event) => {
        if (event.target.closest('input[type="checkbox"]')) return;
        const willOpen = !card.classList.contains('open');
        for (const c of cards) setCardOpen(c, c === card ? willOpen : false);
      });

      toggle?.addEventListener('click', (event) => {
        event.stopPropagation();
        const willOpen = !card.classList.contains('open');
        for (const c of cards) setCardOpen(c, c === card ? willOpen : false);
      });

      completeBtn?.addEventListener('click', () => {
        if (!cb) return;
        cb.checked = true;
        const next = loadChecklistState();
        next[cb.dataset.step] = true;
        saveChecklistState(next);
        updateChecklistProgress(card);
        if (typeof showToast === 'function') showToast('Step completed — opening next step!');
      });
    }

    updateChecklistProgress(null);
    openNextIncompleteStep(cards, null, false);

    document.getElementById('reset-checklist')?.addEventListener('click', () => {
      saveChecklistState({});
      for (const card of cards) {
        const cb = card.querySelector('input[data-step]');
        if (cb) cb.checked = false;
      }
      updateChecklistProgress(null);
      openNextIncompleteStep(cards, null, false);
      if (typeof showToast === 'function') showToast('Checklist reset');
    });
  }

  function initProviderTabs() {
    const tabs = [...document.querySelectorAll('.provider-tab[data-provider]')];
    const panels = [...document.querySelectorAll('.provider-panel[data-panel]')];
    if (!tabs.length) return;

    function selectProvider(name) {
      for (const tab of tabs) {
        const active = tab.dataset.provider === name;
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
      }
      for (const panel of panels) {
        panel.classList.toggle('active', panel.dataset.panel === name);
      }
    }

    for (const tab of tabs) {
      tab.addEventListener('click', () => selectProvider(tab.dataset.provider));
      tab.addEventListener('keydown', (e) => {
        const idx = tabs.indexOf(tab);
        if (e.key === 'ArrowRight') tabs[(idx + 1) % tabs.length].focus();
        if (e.key === 'ArrowLeft') tabs[(idx - 1 + tabs.length) % tabs.length].focus();
      });
    }
    selectProvider(tabs[0].dataset.provider);
  }

  function initCopyButtons() {
    document.addEventListener('click', async (event) => {
      const btn = event.target.closest('.copy-btn[data-copy]');
      if (!btn) return;
      const value = btn.dataset.copy;
      try {
        await navigator.clipboard.writeText(value);
        const prev = btn.textContent;
        btn.textContent = 'Copied';
        setTimeout(() => { btn.textContent = prev; }, 1200);
        if (typeof showToast === 'function') showToast(`Copied: ${value}`);
      } catch {
        if (typeof showToast === 'function') showToast('Copy failed — please copy manually', 'warn');
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initChecklist();
    initProviderTabs();
    initCopyButtons();
  });
})();
