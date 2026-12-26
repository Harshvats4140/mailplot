const { ADMIN_EMAILS, appendMailPilotBranding } = require('./config');
const { encrypt, decrypt } = require('./crypto');
const { sendGmailApi } = require('./gmailApi');
const { sendOutlookApi } = require('./outlookApi');
const { sendZohoApi } = require('./zohoApi');

const WELCOME_LOGO_URL = 'https://txupfqcyrtjwjveqtfxp.supabase.co/storage/v1/object/public/Mailpilot/icon-192.png';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function buildWelcomeEmailHtml(rawName = 'there') {
  const name = esc(String(rawName || 'there').trim() || 'there');
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  @keyframes mpFloat { 0%,100%{transform:translateY(0) scale(1)} 50%{transform:translateY(-6px) scale(1.03)} }
  @keyframes mpBeam { 0%{background-position:0% 50%} 50%{background-position:100% 50%} 100%{background-position:0% 50%} }
  .mp-logo-3d { animation: mpFloat 3.6s ease-in-out infinite; }
  .mp-beam { background-size: 200% 200%; animation: mpBeam 5s ease infinite; }
</style>
</head>
<body style="margin:0;padding:0;background:#08122b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:linear-gradient(160deg,#060f26 0%,#0f275c 50%,#071433 100%);padding:40px 14px;">
    <tr><td align="center">
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:580px;background:#ffffff;border-radius:24px;overflow:hidden;border:1px solid rgba(155,193,255,0.38);box-shadow:0 28px 65px rgba(2,8,23,0.65),0 10px 0 #122a66;">
        <tr><td class="mp-beam" style="height:6px;line-height:6px;font-size:0;background:linear-gradient(90deg,#2453dd,#56d4ff,#ffdf6b,#2453dd);">&nbsp;</td></tr>
        <tr>
          <td align="center" style="background:linear-gradient(145deg,#0d2359 0%,#153b8f 60%,#0a1b47 100%);padding:38px 28px 34px;">
            <div class="mp-logo-3d" style="display:inline-block;padding:10px;border-radius:22px;background:linear-gradient(145deg,rgba(255,255,255,0.22),rgba(255,255,255,0.06));border:1px solid rgba(255,255,255,0.32);box-shadow:0 16px 34px rgba(2,8,23,0.48),inset 0 1px 0 rgba(255,255,255,0.45);">
              <img src="${WELCOME_LOGO_URL}" width="56" height="56" alt="MailPilot Studio" style="display:block;border-radius:14px;border:0;" />
            </div>
            <div style="margin-top:16px;color:#ffffff;font-size:24px;font-weight:800;letter-spacing:-0.6px;">Welcome to MailPilot <span style="font-weight:400;color:#b8d7ff;">Studio</span></div>
            <div style="margin-top:8px;display:inline-block;padding:5px 14px;border-radius:999px;background:rgba(255,223,107,0.16);border:1px solid rgba(255,223,107,0.42);color:#ffdf6b;font-size:11px;font-weight:800;letter-spacing:1.3px;text-transform:uppercase;">Give Your Emails Wings</div>
          </td>
        </tr>
        <tr>
          <td style="padding:36px 32px 28px;color:#142038;font-size:15px;line-height:1.68;background:linear-gradient(180deg,#ffffff 0%,#f6f9ff 100%);">
            <h1 style="margin:0 0 12px;font-size:24px;font-weight:800;color:#0d2254;">Hey ${name}, you’re all set!</h1>
            <p style="margin:0 0 22px;color:#46546e;">Thanks for joining <strong>MailPilot Studio</strong>. Here’s how to send your first campaign in under 2 minutes:</p>
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
              <tr><td style="padding:12px 14px;border-radius:12px;background:#eef3fc;border:1px solid #d7e2f7;font-size:13.5px;color:#142038;">
                <strong style="color:#2453dd;">1. Connect your email</strong> &mdash; Link Gmail, Outlook, or Zoho in 1 click (Settings &rarr; Email Connection).
              </td></tr>
              <tr><td style="height:8px;font-size:0;line-height:0">&nbsp;</td></tr>
              <tr><td style="padding:12px 14px;border-radius:12px;background:#eef3fc;border:1px solid #d7e2f7;font-size:13.5px;color:#142038;">
                <strong style="color:#2453dd;">2. Add your audience</strong> &mdash; Import CSV/Excel contacts or add members in your private workspace.
              </td></tr>
              <tr><td style="height:8px;font-size:0;line-height:0">&nbsp;</td></tr>
              <tr><td style="padding:12px 14px;border-radius:12px;background:#eef3fc;border:1px solid #d7e2f7;font-size:13.5px;color:#142038;">
                <strong style="color:#2453dd;">3. Design &amp; broadcast</strong> &mdash; Pick a 1-click theme, add your signature, send, and track opens &amp; clicks live.
              </td></tr>
            </table>
            <table cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
              <tr><td align="center" style="border-radius:14px;background:linear-gradient(180deg,#3d73ff 0%,#2453dd 100%);box-shadow:0 12px 26px rgba(36,83,221,0.38),0 5px 0 #17369a;">
                <a href="https://www.mailpilot.cv/dashboard.html" style="display:inline-block;padding:15px 34px;color:#ffffff;font-size:15px;font-weight:800;text-decoration:none;border-radius:14px;border-top:1px solid rgba(255,255,255,0.35);">Open My Workspace &rarr;</a>
              </td></tr>
            </table>
            <p style="margin:0;font-size:12.5px;color:#62708c;">Need help anytime? Visit <a href="https://www.mailpilot.cv/support.html" style="color:#2453dd;font-weight:700;text-decoration:none;">Support Center</a> or reply to this email.</p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
  return appendMailPilotBranding(html);
}

function findOwnerSender(store) {
  const accounts = store.overview?.().accounts || [];
  const ownerSet = new Set(ADMIN_EMAILS.map(e => String(e || '').toLowerCase()));
  // Prefer official sender first if connected, then any owner with OAuth connected
  const owners = accounts
    .filter(a => ownerSet.has(String(a.email || '').toLowerCase()))
    .sort((a, b) => (String(a.email).toLowerCase().includes('official') ? -1 : String(b.email).toLowerCase().includes('official') ? 1 : 0));

  for (const owner of owners) {
    const s = store.read(owner.id, 'settings') || {};
    if (s.gmailRefreshToken) return { ownerId: owner.id, method: 'gmail', settings: s };
    if (s.outlookRefreshToken) return { ownerId: owner.id, method: 'outlook', settings: s };
    if (s.zohoRefreshToken) return { ownerId: owner.id, method: 'zoho', settings: s };
  }
  return null;
}

const inFlight = new Set();

function maybeSendWelcomeEmail(store, user) {
  if (process.env.WELCOME_EMAIL_ENABLED === 'false') return;
  if (!store || !user?.id || !user?.email || !user.email_confirmed_at) return;
  if (inFlight.has(user.id)) return;
  if (store.read(user.id, 'welcome_sent', 'sent')) return;

  const sender = findOwnerSender(store);
  if (!sender) return;

  const recipientEmail = String(user.email).trim().toLowerCase();
  const displayName = String(
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    recipientEmail.split('@')[0]
  ).trim();
  const subject = `Welcome to MailPilot Studio, ${displayName}!`;
  const html = buildWelcomeEmailHtml(displayName);

  // Claim idempotently before async send so parallel requests on first login never duplicate.
  inFlight.add(user.id);
  store.write(user.id, 'welcome_sent', { email: recipientEmail, at: new Date().toISOString() }, 'sent');

  const task = (async () => {
    const s = sender.settings;
    const fromName = String(s.fromName || s.orgName || 'MailPilot Studio').trim();
    if (sender.method === 'gmail') {
      await sendGmailApi({
        accessToken: decrypt(s.gmailAccessToken),
        refreshToken: decrypt(s.gmailRefreshToken),
        expiresAt: s.gmailTokenExpiry,
        onTokenRefresh: ({ accessToken, expiresAt }) => {
          const latest = store.read(sender.ownerId, 'settings') || {};
          store.write(sender.ownerId, 'settings', { ...latest, gmailAccessToken: encrypt(accessToken), gmailTokenExpiry: expiresAt });
        },
        fromName,
        fromEmail: s.gmailEmail || s.fromEmail,
        to: recipientEmail,
        subject,
        html
      });
    } else if (sender.method === 'outlook') {
      await sendOutlookApi({
        accessToken: decrypt(s.outlookAccessToken),
        refreshToken: decrypt(s.outlookRefreshToken),
        expiresAt: s.outlookTokenExpiry,
        onTokenRefresh: ({ accessToken, refreshToken, expiresAt }) => {
          const latest = store.read(sender.ownerId, 'settings') || {};
          store.write(sender.ownerId, 'settings', {
            ...latest,
            outlookAccessToken: encrypt(accessToken),
            ...(refreshToken ? { outlookRefreshToken: encrypt(refreshToken) } : {}),
            outlookTokenExpiry: expiresAt
          });
        },
        to: recipientEmail,
        subject,
        html
      });
    } else if (sender.method === 'zoho') {
      await sendZohoApi({
        accessToken: decrypt(s.zohoAccessToken),
        refreshToken: decrypt(s.zohoRefreshToken),
        expiresAt: s.zohoTokenExpiry,
        accountId: s.zohoAccountId,
        onTokenRefresh: ({ accessToken, expiresAt }) => {
          const latest = store.read(sender.ownerId, 'settings') || {};
          store.write(sender.ownerId, 'settings', { ...latest, zohoAccessToken: encrypt(accessToken), zohoTokenExpiry: expiresAt });
        },
        fromEmail: s.zohoEmail || s.fromEmail,
        to: recipientEmail,
        subject,
        html
      });
    }
  })();

  task
    .catch(err => {
      console.warn('Welcome email send failed (will retry next login):', err.message);
      store.removeItem(user.id, 'welcome_sent', 'sent');
    })
    .finally(() => inFlight.delete(user.id));
}

module.exports = { buildWelcomeEmailHtml, maybeSendWelcomeEmail };
