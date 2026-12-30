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

  const initialize = () => {
    updateCopyrightYear();
    addAscentCircleLinks();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
  else initialize();
})();
