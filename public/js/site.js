(() => {
  const socialLinks = [
    { label: 'LinkedIn', href: 'https://www.linkedin.com/company/the-ascent-circle' },
    { label: 'Instagram', href: 'https://www.instagram.com/ascent_circle' },
    { label: 'WhatsApp community', href: 'https://chat.whatsapp.com/J418QS1U5nHAwemLw2TWXs' },
    { label: 'Custom plan & service', href: 'mailto:ascentcircle.official@gmail.com?subject=Custom%20MailPilot%20Plan%20%26%20Service' },
    { label: 'Event sponsorship', href: 'mailto:ascentcircle.official@gmail.com?subject=Event%20Sponsorship%20Request' },
    { label: 'Call 8708083952', href: 'tel:+918708083952' },
    { label: 'Email us', href: 'mailto:ascentcircle.official@gmail.com' },
    { label: 'Support MailPilot (UPI)', href: 'upi://pay?pa=harshvats4140@oksbi&pn=MailPilot%20Studio&cu=INR&tn=Coffee%20for%20MailPilot%20Studio' }
  ];

  const updateCopyrightYear = () => {
    const year = String(new Date().getFullYear());
    document.querySelectorAll('.copyright-year').forEach(node => { node.textContent = year; });
  };

  const addAscentCircleLinks = () => {
    document.querySelectorAll('footer').forEach(footer => {
      if (footer.closest('#mp-sidebar') || footer.id === 'mp-saas-footer') return;
      if (footer.querySelector('.brand-footer-socials')) return;
      const nav = document.createElement('nav');
      nav.className = 'brand-footer-socials';
      nav.setAttribute('aria-label', 'Ascent Circle social links');
      socialLinks.forEach(({ label, href }) => {
        const link = document.createElement('a');
        link.href = href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = label;
        nav.append(link);
      });
      footer.append(nav);
    });
  };

  const addWorkspaceFooter = () => {
    // Only inject on workspace pages that have the sidebar and don't already have a main page footer
    if (!document.getElementById('mp-sidebar')) return;
    if (document.body.classList.contains('view-composer')) return;
    if (document.getElementById('mp-saas-footer')) return;
    const host =
      document.querySelector('.members-page') ||
      document.querySelector('.stats-page') ||
      document.querySelector('.broadcast-page') ||
      document.querySelector('.plan-page') ||
      document.querySelector('.studio-page') ||
      document.querySelector('.guide-page') ||
      document.querySelector('.support-page') ||
      document.querySelector('#main-content') ||
      document.querySelector('.mp-main') ||
      document.querySelector('.dashboard') ||
      (() => {
        const ab = document.querySelector('.app-body');
        return ab && getComputedStyle(ab).flexDirection !== 'row' ? ab : null;
      })();
    if (!host) return;

    if (!document.getElementById('mp-saas-footer-style')) {
      const style = document.createElement('style');
      style.id = 'mp-saas-footer-style';
      style.textContent = `
        .mp-saas-footer{flex:0 0 auto;width:100%;min-width:0;max-width:100%;box-sizing:border-box;overflow:hidden;position:relative;z-index:2;margin-top:32px;padding:28px clamp(16px,4vw,28px) 22px;border-top:1px solid var(--border,#e5e7eb);background:var(--bg2,#fff);color:var(--text2,#4b5563);font-size:13px;line-height:1.5}
        body:not(.view-composer) .app-body > .tab-panel.active{flex:0 0 auto;height:auto}
        .mp-saas-footer-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px 22px;width:100%;max-width:1360px;margin:0 auto;box-sizing:border-box}
        .mp-saas-footer-grid > div{min-width:0;overflow-wrap:anywhere}
        .mp-saas-footer h4{margin:0 0 10px;font-size:11.5px;font-weight:750;letter-spacing:.06em;text-transform:uppercase;color:var(--text,#111827)}
        .mp-saas-footer ul{list-style:none;margin:0;padding:0;display:grid;gap:8px;min-width:0}
        .mp-saas-footer li{min-width:0;overflow-wrap:anywhere}
        .mp-saas-footer a{color:var(--text2,#4b5563);text-decoration:none;display:inline-block;max-width:100%;overflow-wrap:anywhere;word-break:break-word}
        .mp-saas-footer a:hover{color:var(--accent,#2453dd);text-decoration:underline}
        .mp-saas-footer-brand strong{display:block;font-size:15px;color:var(--text,#111827);margin-bottom:6px}
        .mp-saas-footer-brand p{margin:0;max-width:260px;font-size:12.5px;line-height:1.55}
        .mp-saas-footer-bottom{width:100%;max-width:1360px;margin:22px auto 0;padding-top:14px;border-top:1px solid var(--border,#e5e7eb);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px 18px;font-size:12px;box-sizing:border-box}
        .mp-saas-footer-bottom nav{display:flex;flex-wrap:wrap;align-items:center;gap:8px 16px}
        @media(max-width:1024px){.mp-saas-footer-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 20px}}
        @media(max-width:640px){
          .mp-saas-footer{margin-top:24px;padding:24px 16px 92px}
          .mp-saas-footer-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 16px}
          .mp-saas-footer-brand{grid-column:1 / -1;padding-bottom:14px;border-bottom:1px solid var(--border,#e5e7eb)}
          .mp-saas-footer-brand p{max-width:100%}
          .mp-saas-footer-grid > div:last-child{grid-column:1 / -1;padding-top:14px;border-top:1px solid var(--border,#e5e7eb)}
          .mp-saas-footer-grid > div:last-child ul{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 14px}
          .mp-saas-footer-grid > div:last-child li:has(a[href^="mailto:"]){grid-column:1 / -1}
          .mp-saas-footer h4{font-size:11px;margin-bottom:8px}
          .mp-saas-footer ul{gap:7px}
          .mp-saas-footer-bottom{flex-direction:column;align-items:flex-start;gap:10px;margin-top:16px;padding-top:14px}
          .mp-saas-footer-bottom nav{gap:6px 14px}
          .mp-saas-footer a{padding:2px 0;font-size:12.5px}
        }
      `;
      document.head.appendChild(style);
    }

    const year = String(new Date().getFullYear());
    const footer = document.createElement('footer');
    footer.id = 'mp-saas-footer';
    footer.className = 'mp-saas-footer';
    footer.innerHTML = `
      <div class="mp-saas-footer-grid">
        <div class="mp-saas-footer-brand">
          <strong>MailPilot Studio</strong>
          <p>Powered by <a href="https://ascentcircle.in" target="_blank" rel="noopener noreferrer">Ascent Circle</a>. Design, send, and track email campaigns effortlessly.</p>
        </div>
        <div>
          <h4>Product</h4>
          <ul>
            <li><a href="dashboard.html">Dashboard</a></li>
            <li><a href="composer.html">Composer</a></li>
            <li><a href="template.html">Templates</a></li>
            <li><a href="broadcast.html">Broadcast</a></li>
            <li><a href="studio.html">Campaign tools</a></li>
            <li><a href="plans.html">Plans &amp; pricing</a></li>
          </ul>
        </div>
        <div>
          <h4>Community &amp; Events</h4>
          <ul>
            <li><a href="#" data-inquiry="sponsorship">Ask for event sponsorship</a></li>
            <li><a href="#" data-inquiry="custom-plan">Custom plan &amp; service</a></li>
            <li><a href="https://www.linkedin.com/company/the-ascent-circle" target="_blank" rel="noopener noreferrer">LinkedIn</a></li>
            <li><a href="https://www.instagram.com/ascent_circle" target="_blank" rel="noopener noreferrer">Instagram</a></li>
            <li><a href="https://chat.whatsapp.com/J418QS1U5nHAwemLw2TWXs" target="_blank" rel="noopener noreferrer">WhatsApp community</a></li>
          </ul>
        </div>
        <div>
          <h4>Contact &amp; Support</h4>
          <ul>
            <li><a href="tel:+918708083952">Call: 8708083952</a></li>
            <li><a href="https://wa.me/918708083952" target="_blank" rel="noopener noreferrer">WhatsApp support</a></li>
            <li><a href="mailto:ascentcircle.official@gmail.com">ascentcircle.official@gmail.com</a></li>
            <li><a href="guide.html">Getting started guide</a></li>
            <li><a href="support.html">Help &amp; Support</a></li>
          </ul>
        </div>
      </div>
      <div class="mp-saas-footer-bottom">
        <span>© ${year} MailPilot Studio · Powered by Ascent Circle</span>
        <nav aria-label="Footer legal">
          <a href="about.html">About</a>
          <a href="terms.html">Terms of Service</a>
          <a href="privacy.html">Privacy Policy</a>
          <a href="refund.html">Refund &amp; Cancellation</a>
          <a href="plans.html">Plans</a>
        </nav>
      </div>
    `;
    footer.querySelectorAll('[data-inquiry]').forEach(link => {
      link.addEventListener('click', e => {
        e.preventDefault();
        window.openInquiryForm(link.dataset.inquiry);
      });
    });
    host.append(footer);
  };

  window.openInquiryForm = (type = 'custom-plan') => {
    const isSponsor = type === 'sponsorship';
    const title = isSponsor ? 'Request Event Sponsorship' : 'Request Custom Plan & Service';
    const desc = isSponsor
      ? 'Tell us about your event and expected audience. We’ll review it and reply shortly.'
      : 'Tell us your expected email volume, custom templates, or service needs and we’ll tailor a plan for you.';
    const dlg = document.createElement('dialog');
    dlg.style.cssText = 'margin:auto;padding:0;border:0;background:transparent;max-width:min(100vw - 32px,460px);width:100%';
    dlg.innerHTML = `<form style="background:var(--bg2,#fff);color:var(--text,#111827);border:1px solid var(--border,#e5e7eb);border-radius:16px;padding:22px;display:grid;gap:12px;box-shadow:0 20px 50px rgba(0,0,0,.25)">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
        <h3 style="margin:0;font-size:17px">${title}</h3>
        <button type="button" data-inq-close style="border:0;background:transparent;font-size:20px;cursor:pointer;color:var(--text2,#6b7280)" aria-label="Close">×</button>
      </div>
      <p style="margin:0;font-size:13px;color:var(--text2,#4b5563);line-height:1.45">${desc}</p>
      <label style="display:grid;gap:4px;font-size:12.5px;font-weight:600">Full Name<input name="name" required maxlength="100" placeholder="Your name" style="padding:9px 11px;border:1px solid var(--border,#d1d5db);border-radius:9px;background:var(--bg,#f9fafb);color:inherit;font:inherit"></label>
      <label style="display:grid;gap:4px;font-size:12.5px;font-weight:600">Email<input name="email" type="email" required maxlength="160" placeholder="you@example.com" style="padding:9px 11px;border:1px solid var(--border,#d1d5db);border-radius:9px;background:var(--bg,#f9fafb);color:inherit;font:inherit"></label>
      <label style="display:grid;gap:4px;font-size:12.5px;font-weight:600">Phone / WhatsApp<input name="phone" maxlength="30" placeholder="+91 ..." style="padding:9px 11px;border:1px solid var(--border,#d1d5db);border-radius:9px;background:var(--bg,#f9fafb);color:inherit;font:inherit"></label>
      <label style="display:grid;gap:4px;font-size:12.5px;font-weight:600">${isSponsor ? 'Event / College / Organization' : 'Organization / Brand'}<input name="org" maxlength="140" placeholder="${isSponsor ? 'e.g. TechFest 2027' : 'e.g. Acme Corp'}" style="padding:9px 11px;border:1px solid var(--border,#d1d5db);border-radius:9px;background:var(--bg,#f9fafb);color:inherit;font:inherit"></label>
      <label style="display:grid;gap:4px;font-size:12.5px;font-weight:600">Details<textarea name="message" required rows="3" maxlength="3000" placeholder="${isSponsor ? 'Event date, expected attendees, and how we can collaborate...' : 'Emails/month needed, custom design or setup needs...'}" style="padding:9px 11px;border:1px solid var(--border,#d1d5db);border-radius:9px;background:var(--bg,#f9fafb);color:inherit;font:inherit;resize:vertical"></textarea></label>
      <div data-inq-msg role="alert" style="font-size:12.5px;color:#dc2626;min-height:1em"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn-outline btn-sm" data-inq-close>Cancel</button>
        <button type="submit" class="btn btn-primary btn-sm">Submit request</button>
      </div>
    </form>`;
    document.body.appendChild(dlg);
    const close = () => { try { if (dlg.open) dlg.close(); } catch {} dlg.remove(); };
    dlg.querySelectorAll('[data-inq-close]').forEach(b => b.addEventListener('click', close));
    dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
    const form = dlg.querySelector('form');
    const msg = dlg.querySelector('[data-inq-msg]');
    if (typeof getCurrentUserEmail === 'function') form.elements.email.value = getCurrentUserEmail() || '';
    if (typeof getCurrentUserName === 'function') form.elements.name.value = getCurrentUserName() || '';
    form.addEventListener('submit', async e => {
      e.preventDefault();
      msg.textContent = '';
      msg.style.color = '#dc2626';
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = 'Sending…';
      try {
        const apiBase = window.API_BASE_URL || '';
        const res = await fetch(`${apiBase}/api/inquiries`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: isSponsor ? 'sponsorship' : 'custom-plan',
            name: form.elements.name.value.trim(),
            email: form.elements.email.value.trim(),
            phone: form.elements.phone.value.trim(),
            org: form.elements.org.value.trim(),
            message: form.elements.message.value.trim()
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) throw new Error(data.error || 'Could not submit right now.');
        msg.style.color = '#16a34a';
        msg.textContent = 'Submitted! We received your request and will contact you shortly.';
        if (typeof showToast === 'function') showToast('Request submitted! We’ll get back to you soon.');
        setTimeout(close, 1400);
      } catch (err) {
        msg.textContent = err.message || 'Could not submit right now.';
        btn.disabled = false;
        btn.textContent = 'Submit request';
      }
    });
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  };

  // Capture referral code from ?ref=... and claim automatically once signed in
  try {
    const refParam = new URLSearchParams(location.search).get('ref');
    if (refParam && refParam.length >= 6 && refParam.length <= 120) {
      localStorage.setItem('mp_ref', refParam);
    }
    const pendingRef = localStorage.getItem('mp_ref');
    if (pendingRef && typeof window.workspaceRequest === 'function' && typeof getCurrentUserId === 'function' && getCurrentUserId()) {
      localStorage.removeItem('mp_ref');
      void window.workspaceRequest('/api/referral/claim', { referrerId: pendingRef }).catch(() => {});
    }
  } catch {}

  const showExpiryBanner = async () => {
    try {
      if (!document.getElementById('mp-sidebar')) return;
      if (sessionStorage.getItem('mp_expiry_dismissed') === '1') return;
      if (document.getElementById('mp-expiry-banner')) return;
      if (typeof window.workspaceRequest !== 'function') return;
      let cur = null;
      const cacheKey = 'mp_expiry_cache';
      try {
        const cached = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
        if (cached && cached.ts && (Date.now() - cached.ts) < 5 * 60 * 1000) cur = cached.cur;
      } catch {}
      if (!cur) {
        const sub = await window.workspaceRequest('/api/subscription').catch(() => null);
        cur = sub?.current || null;
        try { sessionStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), cur })); } catch {}
      }
      if (!cur || cur.plan === 'free' || !cur.expires) return;
      const msLeft = Number(cur.expires) - Date.now();
      const daysLeft = Math.ceil(msLeft / 86400000);
      if (daysLeft < 0 || daysLeft > 3) return;
      const host = document.querySelector('.app-body') || document.body;
      const b = document.createElement('div');
      b.id = 'mp-expiry-banner';
      b.setAttribute('role', 'status');
      b.style.cssText = 'box-sizing:border-box;width:100%;max-width:100%;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:10px 18px;background:#fef3c7;border-bottom:1px solid #f59e0b;color:#78350f;font-size:13px;z-index:15;';
      b.innerHTML = `<span><strong>Heads up:</strong> Your paid plan expires in <strong>${daysLeft <= 0 ? 'less than 24 hours' : `${daysLeft} day${daysLeft === 1 ? '' : 's'}`}</strong>. Renew now to keep all features unlocked.</span>
        <span style="display:flex;gap:8px;align-items:center"><a class="btn btn-primary btn-sm" href="plans.html">Renew plan</a><button type="button" id="mp-expiry-close" aria-label="Dismiss" style="border:0;background:transparent;color:#78350f;font-size:18px;cursor:pointer;line-height:1">&times;</button></span>`;
      host.prepend(b);
      b.querySelector('#mp-expiry-close')?.addEventListener('click', () => {
        sessionStorage.setItem('mp_expiry_dismissed', '1');
        b.remove();
      });
    } catch {}
  };

  const loadMotionPolish = () => {
    if (!document.getElementById('mp-ui-motion-css')) {
      const link = document.createElement('link');
      link.id = 'mp-ui-motion-css';
      link.rel = 'stylesheet';
      link.href = '/css/ui-motion.css';
      document.head.append(link);
    }
    if (!document.getElementById('mp-ui-motion-js')) {
      const script = document.createElement('script');
      script.id = 'mp-ui-motion-js';
      script.defer = true;
      script.src = '/js/ui-motion.js';
      document.head.append(script);
    }
  };

  const showCookieConsent = () => {
    const KEY = 'mp_cookie_consent';
    try { if (localStorage.getItem(KEY)) return; } catch { return; }
    if (document.getElementById('mp-cookie-banner')) return;
    const bar = document.createElement('div');
    bar.id = 'mp-cookie-banner';
    bar.setAttribute('role', 'dialog');
    bar.setAttribute('aria-label', 'Cookie consent');
    bar.style.cssText = 'box-sizing:border-box;position:fixed;left:16px;right:16px;bottom:max(16px,env(safe-area-inset-bottom));z-index:10002;max-width:720px;margin:0 auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px 14px;padding:12px 16px;border-radius:14px;background:var(--bg2,#fff);color:var(--text,#111827);border:1px solid var(--border,#d1d5db);box-shadow:0 16px 40px rgba(10,21,59,.2);font-size:13px;line-height:1.45;';
    bar.innerHTML = `
      <span style="flex:1 1 260px;min-width:0">We use essential cookies to keep you signed in and optional cookies for analytics &amp; ads (Google AdSense). Read our <a href="privacy.html" style="color:var(--accent,#2453dd);text-decoration:underline;font-weight:600">Privacy Policy</a>.</span>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <button type="button" data-cookie="essential" style="font:600 12.5px/1 system-ui,-apple-system,sans-serif;padding:9px 14px;border-radius:9px;border:1px solid var(--border2,#cbd5e1);background:var(--bg,#f8fafc);color:var(--text,#111827);cursor:pointer">Essential only</button>
        <button type="button" data-cookie="all" style="font:650 12.5px/1 system-ui,-apple-system,sans-serif;padding:9px 15px;border-radius:9px;border:0;background:#2453dd;color:#fff;cursor:pointer">Accept all</button>
      </div>`;
    bar.querySelectorAll('[data-cookie]').forEach(btn => {
      btn.addEventListener('click', () => {
        try { localStorage.setItem(KEY, btn.dataset.cookie); } catch {}
        bar.remove();
      });
    });
    document.body.append(bar);
  };

  const injectSpeedHints = () => {
    const origins = ['https://mailpilot-studio.onrender.com', 'https://txupfqcyrtjwjveqtfxp.supabase.co'];
    for (const origin of origins) {
      if (!document.querySelector(`link[rel="preconnect"][href="${origin}"]`)) {
        const pc = document.createElement('link');
        pc.rel = 'preconnect';
        pc.href = origin;
        pc.crossOrigin = 'anonymous';
        document.head.appendChild(pc);
      }
    }
    const prefetched = new Set();
    const prefetchLink = e => {
      const a = e.target?.closest?.('a[href]');
      if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
      const raw = a.getAttribute('href') || '';
      if (!raw || raw.startsWith('#') || !/\.html(?:[?#]|$)/.test(raw)) return;
      let url;
      try { url = new URL(a.href, location.href); } catch { return; }
      if (url.origin !== location.origin || url.pathname === location.pathname || prefetched.has(url.pathname)) return;
      prefetched.add(url.pathname);
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.href = url.pathname;
      document.head.appendChild(link);
    };
    document.addEventListener('pointerenter', prefetchLink, { capture: true, passive: true });
    document.addEventListener('touchstart', prefetchLink, { capture: true, passive: true });
  };

  const initialize = () => {
    injectSpeedHints();
    loadMotionPolish();
    updateCopyrightYear();
    addAscentCircleLinks();
    setTimeout(addWorkspaceFooter, 0);
    setTimeout(showCookieConsent, 400);
    setTimeout(showExpiryBanner, 1200);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
  else initialize();
})();
