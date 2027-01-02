// The server owns the catalog, approvals, expiration dates and quota.
(() => {
  const money = new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',maximumFractionDigits:0});
  const date = ms => ms ? new Date(ms).toLocaleDateString('en-IN',{year:'numeric',month:'short',day:'numeric'}) : 'No expiry';
  const root = document.getElementById('plan-content');
  const management = root.dataset.mode === 'admin';
  const status = document.getElementById('plan-status');
  let data;
  let appliedCoupon = { code: '', percent: 0 };
  let couponFeedback = { type: '', text: '', value: '' };

  const PLAN_BENEFITS = {
    free: [
      '20 emails per month',
      'Visual & HTML Composer',
      'Mobile, iOS, Gmail, Zoho & Outlook ready',
      'No built-in templates',
      'No open/click tracking or AI Writer'
    ],
    mail100: [
      '100 emails for 30 days',
      '3 essential templates',
      'Visual & HTML Composer',
      'Mobile, iOS, Gmail, Zoho & Outlook ready',
      'No open/click tracking or AI Writer',
      '5 saved designs'
    ],
    campaigns: [
      '1,000 emails for 30 days',
      'All templates unlocked',
      'AI Writer unlocked',
      'Open & click tracking',
      'Campaign tools & scheduling',
      'Team invitations',
      '10 saved designs',
      'Priority email support'
    ],
    'unlimited-month': [
      'Unlimited emails (30 days)',
      'Everything unlocked (AI, tracking, templates)',
      'Campaign tools & scheduling',
      'Team invitations',
      '20 saved designs',
      'Priority support'
    ],
    'unlimited-year': [
      'Unlimited emails (1 full year)',
      'Save ~17% vs monthly',
      'Everything unlocked (AI, tracking, templates)',
      'Campaign tools & scheduling',
      'Team invitations',
      '20 saved designs',
      'Priority support'
    ]
  };

  function renderCustomer() {
    root.removeAttribute('aria-busy');
    root.classList.remove('skeleton-stack');
    const {current,plans,used} = data;
    const plan = plans.find(p=>p.id===current.plan);
    const requested = plans.find(p=>p.id===current.requested);
    const note = requested ? 'Your earlier request for '+requested.name+' is still pending. You can cancel it below or upgrade instantly online.' :
      current.decision==='declined' ? 'Your last request was declined. Contact your administrator for details.' :
      current.decision==='unavailable' ? 'Your requested plan is no longer available.' : '';
    const visiblePlans = plans.filter(p => p.active || p.id === plan.id);
    const quotaLabel = q => q >= 100000000 ? 'Unlimited emails' : `${q.toLocaleString()} emails per month`;
    const periodLabel = id => id === 'unlimited-year' ? '/ year' : '/ 30 days';
    root.innerHTML = `
      <section class="usage-card">
        <div>
          <span>Current plan</span>
          <h2>${esc(plan.name)}</h2>
          <p>${current.expires ? 'Expires '+date(current.expires) : 'No expiry'}</p>
        </div>
        <div>
          <strong>${used.toLocaleString()} / ${plan.quota >= 100000000 ? 'Unlimited' : plan.quota.toLocaleString()+' emails'}</strong>
          <progress max="${plan.quota >= 100000000 ? Math.max(used, 1) : plan.quota}" value="${used}"></progress>
          <p>Usage resets on the first of each month at 00:00 UTC.</p>
        </div>
      </section>
      ${note ? `<div class="request-note">${esc(note)}${requested ? '<button class="btn btn-outline" data-request="">Cancel request</button>' : ''}</div>` : ''}
      <div class="coupon-bar" style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 16px;margin:16px 0;border-radius:14px;border:1px solid ${couponFeedback.type === 'err' ? 'var(--red,#dc2626)' : 'var(--border)'};background:var(--bg2)">
        <strong style="font-size:13.5px;color:var(--text)">Have a coupon code?</strong>
        <input type="text" id="mp-coupon-input" placeholder="Enter code (e.g. FEST20)" value="${esc(appliedCoupon.code || couponFeedback.value)}" aria-invalid="${couponFeedback.type === 'err' ? 'true' : 'false'}" style="flex:0 1 200px;min-width:140px;padding:8px 12px;border-radius:9px;border:1px solid ${couponFeedback.type === 'err' ? 'var(--red,#dc2626)' : 'var(--border2)'};background:var(--bg);color:var(--text);font-size:13px;text-transform:uppercase">
        <button type="button" class="btn btn-outline btn-sm" id="btn-apply-coupon">${appliedCoupon.percent ? 'Update' : 'Apply'}</button>
        ${appliedCoupon.percent ? `<span style="font-size:12.5px;font-weight:650;color:#16a34a">✓ ${esc(appliedCoupon.code)} applied (${appliedCoupon.percent}% off)</span><button type="button" class="btn btn-outline btn-sm" id="btn-remove-coupon">Remove</button>` : ''}
        ${couponFeedback.text ? `<span id="mp-coupon-msg" role="alert" style="font-size:12.5px;font-weight:650;color:${couponFeedback.type === 'err' ? 'var(--red,#dc2626)' : '#b45309'}">${esc(couponFeedback.text)}</span>` : ''}
      </div>
      <div class="plan-grid">${visiblePlans.map(p=>{
        const active = p.id===plan.id;
        const featured = p.id==='campaigns';
        const isPaid = p.id!=='free' && p.price>0;
        const discounted = isPaid && appliedCoupon.percent > 0 ? Math.max(1, Math.round(p.price * (1 - appliedCoupon.percent / 100))) : p.price;
        const benefits = PLAN_BENEFITS[p.id] || [quotaLabel(p.quota)];
        return `<article class="plan-card ${featured?'featured':''}">
          <h2>${esc(p.name)}${active?'<small>Current</small>':featured?'<small>Popular</small>':''}</h2>
          <p>${esc(p.description)}</p>
          <div class="plan-price">${discounted < p.price ? `<s style="font-size:16px;color:var(--text3);margin-right:6px">${money.format(p.price)}</s>` : ''}${money.format(discounted)} <span>${periodLabel(p.id)}</span></div>
          <strong>${uiIcon('send')}${quotaLabel(p.quota)}</strong>
          <ul class="plan-benefits">${benefits.map(b => `<li${/^no\b/i.test(b) ? ' class="is-no"' : ''}>${esc(b)}</li>`).join('')}</ul>
          ${isPaid && p.active
            ? `<button type="button" class="btn btn-primary" data-pay="${p.id}">${active ? 'Renew plan' : 'Upgrade now'}</button>`
            : `<button type="button" class="btn btn-outline" disabled>${active ? 'Current plan' : (p.active ? 'Free plan' : 'Retired')}</button>`}
        </article>`;
      }).join('')}</div>
      <section class="plan-compare" aria-label="Plan comparison">
        <h3>Compare all plans</h3>
        <table>
          <thead>
            <tr>
              <th>Feature</th>
              <th>Free<br><small>₹0</small></th>
              <th>100 emails<br><small>₹49 / 30d</small></th>
              <th>Campaign tools<br><small>₹449 / 30d</small></th>
              <th>Unlimited monthly<br><small>₹999 / 30d</small></th>
              <th>Unlimited annual<br><small>₹9,999 / yr</small></th>
            </tr>
          </thead>
          <tbody>
            <tr><td>Email limit</td><td>20 / mo</td><td>100 / 30d</td><td>1,000 / 30d</td><td>Unlimited</td><td>Unlimited</td></tr>
            <tr><td>Built-in templates</td><td>—</td><td>3 essential</td><td>All unlocked</td><td>All unlocked</td><td>All unlocked</td></tr>
            <tr><td>Saved designs &amp; templates</td><td>5</td><td>5</td><td>10</td><td>20</td><td>20</td></tr>
            <tr><td>Visual &amp; HTML Composer</td><td>✓</td><td>✓</td><td>✓</td><td>✓</td><td>✓</td></tr>
            <tr><td>iOS / Android / Zoho / Outlook ready</td><td>✓</td><td>✓</td><td>✓</td><td>✓</td><td>✓</td></tr>
            <tr><td>AI Writer</td><td>—</td><td>—</td><td>✓</td><td>✓</td><td>✓</td></tr>
            <tr><td>Open &amp; click tracking</td><td>—</td><td>—</td><td>✓</td><td>✓</td><td>✓</td></tr>
            <tr><td>Campaign tools &amp; scheduling</td><td>—</td><td>—</td><td>✓</td><td>✓</td><td>✓</td></tr>
            <tr><td>Automations, forms &amp; segments</td><td>—</td><td>—</td><td>✓</td><td>✓</td><td>✓</td></tr>
            <tr><td>Team invitations</td><td>—</td><td>—</td><td>✓</td><td>✓</td><td>✓</td></tr>
            <tr><td>Priority support</td><td>—</td><td>—</td><td>Email</td><td>Priority</td><td>Priority</td></tr>
          </tbody>
        </table>
      </section>
      <aside class="billing-note"><strong>Need a customized plan or service?</strong>
        <p>Hosting a large campaign, college fest, or need a tailored email volume, custom templates, or managed setup? Reach out to build a plan that fits your goals.</p>
        <div class="plan-actions" style="margin-top:10px">
          <button type="button" class="btn btn-primary btn-sm" id="btn-open-custom-plan-form">Fill inquiry form</button>
          <a class="btn btn-outline btn-sm" href="tel:+918708083952">Call 8708083952</a>
          <a class="btn btn-outline btn-sm" href="https://wa.me/918708083952" target="_blank" rel="noopener">WhatsApp</a>
        </div>
      </aside>
      <aside class="billing-note"><strong>Refer a friend &amp; earn +10 bonus emails</strong>
        <p>Share your personal link below. When a friend signs up and sends their first email campaign, you automatically earn <strong>+10 bonus emails</strong>${data.bonusCredits ? ` (you have <strong>+${data.bonusCredits} bonus emails</strong> from ${data.referralCount || 0} referral${data.referralCount === 1 ? '' : 's'})` : ''}.</p>
        <div class="plan-actions" style="margin-top:10px;align-items:center;flex-wrap:wrap">
          <input type="text" readonly id="mp-ref-link" value="https://www.mailpilot.cv/register.html?ref=${encodeURIComponent(typeof getCurrentUserId === 'function' ? getCurrentUserId() : '')}" style="flex:1 1 260px;min-width:0;padding:8px 10px;border-radius:8px;border:1px solid var(--border,#e5e7eb);background:var(--bg,#fff);color:var(--text,#111827);font-size:12.5px">
          <button type="button" class="btn btn-primary btn-sm" id="btn-copy-ref-link">Copy referral link</button>
        </div>
      </aside>
      <aside class="billing-note"><strong>How subscriptions work</strong>
        <p>Pay securely online (UPI, Cards, Netbanking &amp; Wallets) for <strong>instant automatic plan upgrade</strong> — no manual confirmation needed. Monthly plans last 30 days and the annual plan lasts 365 days. Need help with billing? Call <strong><a href="tel:+918708083952">8708083952</a></strong> or email <a href="mailto:ascentcircle.official@gmail.com">ascentcircle.official@gmail.com</a>.</p>
      </aside>`;
  }

  function renderAdmin() {
    root.removeAttribute('aria-busy');
    root.classList.remove('skeleton-stack');
    const {plans,accounts} = data;
    const planName = id => esc(plans.find(p=>p.id===id)?.name || '—');
    const periodLabel = id => id === 'unlimited-year' ? '/ year' : '/ 30 days';
    const quotaLabel = q => q >= 100000000 ? 'Unlimited emails' : `${q.toLocaleString()} emails per month`;
    root.innerHTML = `
      <div class="plan-grid">${plans.map(p=>`
        <article class="plan-card">
          <h2>${esc(p.name)}<small>${p.active?'Active':'Retired'}</small></h2>
          <p>${esc(p.description)}</p>
          <div class="plan-price">${money.format(p.price)} <span>${periodLabel(p.id)}</span></div>
          <strong>${quotaLabel(p.quota)}</strong>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-outline" style="flex:1" data-edit="${p.id}">${uiIcon('pen-line')}Edit plan</button>
            ${!p.active && p.id !== 'free' ? `<button class="btn btn-outline" style="color:var(--red,#dc2626);border-color:rgba(220,38,38,0.35)" data-delete-plan="${esc(p.id)}" data-delete-name="${esc(p.name)}">Delete</button>` : ''}
          </div>
        </article>`).join('')}</div>
      <div class="plan-accounts">
        <div class="account-toolbar"><h2>Subscriptions</h2><input type="search" id="plan-search" aria-label="Find subscriber" placeholder="Find by email"></div>
        <p>Accounts appear after sign-in. Approve paid access after arranging payment. Assigning the same paid plan extends it by 30 days. Switching plans takes effect immediately.</p>
        <div class="subscription-table">
        <table>
          <thead><tr><th>Account</th><th>Plan</th><th>Used this month</th><th>Expires</th><th>Request</th><th>Manage</th></tr></thead>
          <tbody>${accounts.map((a,index)=>`
            <tr data-account="${index}">
              <td data-label="Account">${window.contactEmailMarkup(a.email)}</td><td data-label="Plan">${planName(a.plan)}</td><td data-label="Used this month">${a.used.toLocaleString()}</td><td data-label="Expires">${date(a.expires)}</td>
              <td data-label="Request">${a.requested ? `<b>${planName(a.requested)}</b><br>${date(a.requestedAt)}` : '—'}</td>
              <td data-label="Manage"><div class="plan-actions">
                ${a.requested ? '<button class="btn btn-primary btn-sm" data-action="approve">Approve</button><button class="btn btn-outline btn-sm" data-action="decline">Decline</button>':''}
                <button class="btn btn-outline btn-sm" data-action="assign">Assign</button>
              </div></td>
            </tr>`).join('')}</tbody>
        </table></div>
      </div>`;
    root.querySelector('#plan-search').oninput = debounce(event => {
      const q = event.target.value.toLowerCase().trim();
      for (const row of root.querySelectorAll('[data-account]')) {
        row.hidden = !accounts[row.dataset.account].email.toLowerCase().includes(q);
      }
    }, 180);

    const listEl = root.querySelector('#admin-coupons-list');
    const renderCoupons = (coupons = []) => {
      if (!listEl) return;
      if (!coupons.length) {
        listEl.innerHTML = '<span style="color:var(--text2);font-size:13px">No active coupon codes. Add one above!</span>';
        return;
      }
      listEl.innerHTML = coupons.map(c => `<span style="display:inline-flex;align-items:center;gap:8px;padding:6px 12px;border-radius:999px;border:1px solid var(--border);background:var(--bg);font-size:13px">
        <strong>${esc(c.code)}</strong> <span style="color:#16a34a;font-weight:650">${c.percent}% off</span>
        <button type="button" data-del-coupon="${esc(c.code)}" aria-label="Delete ${esc(c.code)}" style="border:0;background:transparent;color:var(--red,#dc2626);font-weight:700;cursor:pointer;padding:0 2px;font-size:15px;line-height:1">&times;</button>
      </span>`).join('');
      listEl.querySelectorAll('[data-del-coupon]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const code = btn.dataset.delCoupon;
          const ok = typeof window.mpConfirm === 'function'
            ? await window.mpConfirm({ title: `Delete coupon ${code}?`, message: 'Users will no longer be able to apply this code at checkout.', confirmText: 'Delete coupon', danger: true })
            : true;
          if (!ok) return;
          try {
            const headers = await getAuthHeaders();
            const res = await fetch(`${window.API_BASE_URL || ''}/api/admin/coupons/${encodeURIComponent(code)}`, { method: 'DELETE', headers });
            const out = await res.json().catch(() => ({}));
            if (!res.ok || !out.success) throw new Error(out.error || 'Could not delete coupon.');
            renderCoupons(out.coupons);
            showToast(`Deleted coupon ${code}.`);
          } catch (err) {
            showToast(err?.message || 'Could not delete coupon.', 'err');
          }
        });
      });
    };
    void workspaceRequest('/api/admin/coupons').then(r => renderCoupons(r.coupons || [])).catch(() => {
      if (listEl) listEl.textContent = 'Could not load coupons.';
    });
    root.querySelector('#admin-coupon-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const code = (root.querySelector('#ac-code')?.value || '').trim().toUpperCase();
      const percent = Number(root.querySelector('#ac-pct')?.value);
      try {
        const res = await workspaceRequest('/api/admin/coupons', { code, percent });
        renderCoupons(res.coupons || []);
        root.querySelector('#admin-coupon-form').reset();
        showToast(`Saved coupon ${code} (${percent}% off)!`);
      } catch (err) {
        showToast(err?.message || 'Could not save coupon.', 'err');
      }
    });
  }

  if (root && !root.children.length) {
    root.innerHTML = `<div class="mp-plan-skeleton-grid" aria-label="Loading plans">${
      Array.from({ length: 4 }, () => `<div class="mp-plan-skeleton-card">
        <span class="mp-skeleton" style="height:22px;width:55%"></span>
        <span class="mp-skeleton" style="height:14px;width:90%"></span>
        <span class="mp-skeleton" style="height:36px;width:45%"></span>
        <span class="mp-skeleton" style="height:14px;width:80%"></span>
        <span class="mp-skeleton" style="height:14px;width:72%"></span>
        <span class="mp-skeleton" style="height:40px;width:100%;border-radius:10px;margin-top:8px"></span>
      </div>`).join('')
    }</div>`;
  }

  async function reload(message='') {
    const cacheKey = management ? 'mp_admin_plans_cache' : 'mp_sub_cache';
    if (!data) {
      try {
        const cached = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
        if (cached && Array.isArray(cached.plans)) {
          data = cached;
          if (management) renderAdmin();
          else renderCustomer();
        }
      } catch {}
    }
    try {
      data = await workspaceRequest(management?'/api/admin/plans':'/api/subscription');
      try { sessionStorage.setItem(cacheKey, JSON.stringify(data)); } catch {}
      if (management) renderAdmin();
      else { renderCustomer(); updateSubscription(data); }
      status.textContent = message;
    } catch(error) {
      status.textContent = error.message;
      if (!data && root.getAttribute('aria-busy') === 'true') {
        root.removeAttribute('aria-busy');
        root.classList.remove('skeleton-stack');
        root.innerHTML = `<div class="empty-state"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i><strong>Plans could not load</strong><p>${esc(error.message)}</p></div>`;
      }
    }
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'plan-dialog';
  document.body.appendChild(dialog);
  function ask(title,fields,label,save) {
    dialog.innerHTML = `<form>
      <h2>${title}</h2>${fields}
      <p role="alert"></p>
      <div class="plan-actions">
        <button type="button" class="btn btn-outline">Cancel</button>
        <button type="submit" class="btn btn-primary">${label}</button>
      </div></form>`;
    const form = dialog.querySelector('form');
    form.querySelector('button').onclick = () => dialog.close();
    form.onsubmit = async event => {
      event.preventDefault();
      const buttons = form.querySelectorAll('button');
      buttons.forEach(b=>b.disabled=true);
      try {
        const message = await save(new FormData(form));
        dialog.close();
        await reload(message);
      } catch(error) {
        form.querySelector('[role=alert]').textContent = error.message;
      } finally { buttons.forEach(b=>b.disabled=false); }
    };
    dialog.showModal();
    return form;
  }
  function editPlan(plan={active:1}) {
    const free = plan.id==='free';
    const form = ask(plan.id?'Edit plan':'Create plan',`
      <label>Plan name<input name="name" required maxlength="40"></label>
      <label>Description<textarea name="description" rows="2" maxlength="160"></textarea></label>
      <label>Price in INR per 30 days<input type="number" name="price" min="0" max="10000000" required ${free?'readonly':''}></label>
      <label>Monthly email limit<input type="number" name="quota" min="1" max="100000000" required></label>
      <label><input type="checkbox" name="active" ${free?'disabled':''}> Available for requests</label>
      <p>Edits apply to current subscribers. Retiring a plan stops new requests and cancels pending requests. Existing access continues until expiry.</p>
    `,'Save plan',async values=>{
      await workspaceRequest('/api/admin/plans',{
        id:plan.id,name:values.get('name'),description:values.get('description'),price:Number(values.get('price')),
        quota:Number(values.get('quota')),active:free||values.has('active')
      });
      return 'Plan saved.';
    });
    for (const field of ['name','description','price','quota']) form.elements[field].value = plan[field] ?? '';
    form.elements.active.checked=Boolean(plan.active);
  }

  let rzpLoading;
  function loadRazorpay() {
    if (window.Razorpay) return Promise.resolve();
    if (rzpLoading) return rzpLoading;
    if (!document.querySelector('link[href="https://checkout.razorpay.com"]')) {
      const pc = document.createElement('link');
      pc.rel = 'preconnect';
      pc.href = 'https://checkout.razorpay.com';
      pc.crossOrigin = 'anonymous';
      document.head.appendChild(pc);
    }
    rzpLoading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'https://checkout.razorpay.com/v1/checkout.js';
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { rzpLoading = null; reject(new Error('Online checkout is temporarily unavailable. Please try again in a moment.')); };
      document.head.appendChild(s);
    });
    return rzpLoading;
  }

  async function payWithRazorpay(planId, button) {
    const prevText = button.textContent;
    button.disabled = true;
    button.textContent = 'Opening checkout…';
    status.textContent = '';
    try {
      const order = await workspaceRequest('/api/subscription/razorpay/order', { plan: planId, coupon: appliedCoupon.code || '' });
      await loadRazorpay();
      const userEmail = typeof getCurrentUserEmail === 'function' ? getCurrentUserEmail() : '';
      const userName = typeof getCurrentUserName === 'function' ? getCurrentUserName() : '';
      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amount,
        currency: order.currency || 'INR',
        name: 'MailPilot Studio',
        description: order.plan?.name || 'Subscription',
        order_id: order.orderId,
        prefill: { name: userName, email: userEmail },
        theme: { color: '#2453dd' },
        handler: async response => {
          try {
            status.textContent = 'Verifying payment & activating your plan…';
            await workspaceRequest('/api/subscription/razorpay/verify', {
              plan: planId,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature
            });
            await reload('Payment verified! Your plan has been upgraded automatically.');
            if (typeof showToast === 'function') showToast('Payment complete! Your new plan is active now.', 'ok');
            window.dispatchEvent(new CustomEvent('mp:plan-updated', { detail: { plan: planId } }));
            if (typeof window.mpBtnTick === 'function') window.mpBtnTick(button, 'Upgraded');
          } catch (err) {
            status.textContent = typeof window.friendlyError === 'function' ? window.friendlyError(err) : (err.message || 'Payment verification failed.');
            if (typeof showToast === 'function') showToast(status.textContent, 'err');
          }
        }
      });
      rzp.on('payment.failed', resp => {
        status.textContent = resp?.error?.description || 'Payment failed or was cancelled.';
        if (typeof showToast === 'function') showToast(status.textContent, 'warn');
      });
      rzp.open();
    } catch (error) {
      status.textContent = typeof window.friendlyError === 'function' ? window.friendlyError(error) : (error.message || 'Checkout could not open right now. Please try again.');
      if (typeof showToast === 'function') showToast(status.textContent, 'err');
    } finally {
      button.disabled = false;
      button.textContent = prevText;
    }
  }

  root.addEventListener('click',event=>{
    const button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'btn-apply-coupon') {
      const code = (document.getElementById('mp-coupon-input')?.value || '').trim().toUpperCase();
      if (!code) {
        couponFeedback = { type: 'warn', text: 'Enter a coupon code first.', value: '' };
        renderCustomer();
        showToast('Enter a coupon code first.', 'warn');
        return;
      }
      button.disabled = true;
      button.textContent = 'Checking…';
      void (async () => {
        try {
          const res = await workspaceRequest('/api/subscription/coupon/validate', { code });
          appliedCoupon = { code: res.code, percent: res.percent };
          couponFeedback = { type: '', text: '', value: '' };
          renderCustomer();
          showToast(`Coupon ${res.code} applied — ${res.percent}% off!`);
        } catch (err) {
          const msg = err?.message || 'Invalid or expired coupon code.';
          couponFeedback = { type: 'err', text: `✕ ${msg}`, value: code };
          renderCustomer();
          showToast(msg, 'err');
        }
      })();
      return;
    }
    if (button.id === 'btn-remove-coupon') {
      appliedCoupon = { code: '', percent: 0 };
      couponFeedback = { type: '', text: '', value: '' };
      renderCustomer();
      showToast('Coupon removed.');
      return;
    }
    if (button.id === 'btn-copy-ref-link') {
      const input = document.getElementById('mp-ref-link');
      const link = input?.value || '';
      if (link) {
        navigator.clipboard?.writeText(link).catch(() => { input?.select?.(); });
        if (typeof window.mpBtnTick === 'function') window.mpBtnTick(button, 'Copied');
        if (typeof showToast === 'function') showToast('Referral link copied! Share it to earn +10 bonus emails.');
      }
      return;
    }
    if (button.id === 'btn-open-custom-plan-form' && typeof window.openInquiryForm === 'function') {
      window.openInquiryForm('custom-plan');
      return;
    }
    const {edit,request,action,pay,deletePlan,deleteName} = button.dataset;
    if (deletePlan) {
      void (async () => {
        const ok = typeof window.mpConfirm === 'function'
          ? await window.mpConfirm({ title: `Delete ${deleteName || deletePlan}?`, message: 'This permanently removes the retired plan.', confirmText: 'Delete plan', danger: true })
          : confirm(`Delete ${deleteName || deletePlan}?`);
        if (!ok) return;
        try {
          await workspaceRequest('/api/admin/plans/' + encodeURIComponent(deletePlan), { method: 'DELETE' });
          await load(`Deleted plan "${deleteName || deletePlan}".`);
        } catch (err) {
          status.textContent = err?.message || 'Could not delete plan.';
          if (typeof showToast === 'function') showToast(status.textContent, 'err');
        }
      })();
      return;
    }
    if (pay) { void payWithRazorpay(pay, button); return; }
    if (edit) editPlan(data.plans.find(p=>p.id===edit));
    if (request === '') {
      ask('Cancel pending request?', '<p>Your current subscription will stay unchanged.</p>', 'Cancel request', async () => {
        await workspaceRequest('/api/subscription/request', { plan: null });
        return 'Request cancelled.';
      });
    }
    if (action) {
      const account = data.accounts[button.closest('tr').dataset.account];
      const label = {approve:'Approve',decline:'Decline',assign:'Assign'}[action];
      ask(label+' subscription',`
        <p>${window.contactEmailMarkup(account.email)}</p>
        ${action==='assign'? `<label>Plan<select name="plan" required><option value="">Choose a plan</option>${data.plans.filter(p=>p.active).map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>` :
        `<p>${label} the request for ${esc(data.plans.find(p=>p.id===account.requested)?.name)}?</p>`}
        <p>No payment is processed here. Changes apply immediately.</p>`,label,async values=>{
          await workspaceRequest('/api/admin/subscriptions',{userId:account.id,action,plan:values.get('plan')||account.requested});
          return 'Subscription updated.';
        });
    }
  });
  root.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target.id === 'mp-coupon-input') {
      event.preventDefault();
      root.querySelector('#btn-apply-coupon')?.click();
    }
  });
  root.addEventListener('input', event => {
    if (event.target.id === 'mp-coupon-input' && couponFeedback.text) {
      couponFeedback = { type: '', text: '', value: '' };
      const msg = root.querySelector('#mp-coupon-msg');
      if (msg) msg.remove();
      const bar = root.querySelector('.coupon-bar');
      if (bar) bar.style.borderColor = 'var(--border)';
      event.target.style.borderColor = 'var(--border2)';
      event.target.setAttribute('aria-invalid', 'false');
    }
  });
  if (management) {
    document.getElementById('new-plan').onclick = ()=>editPlan();
    document.getElementById('refresh-plans').onclick = ()=>reload('Plans refreshed.');
    window.loadAdminPlans = () => reload();
  } else document.addEventListener('DOMContentLoaded',()=>reload());
})();
