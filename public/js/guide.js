/* ══════════════════════════════════════════════════════════
   MAILPILOT — Getting Started Guide Controller
   ══════════════════════════════════════════════════════════ */
(() => {
  const CHECKLIST_KEY = 'mp_setup_wizard_v2';

  function storageSuffix() {
    try {
      const s = JSON.parse(localStorage.getItem('mf_session') || '{}');
      const email = String(s?.user?.email || '').trim().toLowerCase();
      return email ? `:${email}` : '';
    } catch {
      return '';
    }
  }

  function loadChecklistState() {
    try {
      const raw = localStorage.getItem(CHECKLIST_KEY + storageSuffix()) || localStorage.getItem(CHECKLIST_KEY) || '{}';
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveChecklistState(state) {
    try {
      localStorage.setItem(CHECKLIST_KEY + storageSuffix(), JSON.stringify(state));
      if (window.MailPilotSetup && typeof window.MailPilotSetup.refresh === 'function') {
        window.MailPilotSetup.refresh();
      }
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
      btn.setAttribute('aria-label', btn.textContent + ' ' + card.querySelector('.check-step-title').textContent);
    }
  }

  function openNextIncompleteStep(cards, startAfterCard = null, scroll = false) {
    const startIdx = startAfterCard ? cards.indexOf(startAfterCard) + 1 : 0;
    const ordered = [...cards.slice(startIdx), ...cards.slice(0, startIdx)];
    const next = ordered.find(card => !card.querySelector('input[data-step]')?.checked) || null;
    for (const card of cards) setCardOpen(card, card === next);
    if (scroll) {
      const target = next || document.getElementById('guide-complete-banner');
      target.querySelector('.check-step-toggle, a')?.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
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
    const startBtn = document.getElementById('guide-start-btn');
    const next = checkboxes.find(cb => !cb.checked);
    if (next) {
      const card = next.closest('.check-step');
      startBtn.href = card.querySelector('.check-step-actions a').href;
      startBtn.textContent = card.querySelector('.check-step-title').textContent + ' →';
    } else {
      startBtn.href = 'broadcast.html';
      startBtn.textContent = 'Open Broadcast →';
    }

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
      const body = card.querySelector('.check-step-body');
      body.id = 'step-' + card.dataset.stepCard;
      toggle.setAttribute('aria-controls', body.id);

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

      completeBtn?.addEventListener('click', () => {
        if (!cb) return;
        cb.checked = true;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
      });
    }

    updateChecklistProgress(null);
    openNextIncompleteStep(cards, null, false);

    const resetAll = () => {
      if (window.MailPilotSetup && typeof window.MailPilotSetup.reset === 'function') {
        window.MailPilotSetup.reset();
      } else {
        saveChecklistState({});
      }
      for (const card of cards) {
        const cb = card.querySelector('input[data-step]');
        if (cb) cb.checked = false;
      }
      updateChecklistProgress(null);
      openNextIncompleteStep(cards, null, false);
      if (typeof showToast === 'function') showToast('Setup guide restarted at Step 1');
    };
    document.getElementById('guide-restart-wizard')?.addEventListener('click', resetAll);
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
      const panel = panels.find(item => item.dataset.panel === tab.dataset.provider);
      tab.id = 'provider-' + tab.dataset.provider;
      panel.id = tab.id + '-panel';
      tab.setAttribute('aria-controls', panel.id);
      panel.setAttribute('aria-labelledby', tab.id);
      tab.addEventListener('click', () => selectProvider(tab.dataset.provider));
      tab.addEventListener('keydown', (e) => {
        const idx = tabs.indexOf(tab);
        const next = {
          ArrowRight: tabs[(idx + 1) % tabs.length],
          ArrowLeft: tabs[(idx - 1 + tabs.length) % tabs.length],
          Home: tabs[0],
          End: tabs[tabs.length - 1]
        }[e.key];
        if (!next) return;
        e.preventDefault();
        selectProvider(next.dataset.provider);
        next.focus();
      });
    }
    selectProvider(tabs[0].dataset.provider);
  }

  function initCopyButtons() {
    const timers = new WeakMap();
    for (const btn of document.querySelectorAll('.copy-btn[data-copy]')) {
      btn.setAttribute('aria-label', 'Copy ' + btn.dataset.copy);
    }
    document.addEventListener('click', async (event) => {
      const btn = event.target.closest('.copy-btn[data-copy]');
      if (!btn) return;
      const value = btn.dataset.copy;
      try {
        await navigator.clipboard.writeText(value);
        clearTimeout(timers.get(btn));
        btn.textContent = 'Copied';
        timers.set(btn, setTimeout(() => { btn.textContent = 'Copy'; }, 1200));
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
    const advanced = document.getElementById('app-password');
    if (location.hash === '#app-password') advanced.open = true;
    for (const link of document.querySelectorAll('a[href="#app-password"]')) {
      link.addEventListener('click', () => { advanced.open = true; });
    }
  });
})();
