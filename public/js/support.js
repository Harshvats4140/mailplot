/* ══════════════════════════════════════════════════════════
   MAILPILOT — Help & Support Center Controller
   ══════════════════════════════════════════════════════════ */
(() => {
  function initFaqSearch() {
    const input = document.getElementById('support-search');
    const items = [...document.querySelectorAll('#support-faq-list .faq-item')];
    const empty = document.getElementById('support-faq-empty');
    if (!input) return;

    input.addEventListener('input', debounce(() => {
      const q = input.value.trim().toLowerCase();
      let shown = 0;
      for (const item of items) {
        const match = !q || item.textContent.toLowerCase().includes(q);
        item.style.display = match ? '' : 'none';
        if (q && match) item.open = true;
        if (match) shown++;
      }
      if (empty) empty.style.display = shown === 0 ? '' : 'none';
    }, 180));
  }

  function statusBadge(status) {
    if (status === 'resolved') return '<span class="badge badge-green">Resolved</span>';
    if (status === 'in_progress') return '<span class="badge badge-gold">In progress</span>';
    return '<span class="badge badge-blue">Open</span>';
  }

  async function loadTickets() {
    const listEl = document.getElementById('support-tickets-list');
    const heading = document.getElementById('sup-tickets-heading');
    if (!listEl) return;
    listEl.setAttribute('aria-busy', 'true');

    try {
      const isAdmin = typeof isCurrentUserAdmin === 'function' && isCurrentUserAdmin();
      if (heading) heading.textContent = isAdmin ? 'All support requests' : 'Your requests';
      const headers = await getAuthHeaders();
      const res = await fetchAllPages(`${window.API_BASE_URL}/api/support/tickets${isAdmin ? '?all=true' : ''}`, { headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) throw new Error(data.error || 'Support requests are unavailable.');
      const list = Array.isArray(data?.data) ? data.data : [];
      listEl.removeAttribute('aria-busy');
      listEl.classList.remove('skeleton-stack');

      if (!list.length) {
        listEl.innerHTML = '<div class="empty-state"><i class="fa-solid fa-life-ring" aria-hidden="true"></i><strong>No support requests yet</strong><p>If you need a hand, send a message and your requests will appear here.</p></div>';
        return;
      }

      listEl.innerHTML = list.map(t => `
        <div class="ticket-row">
          <div class="ticket-head">
            <strong style="color:var(--text);font-size:13.5px">${esc(t.subject)}</strong>
            ${statusBadge(t.status)}
          </div>
          <div class="ticket-meta">${esc(t.category)}${isAdmin ? ` · ${esc(t.userEmail || '')}` : ''} · ${typeof formatAppDate === 'function' ? formatAppDate(t.createdAt, true) : new Date(t.createdAt).toLocaleString()}</div>
          <div style="font-size:13px;color:var(--text2);white-space:pre-wrap">${esc(t.message)}</div>
          ${t.adminReply ? `<div class="ticket-reply"><strong>Team reply:</strong> ${esc(t.adminReply)}</div>` : ''}
          ${isAdmin && t.status !== 'resolved' ? `
            <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="btn btn-outline btn-sm" data-resolve-ticket="${esc(t.id)}">Reply &amp; Resolve</button>
            </div>
          ` : ''}
        </div>
      `).join('');

      listEl.querySelectorAll('[data-resolve-ticket]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const reply = await window.mpPrompt({ title: 'Resolve ticket', message: 'Optional reply to the user (leave blank to just mark resolved):', defaultValue: '', placeholder: 'Type a friendly reply...', confirmText: 'Mark resolved' });
          if (reply === null) return;
          const h = await getAuthHeaders({ 'Content-Type': 'application/json' });
          const ticket = btn.closest('.ticket-row');
          btn.disabled = true;
          ticket?.classList.add('is-pending');
          try {
            const r = await fetch(`${window.API_BASE_URL}/api/support/tickets/${encodeURIComponent(btn.dataset.resolveTicket)}`, {
              method: 'PATCH',
              headers: h,
              body: JSON.stringify({ status: 'resolved', adminReply: reply })
            });
            if (!r.ok) throw new Error('Could not update ticket.');
            showToast('Ticket marked resolved.');
            loadTickets();
          } catch {
            btn.disabled = false;
            ticket?.classList.remove('is-pending');
            showToast('Could not update ticket.', 'err');
          }
        });
      });
    } catch (error) {
      listEl.removeAttribute('aria-busy');
      listEl.classList.remove('skeleton-stack');
      renderRetryState(listEl, {
        title: 'Requests could not load',
        message: error.message || 'Check your connection and retry.',
        onRetry: loadTickets
      });
    }
  }

  function initForm() {
    const form = document.getElementById('support-form');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = document.getElementById('sup-submit-btn');
      const subject = document.getElementById('sup-subject').value.trim();
      const category = document.getElementById('sup-category').value;
      const message = document.getElementById('sup-message').value.trim();
      clearFormErrors(form);
      if (!subject || !message) return;

      const listEl = document.getElementById('support-tickets-list');
      const oldMarkup = listEl?.innerHTML;
      const pending = document.createElement('article');
      pending.className = 'ticket-row is-pending';
      const pendingTitle = document.createElement('strong');
      pendingTitle.textContent = subject;
      const pendingStatus = document.createElement('span');
      pendingStatus.className = 'badge badge-blue';
      pendingStatus.textContent = 'Sending…';
      const pendingMessage = document.createElement('p');
      pendingMessage.textContent = message;
      pending.append(pendingTitle, pendingStatus, pendingMessage);
      listEl?.prepend(pending);
      btn.disabled = true;
      try {
        const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
        const res = await fetch(`${window.API_BASE_URL}/api/support/tickets`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ subject, category, message })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) {
          if (listEl && oldMarkup !== undefined) listEl.innerHTML = oldMarkup;
          showFormError(form, data.error || 'Check the form and try again.');
          showToast(data.error || 'Could not submit request.', 'err');
          return;
        }
        form.reset();
        showToast('Support request sent! We will respond soon.');
        pending.remove();
        loadTickets();
      } catch (error) {
        if (listEl && oldMarkup !== undefined) listEl.innerHTML = oldMarkup;
        showFormError(form, error.message || 'Network error submitting the request. Try again.');
        showToast('Network error submitting request.', 'err');
      } finally {
        btn.disabled = false;
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initFaqSearch();
    initForm();
    document.getElementById('sup-refresh-btn')?.addEventListener('click', loadTickets);
    let selectedCoffeeAmt = 99;
    const amtButtons = [...document.querySelectorAll('[data-coffee-amt]')];
    const customInput = document.getElementById('coffee-custom-amt');
    const amtErr = document.getElementById('coffee-amt-err');
    const setAmtErr = (msg = '') => {
      if (!amtErr) return;
      amtErr.textContent = msg;
      amtErr.style.display = msg ? 'block' : 'none';
      if (customInput) {
        customInput.style.borderColor = msg ? 'var(--red,#dc2626)' : 'var(--border2)';
        customInput.setAttribute('aria-invalid', msg ? 'true' : 'false');
      }
    };
    const clearChipStyles = () => amtButtons.forEach(b => {
      b.setAttribute('aria-pressed', 'false');
      b.style.borderColor = '';
      b.style.background = '';
      b.style.color = '';
      b.style.fontWeight = '';
    });
    amtButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        selectedCoffeeAmt = Number(btn.dataset.coffeeAmt) || 99;
        if (customInput) customInput.value = '';
        setAmtErr('');
        clearChipStyles();
        btn.setAttribute('aria-pressed', 'true');
        btn.style.borderColor = 'var(--accent)';
        btn.style.background = 'var(--tint)';
        btn.style.color = 'var(--accent)';
        btn.style.fontWeight = '700';
      });
    });
    customInput?.addEventListener('input', () => {
      setAmtErr('');
      const raw = customInput.value.trim();
      if (!raw) return;
      clearChipStyles();
      selectedCoffeeAmt = Math.round(Number(raw));
    });
    let rzpLoadPromise = null;
    const loadRzp = () => {
      if (window.Razorpay) return Promise.resolve();
      if (rzpLoadPromise) return rzpLoadPromise;
      if (!document.querySelector('link[href="https://checkout.razorpay.com"]')) {
        const pc = document.createElement('link');
        pc.rel = 'preconnect';
        pc.href = 'https://checkout.razorpay.com';
        pc.crossOrigin = 'anonymous';
        document.head.appendChild(pc);
      }
      rzpLoadPromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://checkout.razorpay.com/v1/checkout.js';
        s.async = true;
        s.onload = () => resolve();
        s.onerror = () => { rzpLoadPromise = null; reject(new Error('Could not load Razorpay checkout.')); };
        document.head.appendChild(s);
      });
      return rzpLoadPromise;
    };
    const coffeeBtn = document.getElementById('btn-coffee-razorpay');
    coffeeBtn?.addEventListener('click', async () => {
      const rawCustom = customInput?.value.trim() || '';
      const amount = rawCustom ? Math.round(Number(rawCustom)) : selectedCoffeeAmt;
      if (!Number.isFinite(amount) || amount < 10 || amount > 10000) {
        const msg = 'Enter an amount between ₹10 and ₹10,000.';
        setAmtErr(`✕ ${msg}`);
        showToast(msg, 'err');
        customInput?.focus();
        return;
      }
      selectedCoffeeAmt = amount;
      setAmtErr('');
      const prev = coffeeBtn.textContent;
      coffeeBtn.disabled = true;
      coffeeBtn.textContent = 'Opening checkout…';
      try {
        const order = await workspaceRequest('/api/support/coffee/order', { amount: selectedCoffeeAmt });
        await loadRzp();
        const rzp = new window.Razorpay({
          key: order.keyId,
          amount: order.amount,
          currency: order.currency || 'INR',
          name: 'MailPilot Studio',
          description: `Buy me a coffee (₹${selectedCoffeeAmt})`,
          order_id: order.orderId,
          prefill: {
            name: typeof getCurrentUserName === 'function' ? getCurrentUserName() : '',
            email: typeof getCurrentUserEmail === 'function' ? getCurrentUserEmail() : ''
          },
          theme: { color: '#2453dd' },
          handler: async resp => {
            try {
              await workspaceRequest('/api/support/coffee/verify', {
                amountInr: selectedCoffeeAmt,
                razorpay_order_id: resp.razorpay_order_id,
                razorpay_payment_id: resp.razorpay_payment_id,
                razorpay_signature: resp.razorpay_signature
              });
              showToast('Thank you so much for the coffee! ☕');
              if (typeof window.mpBtnTick === 'function') window.mpBtnTick(coffeeBtn, 'Thank you!');
            } catch (err) {
              showToast(err?.message || 'Could not verify payment.', 'err');
            }
          }
        });
        rzp.on('payment.failed', r => showToast(r?.error?.description || 'Payment cancelled.', 'warn'));
        rzp.open();
      } catch (err) {
        showToast(err?.message || 'Online checkout is temporarily unavailable. Please try again in a moment.', 'err');
      } finally {
        coffeeBtn.disabled = false;
        coffeeBtn.textContent = prev;
      }
    });
    setTimeout(loadTickets, 600);
  });
})();
