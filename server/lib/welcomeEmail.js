const { ADMIN_EMAILS, appendMailPilotBranding } = require('./config');
const { encrypt, decrypt } = require('./crypto');
const { sendGmailApi } = require('./gmailApi');
const { sendOutlookApi } = require('./outlookApi');
const { sendZohoApi } = require('./zohoApi');
const { logger } = require('./logger');

const WELCOME_LOGO_URL = 'https://txupfqcyrtjwjveqtfxp.supabase.co/storage/v1/object/public/Mailpilot/icon-192.png';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function buildWelcomeEmailHtml(rawName = 'there') {
  const name = esc(String(rawName || 'there').trim() || 'there');
  const html = `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>Welcome to MailPilot Studio</title>
<style>
  :root { color-scheme: light dark; supported-color-schemes: light dark; }
  html, body { margin: 0 !important; padding: 0 !important; width: 100% !important; -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
  table, td { border-collapse: collapse !important; mso-table-lspace: 0pt !important; mso-table-rspace: 0pt !important; }
  img { border: 0; outline: none; text-decoration: none; -ms-interpolation-mode: bicubic; }
  a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; font-size: inherit !important; font-family: inherit !important; font-weight: inherit !important; line-height: inherit !important; }
  @keyframes mpFloat { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
  .mp-logo-3d { animation: mpFloat 3.6s ease-in-out infinite; }
  @media (prefers-reduced-motion: reduce) { .mp-logo-3d { animation: none !important; } }
  @media only screen and (max-width: 600px) {
    .mp-outer { padding: 14px 10px !important; }
    .mp-card { width: 100% !important; border-radius: 16px !important; }
    .mp-hero { padding: 28px 18px 24px !important; border-radius: 16px 16px 0 0 !important; }
    .mp-hero-title { font-size: 21px !important; line-height: 1.25 !important; }
    .mp-body { padding: 24px 18px 20px !important; }
    .mp-h1 { font-size: 20px !important; line-height: 1.3 !important; }
    .mp-step { padding: 12px 13px !important; font-size: 13.5px !important; }
    .mp-btn-wrap { width: 100% !important; }
    .mp-btn { display: block !important; width: 100% !important; box-sizing: border-box !important; padding: 14px 20px !important; text-align: center !important; }
    .mp-footer { padding: 14px 16px 18px !important; }
  }
  @media (prefers-color-scheme: dark) {
    .mp-bg { background-color: #091124 !important; }
    .mp-card { background-color: #131d36 !important; border-color: #24355d !important; }
    .mp-body { background-color: #131d36 !important; color: #e8eefc !important; }
    .mp-h1 { color: #ffffff !important; }
    .mp-copy { color: #b7c5e3 !important; }
    .mp-step { background-color: #1b294b !important; border-color: #2c4173 !important; color: #e8eefc !important; }
    .mp-step-accent { color: #7cb0ff !important; }
    .mp-help { color: #9db0d4 !important; }
    .mp-help-link { color: #7cb0ff !important; }
    .mp-footer { background-color: #0f182e !important; border-top-color: #24355d !important; color: #94a6c9 !important; }
    .mp-footer a { color: #7cb0ff !important; }
    .mp-footer .mp-footer-org { color: #cbd5e8 !important; }
  }
</style>
</head>
<body class="mp-bg" bgcolor="#eef2f9" style="margin:0;padding:0;background-color:#eef2f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,Helvetica,sans-serif;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="mp-bg" bgcolor="#eef2f9" style="width:100%;background-color:#eef2f9;">
    <tr>
      <td align="center" class="mp-outer" style="padding:32px 14px;">
        <!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="mp-card" bgcolor="#ffffff" style="width:100%;max-width:560px;background-color:#ffffff;border:1px solid #d7e1f4;border-radius:20px;border-collapse:separate !important;overflow:hidden;">
          <tr>
            <td height="5" bgcolor="#2453dd" style="height:5px;line-height:5px;font-size:0;background-color:#2453dd;background-image:linear-gradient(90deg,#2453dd,#38bdf8,#facc15,#2453dd);">&nbsp;</td>
          </tr>
          <tr>
            <td align="center" class="mp-hero" bgcolor="#0f2b70" style="background-color:#0f2b70;background-image:linear-gradient(145deg,#0d2359 0%,#163e96 60%,#0b1e4d 100%);padding:34px 24px 30px;text-align:center;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
                <tr>
                  <td align="center" bgcolor="#1b439e" class="mp-logo-3d" style="background-color:#1b439e;border:1px solid #4873d4;border-radius:18px;padding:8px;">
                    <img src="${WELCOME_LOGO_URL}" width="56" height="56" alt="MailPilot Studio" style="display:block;width:56px;height:56px;border-radius:12px;border:0;" />
                  </td>
                </tr>
              </table>
              <div class="mp-hero-title" style="margin:16px 0 0;color:#ffffff;font-size:24px;line-height:1.25;font-weight:800;letter-spacing:-0.4px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
                Welcome to MailPilot <span style="font-weight:400;color:#c2dbff;">Studio</span>
              </div>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin-top:10px;">
                <tr>
                  <td bgcolor="#263f80" style="background-color:#263f80;border:1px solid #e6c656;border-radius:999px;padding:5px 14px;color:#ffdf6b;font-size:11px;line-height:1.2;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;">
                    Give Your Emails Wings
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="mp-body" bgcolor="#ffffff" style="padding:30px 28px 24px;background-color:#ffffff;color:#142038;font-size:15px;line-height:1.6;word-wrap:break-word;overflow-wrap:break-word;">
              <h1 class="mp-h1" style="margin:0 0 10px;font-size:22px;line-height:1.3;font-weight:800;color:#0d2254;letter-spacing:-0.2px;">Hey ${name}, you’re all set!</h1>
              <p class="mp-copy" style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#47556e;">Thanks for joining <strong style="color:#0d2254;" class="mp-h1">MailPilot Studio</strong>. Here’s how to send your first campaign in under 2 minutes:</p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;">
                <tr>
                  <td class="mp-step" bgcolor="#eef3fc" style="padding:13px 15px;border-radius:12px;background-color:#eef3fc;border:1px solid #d5e1f7;font-size:14px;line-height:1.5;color:#142038;">
                    <strong class="mp-step-accent" style="color:#2453dd;">1. Connect your email</strong> &mdash; Link Gmail, Outlook, or Zoho in 1 click from Settings &rarr; Email Connection.
                  </td>
                </tr>
                <tr><td height="8" style="height:8px;line-height:8px;font-size:0;">&nbsp;</td></tr>
                <tr>
                  <td class="mp-step" bgcolor="#eef3fc" style="padding:13px 15px;border-radius:12px;background-color:#eef3fc;border:1px solid #d5e1f7;font-size:14px;line-height:1.5;color:#142038;">
                    <strong class="mp-step-accent" style="color:#2453dd;">2. Add your audience</strong> &mdash; Import CSV/Excel contacts or add members in your private workspace.
                  </td>
                </tr>
                <tr><td height="8" style="height:8px;line-height:8px;font-size:0;">&nbsp;</td></tr>
                <tr>
                  <td class="mp-step" bgcolor="#eef3fc" style="padding:13px 15px;border-radius:12px;background-color:#eef3fc;border:1px solid #d5e1f7;font-size:14px;line-height:1.5;color:#142038;">
                    <strong class="mp-step-accent" style="color:#2453dd;">3. Design &amp; broadcast</strong> &mdash; Pick a theme, add your signature, send, and track opens &amp; clicks live.
                  </td>
                </tr>
              </table>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" class="mp-btn-wrap" style="margin:0 0 18px;">
                <tr>
                  <td align="center" bgcolor="#2453dd" style="border-radius:12px;background-color:#2453dd;">
                    <a href="https://www.mailpilot.cv/dashboard.html" class="mp-btn" style="display:inline-block;padding:14px 30px;color:#ffffff;font-size:15px;line-height:1.2;font-weight:700;text-decoration:none;border-radius:12px;background-color:#2453dd;min-height:20px;">Open My Workspace &rarr;</a>
                  </td>
                </tr>
              </table>
              <p class="mp-help" style="margin:0;font-size:13px;line-height:1.55;color:#5c6b86;">Need help anytime? Visit <a href="https://www.mailpilot.cv/support.html" class="mp-help-link" style="color:#2453dd;font-weight:700;text-decoration:none;">Support Center</a> or reply to this email.</p>
            </td>
          </tr>
          <tr>
            <td align="center" data-mp-branding="1" class="mp-footer" bgcolor="#f5f8fd" style="padding:16px 22px 20px;background-color:#f5f8fd;border-top:1px solid #e2eaf7;text-align:center;font-size:12px;line-height:1.5;color:#62728f;">
              Sent with <a href="https://www.mailpilot.cv" target="_blank" rel="noopener" style="color:#2453dd;font-weight:700;text-decoration:none;">MailPilot Studio</a>
              &nbsp;&middot;&nbsp; Powered by <a href="https://ascentcircle.in" target="_blank" rel="noopener" class="mp-footer-org" style="color:#374151;font-weight:600;text-decoration:none;">Ascent Circle</a>
            </td>
          </tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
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
      logger.warn('welcome_email_send_failed', { error_name: err?.name || 'Error', error_code: err?.code });
      store.removeItem(user.id, 'welcome_sent', 'sent');
    })
    .finally(() => inFlight.delete(user.id));
}

async function sendFromOwnerMailbox(store, { to, subject, html, replyTo } = {}) {
  if (!store || !to || !subject || !html) return false;
  const sender = findOwnerSender(store);
  if (!sender) {
    logger.warn('owner_mailbox_skipped_no_connected_mailbox');
    return false;
  }
  const s = sender.settings;
  const fromName = String(s.fromName || s.orgName || 'MailPilot Studio').trim();
  const finalHtml = appendMailPilotBranding(html);
  try {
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
        to,
        subject,
        html: finalHtml,
        replyTo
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
        to,
        subject,
        html: finalHtml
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
        to,
        subject,
        html: finalHtml
      });
    }
    return true;
  } catch (err) {
    logger.warn('owner_mailbox_send_failed', { error_name: err?.name || 'Error', error_code: err?.code });
    return false;
  }
}

async function sendOwnerNotification(store, { subject, html, replyTo } = {}) {
  const to = String(process.env.OWNER_NOTIFY_EMAIL || 'harshvats4140@gmail.com').trim().toLowerCase();
  return sendFromOwnerMailbox(store, { to, subject, html, replyTo });
}

async function sendPaymentReceiptEmail(store, { to, userName = 'there', planName = 'Paid plan', amount = 0, expiresAt = null, paymentId = '' } = {}) {
  const recipient = String(to || '').trim().toLowerCase();
  if (!recipient) return false;
  const safeName = esc(String(userName || 'there').trim() || 'there');
  const safePlan = esc(planName);
  const safeAmount = `₹${Number(amount || 0).toLocaleString('en-IN')}`;
  const validUntil = expiresAt ? new Date(expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  const safePaymentId = esc(paymentId || '—');
  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #d7e1f4;border-radius:16px;overflow:hidden;">
      <div style="background:#0f2b70;padding:24px;color:#ffffff;">
        <h2 style="margin:0;font-size:20px;">Payment Receipt — MailPilot Studio</h2>
        <p style="margin:6px 0 0;font-size:13px;color:#c2dbff;">Thank you! Your plan has been upgraded automatically.</p>
      </div>
      <div style="padding:24px;color:#142038;font-size:14px;line-height:1.6;">
        <p style="margin:0 0 14px;">Hi ${safeName},</p>
        <p style="margin:0 0 16px;">Your payment was verified and your <strong>${safePlan}</strong> subscription is now active.</p>
        <table role="presentation" width="100%" cellpadding="8" cellspacing="0" style="border:1px solid #e5ebf5;border-radius:10px;background:#f7f9fd;font-size:13.5px;">
          <tr><td style="color:#5b6b84;">Plan</td><td align="right"><strong>${safePlan}</strong></td></tr>
          <tr><td style="color:#5b6b84;">Amount paid</td><td align="right"><strong>${safeAmount}</strong></td></tr>
          <tr><td style="color:#5b6b84;">Valid until</td><td align="right"><strong>${esc(validUntil)}</strong></td></tr>
          <tr><td style="color:#5b6b84;">Payment ID</td><td align="right"><code>${safePaymentId}</code></td></tr>
        </table>
        <p style="margin:20px 0 0;"><a href="https://www.mailpilot.cv/dashboard.html" style="display:inline-block;padding:12px 22px;background:#2453dd;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:700;">Open My Workspace &rarr;</a></p>
        <p style="margin:18px 0 0;font-size:12px;color:#64748b;">Questions about billing? Reply to this email or contact 8708083952.</p>
      </div>
    </div>`;
  return sendFromOwnerMailbox(store, {
    to: recipient,
    subject: `Receipt: Your ${planName} plan is active — MailPilot Studio`,
    html,
    replyTo: 'ascentcircle.official@gmail.com'
  });
}

async function sendRenewalReminderEmail(store, { to, userName = 'there', planName = 'Paid plan', expiresAt = null } = {}) {
  const recipient = String(to || '').trim().toLowerCase();
  if (!recipient || !expiresAt) return false;
  const safeName = esc(String(userName || 'there').trim() || 'there');
  const safePlan = esc(planName);
  const validUntil = new Date(expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #d7e1f4;border-radius:16px;overflow:hidden;">
      <div style="background:#0f2b70;padding:24px;color:#ffffff;">
        <h2 style="margin:0;font-size:20px;">Your MailPilot plan expires soon</h2>
        <p style="margin:6px 0 0;font-size:13px;color:#ffdf6b;">Renew before ${esc(validUntil)} to keep all features unlocked.</p>
      </div>
      <div style="padding:24px;color:#142038;font-size:14px;line-height:1.6;">
        <p style="margin:0 0 14px;">Hi ${safeName},</p>
        <p style="margin:0 0 16px;">Your <strong>${safePlan}</strong> plan expires on <strong>${esc(validUntil)}</strong>. After expiry, your account will switch back to the Free plan (20 emails/month, no templates or tracking).</p>
        <p style="margin:20px 0 0;"><a href="https://www.mailpilot.cv/plans.html" style="display:inline-block;padding:12px 22px;background:#2453dd;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:700;">Renew My Plan &rarr;</a></p>
        <p style="margin:18px 0 0;font-size:12px;color:#64748b;">Need help? Call 8708083952 or reply to this email.</p>
      </div>
    </div>`;
  return sendFromOwnerMailbox(store, {
    to: recipient,
    subject: `Reminder: Your MailPilot ${planName} plan expires on ${validUntil}`,
    html,
    replyTo: 'ascentcircle.official@gmail.com'
  });
}

async function checkAndSendRenewalReminders(store, daysAhead = 3) {
  if (!store || typeof store.expiringPaidAccounts !== 'function') return 0;
  const accounts = store.expiringPaidAccounts(daysAhead);
  let sent = 0;
  for (const acc of accounts) {
    const markerId = String(acc.expires);
    if (store.read(acc.id, 'renewal_reminder', markerId)) continue;
    store.write(acc.id, 'renewal_reminder', { at: new Date().toISOString(), expires: acc.expires, plan: acc.plan }, markerId);
    const name = String(acc.email || '').split('@')[0] || 'there';
    const ok = await sendRenewalReminderEmail(store, {
      to: acc.email,
      userName: name,
      planName: acc.planName || acc.plan,
      expiresAt: acc.expires
    });
    if (ok) sent++;
    else store.removeItem(acc.id, 'renewal_reminder', markerId);
  }
  return sent;
}

module.exports = {
  buildWelcomeEmailHtml,
  maybeSendWelcomeEmail,
  sendOwnerNotification,
  sendPaymentReceiptEmail,
  sendRenewalReminderEmail,
  checkAndSendRenewalReminders
};
