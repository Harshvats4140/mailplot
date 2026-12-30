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
    const mainEl = document.querySelector('#main-content') || document.querySelector('.mp-main');
    const appBody = document.querySelector('.app-body');
    const host = mainEl || (appBody && getComputedStyle(appBody).flexDirection !== 'row' ? appBody : null) || document.querySelector('main') || document.body;
    if (!host) return;

    if (!document.getElementById('mp-saas-footer-style')) {
      const style = document.createElement('style');
      style.id = 'mp-saas-footer-style';
      style.textContent = `
        .mp-saas-footer{flex:0 0 auto;width:100%;box-sizing:border-box;position:relative;z-index:2;margin-top:32px;padding:28px clamp(16px,2.5vw,32px) 22px;border-top:1px solid var(--border,#e5e7eb);background:var(--bg2,#fff);color:var(--text2,#4b5563);font-size:13px;line-height:1.5}
        body:not(.view-composer) .app-body > .tab-panel.active{flex:0 0 auto;height:auto}
        .mp-saas-footer-grid{display:grid;grid-template-columns:1.4fr repeat(3,minmax(0,1fr));gap:24px;max-width:1360px;margin:0 auto}
        .mp-saas-footer h4{margin:0 0 10px;font-size:12px;font-weight:750;letter-spacing:.05em;text-transform:uppercase;color:var(--text,#111827)}
        .mp-saas-footer ul{list-style:none;margin:0;padding:0;display:grid;gap:7px}
        .mp-saas-footer a{color:var(--text2,#4b5563);text-decoration:none}
        .mp-saas-footer a:hover{color:var(--accent,#2453dd);text-decoration:underline}
        .mp-saas-footer-brand strong{display:block;font-size:15px;color:var(--text,#111827);margin-bottom:4px}
        .mp-saas-footer-brand p{margin:0;max-width:260px;font-size:12.5px}
        .mp-saas-footer-bottom{max-width:1360px;margin:20px auto 0;padding-top:14px;border-top:1px solid var(--border,#e5e7eb);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px 16px;font-size:12px}
        .mp-saas-footer-bottom nav{display:flex;flex-wrap:wrap;gap:6px 14px}
        @media(max-width:860px){.mp-saas-footer-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
        @media(max-width:520px){.mp-saas-footer-grid{grid-template-columns:1fr}.mp-saas-footer{padding-bottom:84px}}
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
            <li><a href="mailto:ascentcircle.official@gmail.com?subject=Event%20Sponsorship%20Request">Ask for event sponsorship</a></li>
            <li><a href="mailto:ascentcircle.official@gmail.com?subject=Custom%20MailPilot%20Plan%20%26%20Service">Custom plan &amp; service</a></li>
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
            <li><a href="upi://pay?pa=harshvats4140@oksbi&amp;pn=MailPilot%20Studio&amp;cu=INR&amp;tn=Coffee%20for%20MailPilot%20Studio">Support MailPilot (UPI)</a></li>
          </ul>
        </div>
      </div>
      <div class="mp-saas-footer-bottom">
        <span>© ${year} MailPilot Studio · Powered by Ascent Circle</span>
        <nav aria-label="Footer legal">
          <a href="terms.html">Terms of Service</a>
          <a href="privacy.html">Privacy Policy</a>
          <a href="plans.html">Plans</a>
        </nav>
      </div>
    `;
    host.append(footer);
  };

  const initialize = () => {
    updateCopyrightYear();
    addAscentCircleLinks();
    setTimeout(addWorkspaceFooter, 0);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
  else initialize();
})();
