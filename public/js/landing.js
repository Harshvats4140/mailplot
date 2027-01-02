// Forward Supabase OAuth / password recovery callbacks straight to login.html
if (location.hash.includes('access_token=') || location.hash.includes('type=recovery') || location.search.includes('type=recovery')) {
  location.replace('login.html' + location.search + location.hash);
}

const menu = document.getElementById('site-links');
const toggle = document.getElementById('nav-toggle');
function setNavigation(open) {
  menu.classList.toggle('expanded', open);
  toggle.setAttribute('aria-expanded', String(open));
  if (open) menu.querySelector('a')?.focus({ preventScroll: true });
}
toggle.addEventListener('click', () => setNavigation(!menu.classList.contains('expanded')));
window.matchMedia('(max-width: 760px)').addEventListener('change', () => setNavigation(false));
document.addEventListener('focusin', event => {
  if (!menu.contains(event.target) && !toggle.contains(event.target)) setNavigation(false);
});
document.addEventListener('click', event => {
  if (!toggle.contains(event.target)) setNavigation(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.classList.contains('expanded')) {
    setNavigation(false);
    toggle.focus();
  }
});

// Dark / Light mode toggle on landing page (shares theme with workspace)
const themeBtn = document.getElementById('lp-theme-toggle');
function syncThemeBtn() {
  if (!themeBtn) return;
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  const useEl = themeBtn.querySelector('use');
  if (useEl) useEl.setAttribute('href', 'assets/icons.svg#' + (isDark ? 'sun' : 'moon'));
  themeBtn.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
  themeBtn.setAttribute('title', isDark ? 'Switch to light mode' : 'Switch to dark mode');
}
if (themeBtn) {
  syncThemeBtn();
  themeBtn.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('mf_theme', next); localStorage.setItem('theme', next); } catch {}
    syncThemeBtn();
  });
}

// Interactive FAQ category filter chips
const faqChips = document.querySelectorAll('.lp2-faq-chip');
const faqItems = document.querySelectorAll('#faq details[data-cat]');
faqChips.forEach(chip => {
  chip.addEventListener('click', () => {
    faqChips.forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    const cat = chip.dataset.cat;
    faqItems.forEach(item => {
      item.hidden = cat !== 'all' && item.dataset.cat !== cat;
    });
  });
});

// If already signed in, swap header CTAs to Dashboard
try {
  const s = JSON.parse(localStorage.getItem('mf_session') || '{}');
  if (s?.user?.email) {
    const login = document.getElementById('lp-login-btn');
    const cta = document.getElementById('lp-cta-btn');
    if (login) { login.href = 'dashboard.html'; login.textContent = 'Dashboard'; }
    for (const link of [cta, ...document.querySelectorAll('.start-link,#mobile-start')]) {
      link.href = 'composer.html';
      link.firstChild.textContent = 'Open composer ';
    }
  }
} catch {}
