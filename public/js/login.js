/* ── TOAST ─────────────────────────────── */
function showToastLocal(msg, type = 'ok') {
  const t = document.getElementById('toast');
  t.querySelector('#toast-msg').textContent = msg;
  t.setAttribute('role', type === 'err' ? 'alert' : 'status');
  t.setAttribute('aria-live', type === 'err' ? 'assertive' : 'polite');
  t.setAttribute('aria-atomic', 'true');
  t.querySelector('i').className = `fa-solid fa-${type === 'ok' ? 'circle-check' : type === 'err' ? 'circle-xmark' : 'triangle-exclamation'}`;
  t.className = `toast show ${type}`;
  clearTimeout(t._t);
  t._t = setTimeout(() => { t.className = 'toast'; }, 3500);
}

/* ── LOGIN SUBMIT ───────────────────────── */
async function handleLoginSubmit() {
  const email  = document.getElementById('login-email').value.trim();
  const pw     = document.getElementById('login-password').value;
  const btn    = document.getElementById('btn-login-submit');

  if (!email || !pw) { showToastLocal('Please fill in all fields', 'err'); return; }

  // Ensure Supabase config is loaded
  await loadSupabaseConfig();

  btn.disabled = true;
  const orig = btn.innerHTML;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Signing in...';

  try {
    await loadSupabaseConfig();
    const client = initSupabaseClient();
    if (!client) throw new Error('Sign-in server unavailable. Start MailPilot with npm start and try again.');
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password: pw
    });
    if (error) throw error;

    showToastLocal('Welcome back! Redirecting...', 'ok');
    setTimeout(() => { window.location.href = 'dashboard.html'; }, 1000);
  } catch (err) {
    showToastLocal(err.message || 'Sign in failed', 'err');
    btn.disabled = false;
    btn.innerHTML = orig;
  }
}

/* ── GOOGLE LOGIN ───────────────────────── */
async function handleGoogleLogin() {
  const btn = document.getElementById('btn-google-login');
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
    showToastLocal(err.message || 'Google sign-in failed', 'err');
    btn.disabled = false;
    btn.innerHTML = '<img src="assets/google.svg" alt=""> Continue with Google';
  }
}

/* ── FORGOT PASSWORD ────────────────────── */
async function handleForgotPassword(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value.trim();
  if (!email) { showToastLocal('Enter your email above first', 'warn'); return; }
  const cooldownKey = 'mf_reset_cd_' + email.toLowerCase();
  const lastSent = Number(localStorage.getItem(cooldownKey) || 0);
  const waitLeft = Math.ceil((lastSent + 60000 - Date.now()) / 1000);
  if (waitLeft > 0) {
    showToastLocal(`Please wait ${waitLeft}s before requesting another reset email.`, 'warn');
    return;
  }
  const link = e.currentTarget;
  if (link) link.style.pointerEvents = 'none';
  try {
    await loadSupabaseConfig();
    const client = initSupabaseClient();
    if (!client) throw new Error('Sign-in server unavailable. Start MailPilot with npm start and try again.');
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + '/login.html'
    });
    if (error) throw error;
    localStorage.setItem(cooldownKey, String(Date.now()));
    showToastLocal('Password reset link sent to your email. You can resend in 60s.', 'ok');
  } catch (err) {
    const raw = String(err?.message || '');
    if (/error sending recovery email/i.test(raw)) {
      showToastLocal('Could not send reset email right now. If you signed up with Google, click "Continue with Google" instead.', 'err');
    } else if (/rate limit|too many/i.test(raw)) {
      showToastLocal('Too many reset requests. Please wait a minute and try again.', 'warn');
    } else {
      showToastLocal(raw || 'Could not send reset email.', 'err');
    }
  } finally {
    if (link) setTimeout(() => { link.style.pointerEvents = ''; }, 3000);
  }
}

/* ── RECOVERY HANDLING ──────────────────── */
function showRecoveryUI() {
  // Hide standard login fields
  const stdHeader = document.getElementById('standard-header');
  if (stdHeader) stdHeader.style.display = 'none';

  const gLogin = document.getElementById('btn-google-login');
  if (gLogin) gLogin.style.display = 'none';

  const divider = document.getElementById('login-divider');
  if (divider) divider.style.display = 'none';

  const lForm = document.getElementById('login-form');
  if (lForm) lForm.style.display = 'none';

  const regLink = document.querySelector('.register-link');
  if (regLink) regLink.style.display = 'none';

  // Show recovery fields
  const recHeader = document.getElementById('recovery-header');
  if (recHeader) recHeader.style.display = 'block';

  const recForm = document.getElementById('recovery-form');
  if (recForm) recForm.style.display = 'flex';
}

document.addEventListener('DOMContentLoaded', async () => {
  const isRecovery = window.location.hash.includes('type=recovery') || window.location.search.includes('type=recovery');
  if (isRecovery) {
    showRecoveryUI();
  }

  await loadSupabaseConfig();
  const client = initSupabaseClient();
  if (client) {
    client.auth.onAuthStateChange(async (event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        showRecoveryUI();
      }
    });
  }
});

async function handleRecoverySubmit() {
  const password = document.getElementById('recovery-password').value;
  const confirmPassword = document.getElementById('recovery-confirm-password').value;
  const btn = document.getElementById('btn-recovery-submit');

  if (!password || !confirmPassword) {
    showToastLocal('Please enter all fields', 'err');
    return;
  }
  if (password !== confirmPassword) {
    showToastLocal('Passwords do not match', 'err');
    return;
  }

  btn.disabled = true;
  const orig = btn.innerHTML;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Updating...';

  try {
    await loadSupabaseConfig();
    const client = initSupabaseClient();
    if (!client) throw new Error('Supabase client not initialized');

    const { data, error } = await client.auth.updateUser({ password: password });
    if (error) throw error;

    showToastLocal('Password updated successfully! Redirecting...', 'ok');
    setTimeout(() => {
      window.location.href = 'dashboard.html';
    }, 1500);
  } catch (err) {
    showToastLocal(err.message || 'Failed to update password', 'err');
    btn.disabled = false;
    btn.innerHTML = orig;
  }
}

document.getElementById('btn-google-login').addEventListener('click', handleGoogleLogin);
document.querySelector('.forgot-link').addEventListener('click', handleForgotPassword);
document.getElementById('login-form').addEventListener('submit', event => {
  event.preventDefault();
  handleLoginSubmit();
});
document.getElementById('recovery-form').addEventListener('submit', event => {
  event.preventDefault();
  handleRecoverySubmit();
});
