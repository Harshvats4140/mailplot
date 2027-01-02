/* ── TOAST ─────────────────────────────────────────── */
function showToast(msg, type = 'ok') {
  const t = document.getElementById('toast');
  t.querySelector('#toast-msg').textContent = msg;
  t.querySelector('i').className = `fa-solid fa-${type === 'ok' ? 'circle-check' : type === 'err' ? 'circle-xmark' : 'triangle-exclamation'}`;
  t.className = `toast show ${type}`;
  clearTimeout(t._t);
  t._t = setTimeout(() => { t.className = 'toast'; }, 3500);
}

/* ── EMAIL VALIDATION ──────────────────────────────── */
function validateEmail(input) {
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim());
  input.classList.toggle('valid', valid && input.value.length > 0);
  input.classList.toggle('invalid', !valid && input.value.length > 0);
}

/* ── CONFIRM PASSWORD ──────────────────────────────── */
function validateConfirm(input) {
  const pw = document.getElementById('reg-password').value;
  const match = input.value === pw && input.value.length > 0;
  input.classList.toggle('valid', match);
  input.classList.toggle('invalid', !match && input.value.length > 0);
}

/* ── PASSWORD STRENGTH METER ───────────────────────── */
function checkStrength(val) {
  const bars = [
    document.getElementById('sb1'),
    document.getElementById('sb2'),
    document.getElementById('sb3'),
    document.getElementById('sb4'),
  ];
  const label = document.getElementById('strength-label');

  let score = 0;
  if (val.length >= 8)  score++;
  if (/[A-Z]/.test(val)) score++;
  if (/[0-9]/.test(val)) score++;
  if (/[^A-Za-z0-9]/.test(val)) score++;

  const classes = ['', 'active-weak', 'active-fair', 'active-fair', 'active-strong'];
  const labels  = ['', 'Weak', 'Fair', 'Good', 'Strong'];
  const colors  = ['', '#f85149', '#f5a623', '#f5a623', '#2ea043'];

  bars.forEach((b, i) => {
    b.className = 'strength-bar';
    if (i < score) b.classList.add(classes[score]);
  });

  label.textContent = val.length ? labels[score] : '';
  label.style.color = colors[score];
}

function areSignupsPaused() {
  try {
    const ps = JSON.parse(localStorage.getItem('mf_platform_settings') || '{}') || {};
    return ps.allowSignups === false;
  } catch {
    return false;
  }
}

/* ── GOOGLE REGISTER ───────────────────────────────── */
async function handleGoogleRegister() {
  if (areSignupsPaused()) {
    showToast('New registrations are temporarily paused. Please sign in instead.', 'err');
    return;
  }
  const btn = document.getElementById('btn-google');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Connecting...';
  try {
    await loadSupabaseConfig();
    const client = initSupabaseClient();
    if (!client) throw new Error('Sign-in server unavailable. Start MailPilot with npm start and try again.');
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + '/dashboard.html' }
    });
    if (error) throw error;
  } catch (err) {
    showToast(err.message || 'Google sign-in failed', 'err');
    btn.disabled = false;
    btn.innerHTML = '<img src="assets/google.svg" alt=""> Continue with Google';
  }
}

/* ── FORM SUBMIT ───────────────────────────────────── */
async function handleRegisterSubmit() {
  const name    = document.getElementById('full-name').value.trim();
  const org     = document.getElementById('org-name').value.trim();
  const email   = document.getElementById('reg-email').value.trim();
  const pw      = document.getElementById('reg-password').value;
  const confirm = document.getElementById('reg-confirm').value;
  if (email) {
    try {
      const last = Number(localStorage.getItem('mf_signup_cd_' + email.toLowerCase()) || 0);
      const waitLeft = Math.ceil((last + 60000 - Date.now()) / 1000);
      if (waitLeft > 0) {
        showToast(`Please wait ${waitLeft}s before submitting another signup request for this email.`, 'warn');
        return;
      }
    } catch {}
  }
  const terms   = document.getElementById('terms-check').checked;
  const btn     = document.getElementById('btn-submit');

  // Client-side validation
  if (!name)  { showToast('Please enter your full name', 'err'); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showToast('Please enter a valid email', 'err'); return; }
  if (pw.length < 8) { showToast('Password must be at least 8 characters', 'err'); return; }
  if (pw !== confirm) { showToast('Passwords do not match', 'err'); return; }
  if (!terms) { showToast('Please accept the terms to continue', 'warn'); return; }

  btn.disabled = true;
  const orig = btn.innerHTML;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Creating Account...';

  try {
    await loadSupabaseConfig();
    const client = initSupabaseClient();
    if (!client) throw new Error('Sign-in server unavailable. Start MailPilot with npm start and try again.');

    const { data, error } = await client.auth.signUp({
      email,
      password: pw,
      options: {
        data: {
          full_name: name,
          organization: org
        },
        emailRedirectTo: window.location.origin + '/login.html'
      }
    });

    if (error) throw error;

    try { localStorage.setItem('mf_signup_cd_' + email.toLowerCase(), String(Date.now())); } catch {}

    if (data?.user && !data.session) {
      const alreadyExists = Array.isArray(data.user.identities) && data.user.identities.length === 0;
      if (alreadyExists) {
        showToast('This email may already be registered. Please sign in or use Forgot Password.', 'warn');
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-right-to-bracket"></i> Already Registered — Sign In';
      } else {
        showToast('Account created! Check your email to confirm (including spam folder).', 'ok');
        btn.innerHTML = '<i class="fa-solid fa-envelope-circle-check"></i> Check Your Email';
      }
    } else {
      // Auto-confirmed (email confirm disabled in Supabase dashboard)
      showToast('Account created! Signing you in...', 'ok');
      setTimeout(() => { window.location.href = 'dashboard.html'; }, 1200);
    }
  } catch (err) {
    showToast(err.message || 'Registration failed', 'err');
    btn.disabled = false;
    btn.innerHTML = orig;
  }
}

document.getElementById('btn-google').addEventListener('click', handleGoogleRegister);
document.getElementById('reg-email').addEventListener('input', e => validateEmail(e.target));
document.getElementById('reg-password').addEventListener('input', e => checkStrength(e.target.value));
document.getElementById('reg-confirm').addEventListener('input', e => validateConfirm(e.target));
document.getElementById('register-form').addEventListener('submit', event => {
  event.preventDefault();
  if (areSignupsPaused()) {
    showToast('New registrations are temporarily paused. Please sign in instead.', 'err');
    return;
  }
  handleRegisterSubmit();
});

if (areSignupsPaused()) {
  const form = document.getElementById('register-form');
  const gBtn = document.getElementById('btn-google');
  if (gBtn) {
    gBtn.disabled = true;
    gBtn.style.opacity = '0.55';
    gBtn.style.cursor = 'not-allowed';
  }
  if (form) {
    const notice = document.createElement('div');
    notice.setAttribute('role', 'alert');
    notice.style.cssText = 'background:rgba(210,153,34,0.14);border:1px solid rgba(210,153,34,0.4);color:inherit;border-radius:10px;padding:10px 12px;font-size:13px;line-height:1.45;margin-bottom:14px';
    notice.innerHTML = '<strong>New signups are temporarily paused.</strong> Already have an account? <a href="login.html" style="color:var(--accent,#2453dd);font-weight:600">Sign in here</a>.';
    const anchor = gBtn || form;
    anchor.parentNode.insertBefore(notice, anchor);
    form.querySelectorAll('input, button[type="submit"]').forEach(el => {
      el.disabled = true;
    });
  }
}
