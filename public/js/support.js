/* ══════════════════════════════════════════════════════════
   MAILPILOT — Help & Support Center Controller
   ══════════════════════════════════════════════════════════ */
(() => {
  function initFaqSearch() {
    const input = document.getElementById('support-search');
    const items = [...document.querySelectorAll('#support-faq-list .faq-item')];
    const empty = document.getElementById('support-faq-empty');
    if (!input) return;

    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      let shown = 0;
      for (const item of items) {
        const match = !q || item.textContent.toLowerCase().includes(q);
        item.style.display = match ? '' : 'none';
        if (q && match) item.open = true;
        if (match) shown++;
      }
      if (empty) empty.style.display = shown === 0 ? '' : 'none';
    });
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

    try {
      const isAdmin = typeof isCurrentUserAdmin === 'function' && isCurrentUserAdmin();
      if (heading) heading.textContent = isAdmin ? 'All support requests' : 'Your requests';
      const headers = await getAuthHeaders();
      const res = await fetch(`${window.API_BASE_URL}/api/support/tickets${isAdmin ? '?all=true' : ''}`, { headers });
      const data = await res.json().catch(() => ({}));
      const list = Array.isArray(data?.data) ? data.data : [];

      if (!list.length) {
        listEl.innerHTML = '<span>No support requests yet.</span>';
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
          const reply = prompt('Optional reply to the user (leave blank to just mark resolved):', '');
          if (reply === null) return;
          const h = await getAuthHeaders({ 'Content-Type': 'application/json' });
          const r = await fetch(`${window.API_BASE_URL}/api/support/tickets/${encodeURIComponent(btn.dataset.resolveTicket)}`, {
            method: 'PATCH',
            headers: h,
            body: JSON.stringify({ status: 'resolved', adminReply: reply })
          });
          if (r.ok) {
            showToast('Ticket marked resolved.');
            loadTickets();
          } else {
            showToast('Could not update ticket.', 'err');
          }
        });
      });
    } catch {
      listEl.innerHTML = '<span>Unable to load requests right now.</span>';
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
      if (!subject || !message) return;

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
          showToast(data.error || 'Could not submit request.', 'err');
          return;
        }
        form.reset();
        showToast('Support request sent! We will respond soon.');
        loadTickets();
      } catch {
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
    document.getElementById('btn-copy-upi')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText('harshvats4140@oksbi');
        showToast('UPI ID copied: harshvats4140@oksbi');
      } catch {
        prompt('Copy UPI ID:', 'harshvats4140@oksbi');
      }
    });
    setTimeout(loadTickets, 600);
  });
})();
