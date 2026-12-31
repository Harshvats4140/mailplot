const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

// Ensure deterministic in-memory DB and test secrets before loading server modules
process.env.MAILPILOT_DB = ':memory:';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'https://example.supabase.co';
process.env.SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || 'test-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'test-service-role-key';
process.env.ENCRYPTION_KEY = 'test-encryption-key-for-gcm';
process.env.PREFERENCE_SECRET = 'test-preference-secret-hmac';

const { openStore } = require('../server/store');
const { encrypt, decrypt, createPreferenceToken, verifyPreferenceToken, signClickUrl, verifyClickUrl } = require('../server/lib/crypto');
const { buildZohoAuthUrl } = require('../server/lib/zohoApi');
const { createOAuthHandoffId, hashOAuthHandoffId, completeOAuthHandoff } = require('../server/lib/oauthHandoff');

test('crypto: click URL HMAC signs, verifies, rejects tampering and unsafe schemes', () => {
  const sig = signClickUrl('evt-1', 'https://ascentcircle.in/event');
  assert.equal(verifyClickUrl('evt-1', 'https://ascentcircle.in/event', sig), true);
  assert.equal(verifyClickUrl('evt-1', 'https://evil.example/phish', sig), false);
  assert.equal(verifyClickUrl('evt-1', 'javascript:alert(1)', sig), false);
  assert.equal(verifyClickUrl('evt-2', 'https://ascentcircle.in/event', sig), false);
});

test('zohoApi: buildZohoAuthUrl includes offline access and mail scopes', () => {
  const prev = process.env.ZOHO_CLIENT_ID;
  const prevReg = process.env.ZOHO_REGION;
  try {
    process.env.ZOHO_CLIENT_ID = 'zoho-cid-1';
    process.env.ZOHO_REGION = 'in';
    const url = buildZohoAuthUrl('https://mailpilot-studio.onrender.com/api/zoho/callback', 'st-1');
    assert.ok(url.startsWith('https://accounts.zoho.in/oauth/v2/auth?'));
    assert.ok(url.includes('ZohoMail.messages.CREATE'));
    assert.ok(url.includes('access_type=offline'));
  } finally {
    if (prev === undefined) delete process.env.ZOHO_CLIENT_ID; else process.env.ZOHO_CLIENT_ID = prev;
    if (prevReg === undefined) delete process.env.ZOHO_REGION; else process.env.ZOHO_REGION = prevReg;
  }
});
const { isPrivateAddress, validateSmtpHost, detectHttpApiProvider, formatSmtpError } = require('../server/lib/smtp');
const { createOAuthState, verifyOAuthState, buildRawMimeMessage } = require('../server/lib/gmailApi');
const { buildOutlookAuthUrl, buildOutlookMailPayload } = require('../server/lib/outlookApi');

test('outlookApi: buildOutlookAuthUrl and buildOutlookMailPayload build valid OAuth and Graph requests', () => {
  const prevId = process.env.MICROSOFT_CLIENT_ID;
  const prevTenant = process.env.MICROSOFT_TENANT_ID;
  try {
    process.env.MICROSOFT_CLIENT_ID = 'ms-client-id-123';
    process.env.MICROSOFT_TENANT_ID = 'common';
    const url = buildOutlookAuthUrl('https://mailpilot-studio.onrender.com/api/outlook/callback', 'state-abc');
    assert.ok(url.startsWith('https://login.microsoftonline.com/common/oauth2/v2.0/authorize?'));
    assert.ok(url.includes('client_id=ms-client-id-123'));
    assert.ok(url.includes('Mail.Send'));
    assert.ok(url.includes('offline_access'));
  } finally {
    if (prevId === undefined) delete process.env.MICROSOFT_CLIENT_ID; else process.env.MICROSOFT_CLIENT_ID = prevId;
    if (prevTenant === undefined) delete process.env.MICROSOFT_TENANT_ID; else process.env.MICROSOFT_TENANT_ID = prevTenant;
  }

  const payload = buildOutlookMailPayload({
    to: 'member@example.com',
    subject: 'Hello Outlook',
    html: '<p>Hi!</p>',
    unsubscribeUrl: 'https://www.mailpilot.cv/unsubscribe.html?token=abc'
  });
  assert.equal(payload.message.subject, 'Hello Outlook');
  assert.equal(payload.message.toRecipients[0].emailAddress.address, 'member@example.com');
  assert.equal(payload.message.body.contentType, 'HTML');
  assert.equal(payload.message.internetMessageHeaders[0].name, 'X-List-Unsubscribe');
  assert.equal(payload.saveToSentItems, true);
});

test('gmailApi: OAuth state signs, verifies, rejects tampering and expiry', () => {
  const token = createOAuthState({ userId: 'user-123', returnOrigin: 'https://www.mailpilot.cv' });
  const parsed = verifyOAuthState(token);
  assert.ok(parsed);
  assert.equal(parsed.userId, 'user-123');
  assert.equal(parsed.returnOrigin, 'https://www.mailpilot.cv');
  assert.equal(verifyOAuthState(token + 'x'), null);
  assert.equal(verifyOAuthState('bad.token'), null);
});

test('OAuth handoffs require the original account, expire, and can only be used once', () => {
  const store = openStore(':memory:');
  try {
    const handoff = createOAuthHandoffId();
    const patch = { gmailEmail: 'sender@example.test', gmailRefreshToken: 'encrypted-token' };
    assert.equal(store.createOAuthHandoff(hashOAuthHandoffId(handoff), 'owner-1', 'gmail', patch), true);
    assert.equal(completeOAuthHandoff(store, 'gmail', 'victim-2', handoff), null);
    assert.equal(store.read('victim-2', 'settings'), null);
    assert.equal(completeOAuthHandoff(store, 'gmail', 'owner-1', handoff).gmailEmail, patch.gmailEmail);
    assert.equal(store.read('owner-1', 'settings').gmailRefreshToken, patch.gmailRefreshToken);
    assert.equal(completeOAuthHandoff(store, 'gmail', 'owner-1', handoff), null);

    const expired = createOAuthHandoffId();
    assert.equal(store.createOAuthHandoff(hashOAuthHandoffId(expired), 'owner-1', 'outlook', { outlookEmail: 'old@example.test' }, -1), true);
    assert.equal(completeOAuthHandoff(store, 'outlook', 'owner-1', expired), null);
  } finally {
    store.close();
  }
});

test('gmailApi: buildRawMimeMessage outputs valid base64url MIME with UTF-8 and List-Unsubscribe', () => {
  const raw = buildRawMimeMessage({
    fromName: 'Ascent Circle',
    fromEmail: 'ascentcircle.official@gmail.com',
    to: 'member@example.com',
    subject: 'Welcome 🚀',
    html: '<p>Hello World</p>',
    unsubscribeUrl: 'https://www.mailpilot.cv/unsubscribe.html?token=abc'
  });
  assert.doesNotMatch(raw, /[+/=]/);
  const decoded = Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  assert.ok(decoded.includes('From: "Ascent Circle" <ascentcircle.official@gmail.com>'));
  assert.ok(decoded.includes('To: member@example.com'));
  assert.ok(decoded.includes('Subject: =?UTF-8?B?'));
  assert.ok(decoded.includes('List-Unsubscribe: <https://www.mailpilot.cv/unsubscribe.html?token=abc>'));
  assert.ok(decoded.includes('List-Unsubscribe-Post: List-Unsubscribe=One-Click'));
});
const { resolvePublicBaseUrl, normalizeBaseUrl, isLocalUrl } = require('../server/lib/config');
const { stripMarkdownFences, sanitizeGeneratedHtml } = require('../server/routes/ai');
const { generateLocalEmailHtml } = require('../server/lib/localHtmlAgent');
const { attachAdminStore, isAdminEmail, isProtectedAdminEmail } = require('../server/middleware/auth');
const { deriveCampaignName, isGenericCampaignName } = require('../server/routes/campaigns');

test('members: bulk-delete route parses JSON body before global express.json()', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'server', 'routes', 'members.js'), 'utf8');
  assert.match(src, /router\.post\(\s*'\/api\/members\/bulk-delete'\s*,\s*bulkParser\s*,\s*requireAuth/);
});

test('campaigns: deriveCampaignName replaces generic defaults using subject or title', () => {
  assert.equal(isGenericCampaignName('Default Campaign'), true);
  assert.equal(isGenericCampaignName('Untitled Campaign'), true);
  assert.equal(isGenericCampaignName('Hackathon Invite'), false);

  assert.equal(deriveCampaignName('Default Campaign', 'Welcome {{Name}} | Ascent Circle', 'Ignored Title'), 'Welcome | Ascent Circle');
  assert.equal(deriveCampaignName('', '', 'Annual Tech Fest 2026'), 'Annual Tech Fest 2026');
  assert.equal(deriveCampaignName('Default Campaign', '', '', 'Custom Saved Name'), 'Custom Saved Name');
  assert.equal(deriveCampaignName('My Custom Campaign', 'Different Subject', 'Title'), 'My Custom Campaign');
  assert.equal(deriveCampaignName('', '', ''), 'Untitled Campaign');
});

test('auth: dynamic admin emails work alongside protected ADMIN_EMAILS', () => {
  const store = openStore(':memory:');
  try {
    attachAdminStore(store);
    assert.equal(isAdminEmail('new-admin@example.com'), false);
    store.write('__system__', 'admins', ['new-admin@example.com']);
    assert.equal(isAdminEmail('New-Admin@Example.com'), true);
    assert.equal(isProtectedAdminEmail('new-admin@example.com'), false);
    store.write('__system__', 'admins', []);
    assert.equal(isAdminEmail('new-admin@example.com'), false);
  } finally {
    attachAdminStore(null);
    store.close();
  }
});

test('config: resolvePublicBaseUrl prefers public env/proxy URLs over localhost', () => {
  assert.equal(normalizeBaseUrl('mail.example.com/'), 'https://mail.example.com');
  assert.equal(normalizeBaseUrl('http://localhost:3000/'), 'http://localhost:3000');
  assert.equal(isLocalUrl('http://localhost:3000'), true);
  assert.equal(isLocalUrl('https://mail.example.com'), false);

  const prevTracking = process.env.TRACKING_BASE_URL;
  const prevRender = process.env.RENDER_EXTERNAL_URL;
  const prevRailway = process.env.RAILWAY_PUBLIC_DOMAIN;
  try {
    delete process.env.TRACKING_BASE_URL;
    delete process.env.RENDER_EXTERNAL_URL;
    delete process.env.RAILWAY_PUBLIC_DOMAIN;

    const proxiedReq = {
      headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'app.ascentcircle.in' },
      protocol: 'http',
      get: () => 'localhost:3000'
    };
    assert.equal(resolvePublicBaseUrl(proxiedReq, 'http://localhost:3000'), 'https://app.ascentcircle.in');

    process.env.RENDER_EXTERNAL_URL = 'https://mailpilot.onrender.com';
    assert.equal(resolvePublicBaseUrl(proxiedReq), 'https://mailpilot.onrender.com');

    process.env.TRACKING_BASE_URL = 'mail.ascentcircle.in/';
    assert.equal(resolvePublicBaseUrl(proxiedReq), 'https://mail.ascentcircle.in');
  } finally {
    if (prevTracking === undefined) delete process.env.TRACKING_BASE_URL; else process.env.TRACKING_BASE_URL = prevTracking;
    if (prevRender === undefined) delete process.env.RENDER_EXTERNAL_URL; else process.env.RENDER_EXTERNAL_URL = prevRender;
    if (prevRailway === undefined) delete process.env.RAILWAY_PUBLIC_DOMAIN; else process.env.RAILWAY_PUBLIC_DOMAIN = prevRailway;
  }
});

test('ai: generateLocalEmailHtml builds responsive HTML without any API key', () => {
  const html = generateLocalEmailHtml({
    prompt: 'Write a dark hackathon invite. Date: Jan 15. Venue: Main Hall. Button: "Join Now" https://example.com/join',
    tone: 'bold dark',
    orgName: 'Ascent Circle',
    orgUrl: 'https://ascentcircle.in',
    includeSignature: true,
    signatureHtml: '<!-- Organization Signature --><div>Team Ascent</div>',
    includeUnsubscribe: true
  });
  assert.ok(html.startsWith('<!DOCTYPE html>'));
  assert.ok(html.includes('EVENT INVITATION'));
  assert.ok(html.includes('Jan 15'));
  assert.ok(html.includes('Main Hall'));
  assert.ok(html.includes('Join Now'));
  assert.ok(html.includes('Team Ascent'));
  assert.ok(html.includes('{{Name}}'));
  assert.ok(html.includes('{{unsubscribe_url}}'));

  const refined = generateLocalEmailHtml({
    prompt: 'Switch to light theme with blue accent',
    currentHtml: html,
    accentColor: '#ffd641'
  });
  assert.ok(refined.includes('#2563eb'));

  const blackHi = generateLocalEmailHtml({
    prompt: 'black theme mail to say hi',
    currentHtml: refined,
    orgName: 'Ascent Circle'
  });
  assert.ok(blackHi.includes('background:#000000'));
  assert.ok(blackHi.includes('Just Saying Hi from Ascent Circle'));
  assert.ok(!blackHi.includes('>black theme mail to say hi<'));
});

test('ai: stripMarkdownFences and sanitizeGeneratedHtml clean model output', () => {
  const raw = 'Here is your email:\n```html\n<!DOCTYPE html><html><body onclick="alert(1)"><script>evil()</script><p>Hi {{Name}}</p></body></html>\n```';
  const cleaned = sanitizeGeneratedHtml(stripMarkdownFences(raw));
  assert.ok(cleaned.startsWith('<!DOCTYPE html>'));
  assert.ok(cleaned.includes('{{Name}}'));
  assert.ok(!cleaned.includes('<script'));
  assert.ok(!cleaned.includes('onclick='));
  assert.ok(!cleaned.includes('```'));
});

test('crypto: AES-256-GCM encrypt/decrypt round-trip and tamper detection', () => {
  const secret = 's3cr3t-smtp-p@ssword-🚀';
  const encrypted = encrypt(secret);
  assert.match(encrypted, /^gcm:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/);
  assert.equal(decrypt(encrypted), secret);

  // Flip last byte of ciphertext -> must fail auth tag check and return ''
  const tampered = encrypted.slice(0, -1) + (encrypted.endsWith('0') ? '1' : '0');
  assert.equal(decrypt(tampered), '');
});

test('crypto: decrypt remains backwards-compatible with legacy enc: AES-256-CBC values', () => {
  const key = crypto.createHash('sha256').update(process.env.SUPABASE_SERVICE_ROLE_KEY).digest();
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  let enc = cipher.update('legacy-password', 'utf8', 'hex');
  enc += cipher.final('hex');
  const legacy = `enc:${iv.toString('hex')}:${enc}`;

  assert.equal(decrypt(legacy), 'legacy-password');
});

test('crypto: preference token sign, verify, tamper and action mismatch', () => {
  const token = createPreferenceToken('User@Example.COM', 'mp_123', 'unsubscribe');
  const data = verifyPreferenceToken(token, 'unsubscribe');
  assert.ok(data);
  assert.equal(data.email, 'user@example.com');
  assert.equal(data.id, 'mp_123');
  assert.equal(verifyPreferenceToken(token, 'other-action'), null);
  assert.equal(verifyPreferenceToken(token + 'x', 'unsubscribe'), null);
});

test('smtp: isPrivateAddress blocks private, loopback and link-local ranges', () => {
  assert.equal(isPrivateAddress('127.0.0.1'), true);
  assert.equal(isPrivateAddress('10.0.0.5'), true);
  assert.equal(isPrivateAddress('192.168.1.10'), true);
  assert.equal(isPrivateAddress('169.254.169.254'), true);
  assert.equal(isPrivateAddress('172.16.0.1'), true);
  assert.equal(isPrivateAddress('::1'), true);
  assert.equal(isPrivateAddress('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateAddress('8.8.8.8'), false);
  assert.equal(isPrivateAddress('142.250.190.108'), false);
});

test('smtp: detectHttpApiProvider and formatSmtpError handle HTTPS APIs and Render timeouts', () => {
  assert.equal(detectHttpApiProvider('xkeysib-12345'), 'brevo');
  assert.equal(detectHttpApiProvider('re_abcdef'), 'resend');
  assert.equal(detectHttpApiProvider('SG.xyz'), 'sendgrid');
  assert.equal(detectHttpApiProvider('uFUEB-abc'), 'mailercloud');
  assert.equal(detectHttpApiProvider('abcd efgh ijkl mnop'), null);

  const adminHint = formatSmtpError({ code: 'ETIMEDOUT', message: 'Connection timeout' }, true);
  assert.ok(adminHint.includes('Render Free'));
  assert.ok(adminHint.includes('Connect Gmail'));
  const userHint = formatSmtpError({ code: 'ETIMEDOUT', message: 'Connection timeout' }, false);
  assert.ok(!userHint.includes('Render'));
  assert.ok(userHint.includes('Connect Gmail'));
  assert.equal(formatSmtpError({ message: 'Invalid login: 535' }), 'Invalid login: 535');
});

test('smtp: validateSmtpHost enforces allowlist and rejects invalid hostnames', async () => {
  await assert.rejects(() => validateSmtpHost(''), /Missing SMTP host/);
  await assert.rejects(() => validateSmtpHost('evil.example.com'), /not allowed/);
  await assert.rejects(() => validateSmtpHost('smtp.gmail.com/path'), /Invalid SMTP host/);
});

test('store: contact isolation, unsubscribe preference, quotas and opens', () => {
  const store = openStore(':memory:');
  try {
    const alice = { id: 'u1', email: 'alice@example.com' };
    const bob = { id: 'u2', email: 'bob@example.com' };
    store.identify(alice);
    store.identify(bob);

    const [aliceContact] = store.saveContacts(alice, false, [
      { email: 'lead@example.com', name: 'Lead One', group: 'VIP' }
    ]);
    assert.ok(aliceContact.id.startsWith('mp_'));

    // Bob cannot see Alice's contacts
    assert.equal(store.contacts(alice, false).length, 1);
    assert.equal(store.contacts(bob, false).length, 0);
    // Admin sees all contacts
    assert.equal(store.contacts(bob, true).length, 1);

    // User-side remove hides ONLY from user view; Admin still sees it as normal active member
    store.hideContactForUser(alice, false, aliceContact.id);
    assert.equal(store.contacts(alice, false).length, 0);
    const adminView = store.contacts(bob, true);
    assert.equal(adminView.length, 1);
    assert.equal(adminView[0].is_deleted, false);
    assert.equal(adminView[0].custom.user_hidden, true);
    // Re-adding the same contact restores visibility for the user
    store.saveContacts(alice, false, [{ email: 'lead@example.com', name: 'Lead One', group: 'VIP' }]);
    assert.equal(store.contacts(alice, false).length, 1);

    // Unsubscribe and resubscribe
    assert.equal(store.setPreference('lead@example.com', true, aliceContact.id), 1);
    assert.equal(store.recipient(alice, false, 'lead@example.com', aliceContact.id).custom.unsubscribed, true);
    assert.equal(store.setPreference('lead@example.com', false, aliceContact.id), 1);
    assert.equal(store.recipient(alice, false, 'lead@example.com', aliceContact.id).custom.unsubscribed, undefined);

    // Quota reservation, send completion, open tracking, and clear never refunds quota
    const eventId = store.reserve(alice.id, 'lead@example.com', 'Hello');
    assert.ok(eventId);
    store.finish(eventId, true);
    store.open(eventId);

    const logs = store.logs(alice.id);
    assert.equal(logs.filter(l => l.type === 'sent').length, 1);
    assert.equal(logs.filter(l => l.type === 'open').length, 1);
    assert.equal(store.subscription(alice.id).used, 1);

    store.clear(alice.id);
    assert.equal(store.logs(alice.id).length, 0);
    assert.equal(store.subscription(alice.id).used, 1);

    // Failed sends must NOT consume monthly quota
    const failedEvent = store.reserve(alice.id, 'lead@example.com', 'Will fail');
    assert.equal(store.subscription(alice.id).used, 2);
    store.finish(failedEvent, false);
    assert.equal(store.subscription(alice.id).used, 1);

    // Plan update & assignment
    const customId = store.updatePlan(alice.id, {
      name: 'Starter',
      description: 'Test plan',
      price: 199,
      quota: 2000,
      active: true
    });
    store.request(alice.id, customId);
    store.assign(bob.id, alice.id, { action: 'approve', plan: customId });
    assert.equal(store.subscription(alice.id).current.plan, customId);
  } finally {
    store.close();
  }
});

test('iam: 4-role model (owner/admin/manager/user), owner-only role changes, and per-campaign managers', () => {
  const { ADMIN_EMAILS } = require('../server/lib/config');
  const {
    attachAdminStore,
    getUserRole,
    hasRole,
    isOwnerUser,
    isAdminEmail,
    isAdminUser,
    isProtectedAdminEmail,
    isManagerForCampaign,
    getCampaignManagerGrantsForUser
  } = require('../server/middleware/auth');

  const store = openStore(':memory:');
  try {
    attachAdminStore(store);

    const ownerEmail = ADMIN_EMAILS[0];
    const verified = (email) => ({ user: { email, email_confirmed_at: '2026-01-01T00:00:00Z' } });

    if (ownerEmail) {
      assert.equal(getUserRole(ownerEmail), 'owner');
      assert.equal(isProtectedAdminEmail(ownerEmail), true);
      assert.equal(isOwnerUser(verified(ownerEmail)), true);
      assert.equal(isAdminUser(verified(ownerEmail)), true);
      assert.equal(hasRole(verified(ownerEmail), 'owner'), true);
    }

    // Standard account defaults to 'user'
    assert.equal(getUserRole('alice@example.com'), 'user');
    assert.equal(isAdminEmail('alice@example.com'), false);
    assert.equal(isOwnerUser(verified('alice@example.com')), false);

    // Assign Admin globally; legacy viewer/manager/owner overrides normalize safely
    store.write('__system__', 'iam_roles', {
      'adm@example.com': 'admin',
      'legacy-viewer@example.com': 'viewer',
      'bad@example.com': 'owner'
    });

    assert.equal(getUserRole('adm@example.com'), 'admin');
    assert.equal(isAdminUser(verified('adm@example.com')), true);
    assert.equal(isOwnerUser(verified('adm@example.com')), false); // Admin can view Admin Panel but CANNOT change global roles
    assert.equal(hasRole(verified('adm@example.com'), 'owner'), false);

    // Unverified admin cannot hold elevated access
    assert.equal(isAdminUser({ user: { email: 'adm@example.com', email_confirmed_at: null } }), false);

    // Non-admin values in iam_roles cannot grant global access
    assert.equal(getUserRole('legacy-viewer@example.com'), 'user');
    assert.equal(getUserRole('bad@example.com'), 'user');

    // Per-campaign Manager delegation: Alice adds Bob as Manager ONLY on camp_1 (not camp_2)
    store.write('owner-alice', 'campaign_manager', {
      id: 'grant-1',
      ownerId: 'owner-alice',
      ownerEmail: 'alice@example.com',
      managerEmail: 'bob@example.com',
      scope: 'campaign',
      campaignId: 'camp_1',
      campaignName: 'Spring Launch'
    }, 'grant-1');

    // Bob stays 'user' globally (no Admin Panel access), manages ONLY Alice's camp_1
    assert.equal(getUserRole('bob@example.com'), 'user');
    assert.equal(isAdminUser(verified('bob@example.com')), false);
    assert.equal(isManagerForCampaign(verified('bob@example.com'), 'owner-alice', 'camp_1'), true);
    assert.equal(isManagerForCampaign(verified('bob@example.com'), 'owner-alice', 'camp_2'), false);
    assert.equal(isManagerForCampaign(verified('bob@example.com'), 'owner-charlie', 'camp_1'), false);
    assert.equal(getCampaignManagerGrantsForUser('bob@example.com').length, 1);

    // Unverified manager email is denied
    assert.equal(isManagerForCampaign({ user: { email: 'bob@example.com', email_confirmed_at: null } }, 'owner-alice', 'camp_1'), false);

    // All-campaign grant allows Bob to manage any campaign of Charlie (still not Admin Panel)
    store.write('owner-charlie', 'campaign_manager', {
      id: 'grant-2',
      ownerId: 'owner-charlie',
      ownerEmail: 'charlie@example.com',
      managerEmail: 'bob@example.com',
      scope: 'all',
      campaignId: ''
    }, 'grant-2');
    assert.equal(isManagerForCampaign(verified('bob@example.com'), 'owner-charlie', 'any_camp'), true);
    assert.equal(getCampaignManagerGrantsForUser('bob@example.com').length, 2);

    // Remove grant-1: Bob loses access to Alice's camp_1 while keeping Charlie's grant
    store.removeItem('owner-alice', 'campaign_manager', 'grant-1');
    assert.equal(isManagerForCampaign(verified('bob@example.com'), 'owner-alice', 'camp_1'), false);
    assert.equal(isManagerForCampaign(verified('bob@example.com'), 'owner-charlie', 'any_camp'), true);

    // Demote admin back to user
    store.write('__system__', 'iam_roles', {});
    assert.equal(getUserRole('adm@example.com'), 'user');
    assert.equal(isAdminEmail('adm@example.com'), false);
  } finally {
    attachAdminStore(null);
    store.close();
  }
});

test('members: user-portal isolation prevents owner/admin from seeing other users contacts without ?all=true', () => {
  const store = openStore(':memory:');
  try {
    const owner = { id: 'owner-1', email: 'owner@example.com' };
    const friend = { id: 'friend-2', email: 'friend@example.com' };
    store.identify(owner);
    store.identify(friend);

    store.saveContacts(owner, false, [{ name: 'Owner Contact', email: 'oc@example.com', group: 'General' }]);
    store.saveContacts(friend, false, [{ name: 'Friend Contact', email: 'fc@example.com', group: 'General' }]);

    // Regular user-portal query (allowAll=false) returns ONLY own contacts — even for Owner/Admin
    const ownOnly = store.contacts(owner, false);
    assert.equal(ownOnly.length, 1);
    assert.equal(ownOnly[0].email, 'oc@example.com');

    // Admin panel explicit all=true query (allowAll=true) sees both users' contacts
    const adminAll = store.contacts(owner, true);
    assert.equal(adminAll.length, 2);
  } finally {
    store.close();
  }
});

test('preferences: unsubscribe is strictly scoped to ONE sender and never affects other users lists', () => {
  const store = openStore(':memory:');
  try {
    const senderA = { id: 'sender-a', email: 'a@example.com' };
    const senderB = { id: 'sender-b', email: 'b@example.com' };
    store.identify(senderA);
    store.identify(senderB);

    const [aContact] = store.saveContacts(senderA, false, [{ name: 'Rahul', email: 'Rahul@Example.com', group: 'General' }]);
    const [bContact] = store.saveContacts(senderB, false, [{ name: 'Rahul', email: 'rahul@example.com', group: 'General' }]);

    // Token carries senderA's owner scope
    const tokA = createPreferenceToken('rahul@example.com', aContact.id, 'unsubscribe', {
      ownerId: senderA.id,
      ownerEmail: senderA.email
    });
    const verifiedA = verifyPreferenceToken(tokA, 'unsubscribe');
    assert.equal(verifiedA.ownerId, senderA.id);
    assert.equal(verifiedA.ownerEmail, senderA.email);

    // Stale ID under senderA still falls back strictly to senderA (never touches senderB)
    assert.equal(store.setPreference('rahul@example.com', true, 'mp_old_deleted_id', senderA.id), 0);
    assert.equal(store.setPreference('rahul@example.com', true, undefined, senderA.id), 1);

    const aAfter = store.contacts(senderA, false).find(c => c.id === aContact.id);
    const bAfter = store.contacts(senderB, false).find(c => c.id === bContact.id);
    assert.equal(aAfter.custom.unsubscribed, true);
    assert.equal(Boolean(bAfter.custom.unsubscribed), false);

    // Calling without both id and ownerId refuses to mass-unsubscribe across users
    assert.equal(store.setPreference('rahul@example.com', true), 0);

    // Resubscribe senderA only
    assert.equal(store.setPreference('rahul@example.com', false, aContact.id, senderA.id), 1);
    assert.equal(Boolean(store.contacts(senderA, false).find(c => c.id === aContact.id).custom.unsubscribed), false);
    assert.equal(Boolean(store.contacts(senderB, false).find(c => c.id === bContact.id).custom.unsubscribed), false);
  } finally {
    store.close();
  }
});

test('config: appendMailPilotBranding appends footer once and never duplicates', () => {
  const { appendMailPilotBranding } = require('../server/lib/config');
  const once = appendMailPilotBranding('<html><body><p>Hello</p></body></html>');
  assert.ok(once.includes('MailPilot Studio'));
  assert.ok(once.includes('Powered by'));
  assert.ok(once.includes('Ascent Circle'));
  assert.ok(once.indexOf('MailPilot Studio') < once.indexOf('</body>'));
  const twice = appendMailPilotBranding(once);
  assert.equal(twice, once);
});

test('store: deleting a campaign or clearing delivery feed never refunds monthly quota', () => {
  const store = openStore(':memory:');
  try {
    const user = { id: 'u-quota', email: 'quota@example.com' };
    store.identify(user);
    store.write(user.id, 'campaign', { id: 'c-1', user_id: user.id, name: 'Test Camp' }, 'c-1');

    const ev1 = store.reserve(user.id, 'r1@example.com', 'Subj', 'c-1');
    store.finish(ev1, true);
    const ev2 = store.reserve(user.id, 'r2@example.com', 'Subj', 'c-1');
    store.finish(ev2, true);
    assert.equal(store.subscription(user.id).used, 2);

    // Delete campaign & clear delivery feed — quota MUST remain 2!
    store.removeCampaign(user.id, 'c-1');
    store.clear(user.id);
    assert.equal(store.subscription(user.id).used, 2);
    assert.equal(store.logs(user.id).length, 0);
  } finally {
    store.close();
  }
});

test('welcomeEmail: builds branded 3D HTML with escaped user name and Ascent Circle footer', () => {
  const { buildWelcomeEmailHtml } = require('../server/lib/welcomeEmail');
  const html = buildWelcomeEmailHtml('Harsh <script>');
  assert.ok(html.includes('Harsh &lt;script&gt;'));
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('txupfqcyrtjwjveqtfxp.supabase.co/storage/v1/object/public/Mailpilot/icon-192.png'));
  assert.ok(html.includes('Powered by'));
  assert.ok(html.includes('Ascent Circle'));
});

test('studio: getDesignLimit enforces 5 free, 10 pro, and 20 business saved designs', () => {
  const { getDesignLimit } = require('../server/routes/studio');
  const store = openStore(':memory:');
  try {
    const admin = { id: 'admin-1', email: 'admin@example.com' };
    const user = { id: 'user-1', email: 'user@example.com' };
    store.identify(admin);
    store.identify(user);

    // Default Free plan -> 5 designs
    assert.equal(getDesignLimit(store, user.id).limit, 5);

    // Campaign tools (449) -> 10 designs, Unlimited (999/9999) -> 20 designs
    store.assign(admin.id, user.id, { action: 'assign', plan: 'campaigns' });
    assert.equal(getDesignLimit(store, user.id).limit, 10);

    store.assign(admin.id, user.id, { action: 'assign', plan: 'unlimited-month' });
    assert.equal(getDesignLimit(store, user.id).limit, 20);
  } finally {
    store.close();
  }
});

test('stats: hides open/click tracking on free plan and computes openRate from totalSent on paid plan', async () => {
  const { createSendRouter } = require('../server/routes/send');
  const store = openStore(':memory:');
  try {
    const user = { id: 'owner-stats', email: 'owner@example.com' };
    store.identify(user);

    const ev1 = store.reserve(user.id, 'alice@example.com', 'Same Mail', 'camp-1', '');
    store.finish(ev1, true);
    store.open(ev1);

    const ev2 = store.reserve(user.id, 'ALICE@example.com', 'Same Mail', 'camp-1', '');
    store.finish(ev2, true);
    store.open(ev2);

    const router = createSendRouter(store, (req, _res, next) => { req.user = user; next(); }, (_req, _res, next) => next());
    const layer = router.stack.find(l => l.route?.path === '/stats' && l.route.methods.get);
    assert.ok(layer, '/stats route should exist');

    const callStats = async () => {
      let payload = null;
      const req = { user };
      const res = {
        status() { return this; },
        json(data) { payload = data; return this; }
      };
      const handler = layer.route.stack[layer.route.stack.length - 1].handle;
      await handler(req, res, () => {});
      return payload;
    };

    // Free plan: tracking locked, open/click events hidden
    const freePayload = await callStats();
    assert.equal(freePayload.trackingUnlocked, false);
    assert.equal(freePayload.summary.totalSent, 2);
    assert.equal(freePayload.summary.uniqueOpens, 0);
    assert.equal(freePayload.summary.openRate, 0);
    assert.equal(freePayload.logs.some(l => l.type === 'open' || l.type === 'click'), false);

    // Paid plan: Razorpay order is bound to the exact plan (prevents tampering)
    store.setPendingOrder(user.id, 'order_test_123', 'campaigns');
    assert.throws(() => store.activatePaidPlan(user.id, 'unlimited-year', 'order_test_123', 'pay_1'), /does not match/);
    store.activatePaidPlan(user.id, 'campaigns', 'order_test_123', 'pay_1');
    const paidPayload = await callStats();
    assert.equal(paidPayload.trackingUnlocked, true);
    assert.equal(paidPayload.summary.totalSent, 2);
    assert.equal(paidPayload.summary.uniqueOpens, 1);
    assert.equal(paidPayload.summary.openRate, 50);
    assert.equal(paidPayload.summary.clickRate, 0);
  } finally {
    store.close();
  }
});

test('localHtmlAgent: dark themed marriage invitation builds fresh wedding invite instead of echoing old text', () => {
  const { generateLocalEmailHtml } = require('../server/lib/localHtmlAgent');
  const html = generateLocalEmailHtml({
    prompt: 'dark themed marriage invitation',
    currentHtml: '<html><body><p>light themed marriage invitation</p></body></html>',
    subject: 'Update from Ascent Circle',
    orgName: 'Ascent Circle'
  });
  assert.ok(html.includes('WEDDING INVITATION'));
  assert.ok(html.includes('You&#39;re Invited to Celebrate Our Wedding'));
  assert.ok(!html.includes('light themed marriage invitation'));
  assert.ok(html.includes('#0d1117') || html.includes('#161b22'));
  assert.ok(html.includes('Written with Pilot AI Writer'));
});

test('localHtmlAgent: Instant Templates never echo raw prompt as email body', () => {
  const { generateLocalEmailHtml } = require('../server/lib/localHtmlAgent');
  const promo = generateLocalEmailHtml({ prompt: '50% off Diwali sale offer code DIWALI50', orgName: 'Ascent Circle' });
  assert.ok(promo.includes('Save 50%'));
  assert.ok(promo.includes('DIWALI50'));
  assert.ok(!promo.includes('50% off Diwali sale offer code DIWALI50'));

  const general = generateLocalEmailHtml({ prompt: 'ask students to submit final project report', orgName: 'Ascent Circle' });
  assert.ok(!general.includes('<p style="margin:0 0 10px;font-size:15px;line-height:1.7;color:#4f5450">ask students to submit final project report</p>'));
  assert.ok(general.includes('Ascent Circle'));
});
