/* MailPilot Studio — Progressive UI Motion, Skeletons, Undo & Error Safety */
(() => {
  // 1. Skeleton loader markup helper
  window.mpSkeleton = function mpSkeleton(rows = 4) {
    return Array.from({ length: Math.max(1, rows) }, () => (
      '<div class="mp-skeleton-row" aria-hidden="true">' +
        '<span class="mp-skeleton mp-skeleton-avatar"></span>' +
        '<span class="mp-skeleton" style="height:13px;width:72%"></span>' +
        '<span class="mp-skeleton" style="height:13px;width:85%"></span>' +
      '</div>'
    )).join('');
  };

  // 2. Button-to-progress helper (also prevents duplicate clicks)
  window.mpBtnProgress = async function mpBtnProgress(btn, task) {
    if (!btn || btn.disabled) return;
    const prevHtml = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add('mp-btn-loading');
    try {
      return await (typeof task === 'function' ? task() : task);
    } finally {
      btn.disabled = false;
      btn.classList.remove('mp-btn-loading');
      btn.innerHTML = prevHtml;
    }
  };

  // 3. Hold-to-confirm helper for destructive actions
  window.mpHoldToConfirm = function mpHoldToConfirm(btn, onConfirm, holdMs = 1200) {
    if (!btn || btn.dataset.mpHoldBound) return;
    btn.dataset.mpHoldBound = '1';
    btn.classList.add('mp-hold-btn');
    btn.style.setProperty('--mp-hold-ms', `${holdMs}ms`);
    const fill = document.createElement('span');
    fill.className = 'mp-hold-fill';
    btn.prepend(fill);
    let timer = null;
    const cancel = () => {
      clearTimeout(timer);
      timer = null;
      btn.classList.remove('holding');
    };
    const start = () => {
      cancel();
      btn.classList.add('holding');
      timer = setTimeout(() => {
        cancel();
        if (typeof onConfirm === 'function') onConfirm();
      }, holdMs);
    };
    btn.addEventListener('pointerdown', start);
    btn.addEventListener('pointerup', cancel);
    btn.addEventListener('pointerleave', cancel);
    btn.addEventListener('pointercancel', cancel);
  };

  // 4. Undo toast helper
  window.mpUndoToast = function mpUndoToast(message, onUndo, durationMs = 5000) {
    document.querySelectorAll('.mp-undo-toast').forEach(el => el.remove());
    const toast = document.createElement('div');
    toast.className = 'mp-undo-toast';
    toast.setAttribute('role', 'status');
    const text = document.createElement('span');
    text.textContent = message;
    toast.append(text);
    let timer = null;
    if (typeof onUndo === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Undo';
      btn.addEventListener('click', () => {
        clearTimeout(timer);
        toast.remove();
        onUndo();
      });
      toast.append(btn);
    }
    document.body.append(toast);
    timer = setTimeout(() => toast.remove(), durationMs);
  };

  // 5. Simple retry-friendly global error safety net (never leaks raw stack traces)
  window.addEventListener('unhandledrejection', event => {
    const reason = event?.reason;
    const friendly = typeof window.friendlyError === 'function'
      ? window.friendlyError(reason)
      : 'Something went wrong. Please try again in a moment.';
    if (reason && typeof showToast === 'function' && /fetch|network|timeout|JSON|502|503|504/i.test(String(reason.message || reason))) {
      event.preventDefault();
      showToast(friendly, 'err');
    }
  });
})();
