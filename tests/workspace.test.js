const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { readFileSync, readdirSync } = require('node:fs');
const path = require('node:path');
const { JSDOM, ResourceLoader, VirtualConsole } = require('jsdom');

// Run the shipped page scripts and Express routes together. Only the external
// account service, realtime channels and canvas rendering are test doubles.
const user = {
  id: 'workspace-user', email: 'owner@example.test', email_confirmed_at: '2025-01-01',
  created_at: '2025-01-01', user_metadata: { full_name: 'Sample Owner' }, app_metadata: {}
};
Object.assign(process.env, {
  MAILPILOT_DB: ':memory:', NODE_ENV: 'test', CAMPAIGN_STORAGE: 'local',
  SUPABASE_URL: 'https://accounts.example.test', SUPABASE_ANON_KEY: 'example',
  SUPABASE_SERVICE_ROLE_KEY: 'example-service', ADMIN_EMAILS: user.email,
  WELCOME_EMAIL_ENABLED: 'false', ALLOWED_ORIGINS: '', TRACKING_BASE_URL: '',
  ENCRYPTION_KEY: 'test-settings', PREFERENCE_SECRET: 'test-subscriptions'
});
const { app, store } = require('../server/server');
const root = path.resolve(__dirname, '../public');
const localFetch = global.fetch;
let server, origin;
before(async () => {
  global.fetch = async url => {
    const target = new URL(url);
    assert.equal(target.origin, process.env.SUPABASE_URL);
    if (target.pathname === '/auth/v1/user') return Response.json(user);
    if (target.pathname === '/auth/v1/admin/users') return Response.json({ users: [user] });
    if (target.pathname.startsWith('/rest/v1/')) return Response.json([]);
    throw Error('Unexpected external request');
  };
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
});
after(() => {
  global.fetch = localFetch;
  server.close();
  store.close();
});

class Scripts extends ResourceLoader {
  fetch(url, options) {
    const { pathname, origin: host } = new URL(url);
    if (host !== origin || options.element.localName !== 'script') return null;
    if (pathname === '/assets/supabase.js' || pathname === '/assets/chart.umd.js') return null;
    assert.match(pathname, /^\/js\/[\w-]+\.js$/);
    return Promise.resolve(readFileSync(path.join(root, pathname)));
  }
}

async function openPage(t, page, cache = {}) {
  const errors = [], pending = new Set();
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => {
    if (!e.message.startsWith('Not implemented: navigation')) errors.push(e.detail?.stack || e.message);
  });
  virtualConsole.on('error', (...args) => errors.push(args.join(' ')));
  const session = ['login', 'register'].includes(page) ? null : { user, access_token: 'test' };
  const auth = {
    getSession: async () => ({ data: { session } }),
    getUser: async () => ({ data: { user } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({ error: null })
  };
  const response = await localFetch(origin + '/' + page + '.html');
  assert.equal(response.status, page === '404' ? 404 : 200, page);
  const dom = new JSDOM(await response.text(), {
    url: response.url, runScripts: 'dangerously', resources: new Scripts(), virtualConsole,
    pretendToBeVisual: true,
    beforeParse(w) {
      Object.assign(w.localStorage, cache);
      w.supabase = { createClient: () => ({ auth, channel: () => ({ on() { return this; }, subscribe() {} }) }) };
      w.ResizeObserver = class { observe() {} disconnect() {} };
      w.Chart = class { destroy() {} };
      w.matchMedia = () => ({ matches: false, addEventListener() {} });
      w.scrollTo = w.HTMLElement.prototype.scrollIntoView = () => {};
      w.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
      w.HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new w.Event('close')); };
      w.fetch = (url, init) => {
        const target = new URL(url, origin);
        assert.equal(target.origin, origin);
        assert.notEqual(target.pathname, '/send');
        const task = localFetch(target, init).then(async res => {
          const body = await res.text();
          if (!res.ok) errors.push(target.pathname + ' ' + res.status + ' ' + body.slice(0, 120));
          return new Response(body, { status: res.status, headers: res.headers });
        });
        pending.add(task);
        task.finally(() => pending.delete(task));
        return task;
      };
    }
  });
  const w = dom.window;
  t.after(() => {
    w.close();
    assert.deepEqual(errors, [], page + ': ' + errors.join('\n'));
  });
  const settle = async () => {
    do {
      await Promise.all([...pending]);
      await new Promise(resolve => setImmediate(resolve));
    } while (pending.size);
  };
  await new Promise(resolve => w.addEventListener('load', resolve, { once: true }));
  await settle();
  return { w, doc: w.document, settle, auth };
}

for (const file of readdirSync(root).filter(f => f.endsWith('.html'))) {
  const page = file.slice(0, -5);
  test('Page loads and navigation works: ' + page, async t => {
    const { doc, settle } = await openPage(t, page);
    if (page === '404') assert.match(doc.body.textContent, /ERROR 404/);
    if (!doc.querySelector('#mp-mobile-menu')) return;
    assert.equal(doc.querySelector('.workspace-link[aria-current]')?.getAttribute('href'), file);
    assert.equal(doc.querySelectorAll('.workspace-link').length, 13);
    doc.querySelector('#mp-sidebar-user').click();
    assert.equal(doc.querySelector('#mp-user-dropdown').hidden, false);
    doc.querySelector('#mp-sidebar-user').click();
    for (const tab of doc.querySelectorAll('.nav-item[data-target], [data-stab]')) {
      if (tab.style.display === 'none') continue;
      tab.click();
      await settle();
      assert.ok(tab.classList.contains('active'), tab.outerHTML);
      const panel = tab.dataset.target ? 'sec-' + tab.dataset.target : 'stab-' + tab.dataset.stab;
      assert.ok(doc.getElementById(panel)?.classList.contains('active'), panel);
    }
  });
}

test('Local navigation, assets and script policy are consistent across the site', async () => {
  const filenames = readdirSync(root).filter(f => f.endsWith('.html'));
  for (const file of filenames) {
    const html = readFileSync(path.join(root, file), 'utf8');
    const doc = new JSDOM(html, { url: origin + '/' + file }).window.document;
    assert.equal(doc.querySelectorAll('script:not([src]):not([type="application/ld+json"])').length, 0, file);
    assert.doesNotMatch(html, /\son\w+\s*=\s*["']/i, file);
    for (const el of doc.querySelectorAll('a[href], link[href], script[src], img[src]')) {
      const url = new URL(el.href || el.src);
      if (url.origin !== origin || url.pathname === '/' || /[{}]/.test(decodeURIComponent(url.pathname))) continue;
      assert.ok(require('node:fs').existsSync(path.join(root, url.pathname)), file + ' → ' + url.pathname);
    }
    doc.defaultView.close();
  }
  const page = await localFetch(origin + '/');
  const deployed = require('../vercel.json').headers.flatMap(rule => rule.headers)
    .find(header => header.key === 'Content-Security-Policy').value;
  for (const policy of [page.headers.get('content-security-policy'), deployed]) {
    assert.match(policy, /script-src-attr 'none'/);
    assert.doesNotMatch(policy, /script-src[^;]*'unsafe-inline'/);
  }
  const missing = await localFetch(origin + '/missing/page.html');
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /href="\/dashboard.html"/);
});

test('Dashboard opens campaign manager and creates a draft with an empty audience', async t => {
  const { doc, settle } = await openPage(t, 'dashboard');
  doc.getElementById('show-campaigns').click();
  assert.ok(doc.getElementById('campaign-manager-modal').open);
  doc.getElementById('new-campaign-name').value = 'Spring newsletter';
  doc.getElementById('btn-create-campaign').click();
  await settle();
  const chooseDifferent = doc.querySelector('.mp-native-dialog [data-mp-act="cancel"]');
  if (chooseDifferent) { chooseDifferent.click(); await settle(); }
  const saved = store.campaigns(user.id).find(c => c.name === 'Spring newsletter');
  assert.equal(saved.audience_filter, 'selected');
  assert.deepEqual(saved.audience_selected_ids, []);
});

test('Members can be added, filtered, edited, unsubscribed, removed and imported', async t => {
  const { w, doc, settle } = await openPage(t, 'members');
  const byId = id => doc.getElementById(id);
  const group = 'Sam\'s "Reading" Club';
  byId('btn-add-member-open').click();
  byId('choice-individual').click();
  byId('m-name').value = 'Sam Chen';
  byId('m-email').value = 'sam@example.test';
  byId('m-group').value = group;
  byId('btn-save-member').click();
  await settle();
  assert.equal(store.contacts(user, false)[0].group, group);
  byId('filter-group').value = group;
  byId('filter-group').dispatchEvent(new w.Event('change'));
  doc.querySelector('[data-action="editMember"]').click();
  byId('m-name').value = 'Sam & Jo';
  byId('btn-save-member').click();
  await settle();
  assert.equal(byId('filter-group').value, group);
  assert.match(byId('members-table-body').textContent, /Sam & Jo/);
  doc.querySelector('.status-pill').click();
  await settle();
  assert.equal(store.contacts(user, false)[0].custom.unsubscribed, true);
  w.mpConfirm = async () => true;
  doc.querySelector('[data-action="deleteMember"]').click();
  await settle();
  assert.equal(store.contacts(user, false).length, 0);
  assert.deepEqual(JSON.parse(w.localStorage.mf_members), []);
  doc.querySelector('[data-remove-group]').click();
  assert.ok(!byId('group-list-display').textContent.includes(group));
  byId('choice-bulk').click();
  const rows = w.parseCSV('name,email,group\n"Lee, T",lee@example.test,New\nLee,lee@example.test,New\nNo,missing,New');
  w.renderParsedPreview(rows, 'CSV', byId('modal-csv-confirm'), byId('csv-preview-info'));
  assert.match(byId('csv-preview-info').textContent, /1 ready.*1 duplicate.*1 invalid/);
  byId('modal-csv-confirm').click();
  await settle();
  const members = store.contacts(user, false);
  assert.equal(members.length, 1);
  assert.equal(members[0].name, 'Lee, T');
  assert.equal(JSON.parse(w.localStorage.mf_members)[0].id, members[0].id);
  assert.equal(w.encodeCsv([['Sam "A"', '  =1+2', '+91', 'a,b']]), '"Sam ""A""","\'  =1+2","\'+91","a,b"');
});

test('Templates filter, favourite, import, sandbox and create composer drafts', async t => {
  const { w, doc, settle } = await openPage(t, 'template');
  doc.querySelector('[data-cat="event"]').click();
  const fav = doc.querySelector('.card-fav');
  fav.click();
  assert.ok(fav.classList.contains('active'));
  assert.ok(!doc.getElementById('modal-preview').classList.contains('open'));
  doc.getElementById('view-list').click();
  assert.ok(doc.querySelector('.list-mode'));
  doc.getElementById('btn-import-tpl').click();
  doc.getElementById('import-tpl-name').value = 'My sample';
  doc.getElementById('import-html-code').value = '<p>Hello reader</p>';
  doc.getElementById('btn-confirm-import').click();
  doc.querySelector('.card-uses').click();
  const frame = doc.getElementById('modal-preview-iframe');
  assert.equal(frame.getAttribute('sandbox'), '');
  assert.equal(frame.srcdoc, '<p>Hello reader</p>');
  doc.querySelector('[data-vp="mobile"]').click();
  assert.equal(frame.style.width, '390px');
  doc.getElementById('modal-use-tpl').click();
  await settle();
  assert.equal(store.campaigns(user.id).find(c => c.name === 'My sample').custom_html, frame.srcdoc);
  assert.ok(w.localStorage.getItem('mf_custom_templates:' + user.id));
});

test('Composer panes, HTML view and block editor respond to clicks', async t => {
  const { doc } = await openPage(t, 'composer');
  for (const button of doc.querySelectorAll('[data-pane]')) {
    button.click();
    assert.equal(button.getAttribute('aria-pressed'), 'true');
  }
  for (const mode of ['mobile', 'desktop', 'code']) {
    const tab = doc.getElementById('vp-' + mode);
    tab.click();
    assert.ok(tab.classList.contains('active'), mode);
  }
  doc.getElementById('open-builder').click();
  assert.equal(doc.querySelector('dialog[open] iframe').getAttribute('sandbox'), '');
  doc.querySelector('dialog[open] [data-add]').click();
  doc.getElementById('apply-blocks').click();
  assert.ok(doc.getElementById('code-textarea').value.includes('<table'));
});

test('Legacy SMTP credentials are scrubbed from composer and campaign browser caches', async t => {
  const secret = 'legacy-sensitive-password';
  const draft = { id: 'legacy', name: 'Legacy', status: 'draft', smtp_pass: secret };
  const { w, doc } = await openPage(t, 'composer', {
    mf_composer_meta: JSON.stringify({ subject: 'Draft', smtpPass: secret }),
    mf_campaigns_fallback: JSON.stringify([draft])
  });
  assert.doesNotMatch(w.localStorage.getItem('mf_composer_meta'), new RegExp(secret));
  assert.doesNotMatch(w.localStorage.getItem('mf_campaigns_fallback'), new RegExp(secret));
  w.saveComposerMeta({ subject: 'Draft', smtpPass: secret, smtp_pass: secret });
  assert.doesNotMatch(w.localStorage.getItem('mf_composer_meta'), new RegExp(secret));
  assert.doesNotMatch(w.localStorage.getItem('mf_composer_meta'), /smtp_pass/);
  doc.getElementById('input-subject').value = 'Updated draft';
  doc.getElementById('input-subject').dispatchEvent(new w.Event('input', { bubbles: true }));
  w.saveComposerState();
  assert.doesNotMatch(w.localStorage.getItem('mf_composer_meta'), new RegExp(secret));
});

test('Personalization values stay escaped in generated and custom email HTML', async t => {
  const { w, doc } = await openPage(t, 'composer');
  const member = { name: '<img src=x onerror=alert(1)>', email: 'safe@example.test', custom: { note: '</p><script>alert(1)</script>' } };
  doc.getElementById('input-body').value = 'Hello {{Name}}';
  const generated = w.buildEmailHTML(member);
  assert.match(generated, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(generated, /<img src=x onerror=/i);
  const custom = w.mergeTags('<p>{{note}}</p>', member, true, true);
  assert.equal(custom, '<p>&lt;/p&gt;&lt;script&gt;alert(1)&lt;/script&gt;</p>');
  assert.equal(w.safeEmailHref('javascript:alert(1)'), '');
  assert.equal(w.safeEmailHref('https://example.test/path'), 'https://example.test/path');
});

test('Broadcast audience options and preflight review work without sending', async t => {
  const { doc, settle } = await openPage(t, 'broadcast');
  for (const button of doc.querySelectorAll('[data-aud]')) {
    button.click();
    assert.ok(button.classList.contains('active'), button.dataset.aud);
  }
  doc.getElementById('review-audience').click();
  await settle();
  assert.match(doc.querySelector('dialog[open]').textContent, /eligible addresses/);
  assert.ok(doc.querySelector('dialog[open] [data-stop]'));
});

test('Campaign tools switch all six tabs and save a signup form and segment', async t => {
  store.assign(user.id, user.id, { action: 'assign', plan: 'campaigns' });
  t.after(() => store.assign(user.id, user.id, { action: 'assign', plan: 'free' }));
  const { doc, w, settle } = await openPage(t, 'studio');
  const tabs = doc.querySelectorAll('.studio-tabs a');
  assert.equal(tabs.length, 6);
  for (const tab of tabs) {
    if (w.location.hash !== tab.hash) {
      const changed = new Promise(resolve => w.addEventListener('hashchange', resolve, { once: true }));
      tab.click();
      await changed;
    }
    assert.equal(tab.getAttribute('aria-current'), 'page');
    assert.ok(doc.querySelector('#studio-content h2'));
    const action = { '#forms': 'signup', '#segments': 'segment' }[tab.hash];
    if (!action) continue;
    doc.querySelector('[data-do="' + action + '"]').click();
    doc.querySelector('dialog[open] input[name="name"]').value = 'Sample ' + action;
    doc.querySelector('dialog[open] form .btn-primary').click();
    await settle();
    assert.match(doc.getElementById('studio-content').textContent, new RegExp('Sample ' + action));
  }
});

test('Support request and subscription request lifecycle stay local', async t => {
  const support = await openPage(t, 'support');
  support.doc.getElementById('sup-subject').value = 'Sample request';
  support.doc.getElementById('sup-message').value = 'A test ticket for the demo workspace.';
  support.doc.getElementById('sup-submit-btn').click();
  await support.settle();
  assert.match(support.doc.getElementById('support-tickets-list').textContent, /Sample request/);
  const plans = await openPage(t, 'plans');
  plans.doc.querySelector('[data-request="campaigns"]').click();
  plans.doc.querySelector('dialog[open] form').dispatchEvent(new plans.w.Event('submit', { bubbles: true, cancelable: true }));
  await plans.settle();
  assert.equal(store.subscription(user.id).current.requested, 'campaigns');
  plans.doc.querySelector('[data-request=""]').click();
  plans.doc.querySelector('dialog[open] form').dispatchEvent(new plans.w.Event('submit', { bubbles: true, cancelable: true }));
  await plans.settle();
  assert.equal(store.subscription(user.id).current.requested, null);
});

test('Settings can add, apply and remove an encrypted app password without exporting it', async t => {
  const { w, doc, settle } = await openPage(t, 'setting', { mf_app_passwords: '[]' });
  const byId = id => doc.getElementById(id);
  const secret = 'abcdefghijklmnop';
  doc.querySelector('[data-target="security"]').click();
  byId('btn-add-app-pw').click();
  byId('app-pw-label').value = 'Sample Gmail';
  byId('app-pw-email').value = 'sample@example.test';
  byId('app-pw-value').value = secret;
  byId('btn-save-app-pw').click();
  await settle();
  const entry = store.read(user.id, 'settings').googleAppPasswords[0];
  assert.match(entry.secret, /^gcm:/);
  assert.equal(w.localStorage.getItem('mf_app_passwords'), null);
  assert.doesNotMatch(JSON.stringify(w.localStorage), new RegExp(secret));
  const data = await w.workspaceRequest('/api/settings');
  assert.ok(!JSON.stringify(data).includes(entry.secret));
  assert.ok(!JSON.stringify(data).includes(secret));
  byId('btn-apply-app-pw-to-smtp').click();
  await settle();
  assert.equal(store.read(user.id, 'settings').smtpPass, entry.secret);
  assert.equal(byId('set-smtp-pass').value, '••••••••');
  assert.equal(byId('set-smtp-host').value, 'smtp.gmail.com');
  assert.deepEqual({ ...w.portableSettings({ smtpPass: secret, supabaseKey: secret, orgName: 'Demo' }) }, { orgName: 'Demo' });
  w.mpConfirm = async () => true;
  byId('app-passwords-list').querySelector('.btn-danger-outline').click();
  await settle();
  assert.equal(store.read(user.id, 'settings').smtpPass, '');
  assert.deepEqual(store.read(user.id, 'settings').googleAppPasswords, []);
});

test('Signing out clears workspace caches but preserves personal templates and theme', async t => {
  const { w, doc, settle } = await openPage(t, 'dashboard', {
    mf_session: JSON.stringify({ user }), mf_custom_templates: '[{"name":"Local"}]', mf_theme: 'dark'
  });
  w.localStorage.setItem('mf_broadcast_logs', '[]');
  doc.getElementById('mp-sidebar-logout').click();
  await settle();
  for (const key of ['mf_session','mf_members','mf_campaigns_fallback','mf_composer_meta','mf_broadcast_logs','mf_custom_templates']) {
    assert.equal(w.localStorage.getItem(key), null, key);
  }
  assert.equal(w.localStorage.getItem('mf_theme'), 'dark');
  assert.ok(w.localStorage.getItem('mf_custom_templates:' + user.id));
});

test('Search debounce keeps the latest query and offscreen avatar preview is lazy', async t => {
  const { w, doc } = await openPage(t, 'profile');
  assert.equal(doc.getElementById('avatar-preview-img').getAttribute('loading'), 'lazy');
  const input = doc.createElement('input');
  let calls = 0;
  let latestValue = '';
  input.addEventListener('input', w.debounce(function () {
    calls++;
    latestValue = this.value;
  }, 20));
  input.value = 'sam';
  input.dispatchEvent(new w.Event('input'));
  input.value = 'sam chen';
  input.dispatchEvent(new w.Event('input'));
  assert.equal(calls, 0);
  await new Promise(resolve => setTimeout(resolve, 35));
  assert.equal(calls, 1);
  assert.equal(latestValue, 'sam chen');
});

test('Profile photo conversion outputs a resized WebP data URL', async t => {
  const { w } = await openPage(t, 'profile');
  let dimensions;
  w.URL.createObjectURL = () => 'blob:test-photo';
  w.URL.revokeObjectURL = () => {};
  w.Image = class {
    constructor() { this.width = 1600; this.height = 1200; }
    set src(_) { queueMicrotask(() => this.onload()); }
  };
  w.HTMLCanvasElement.prototype.getContext = () => ({
    drawImage() {}, fillRect() {}, set fillStyle(_) {}, set globalCompositeOperation(_) {}
  });
  w.HTMLCanvasElement.prototype.toDataURL = function (type) {
    dimensions = [this.width, this.height];
    return type === 'image/webp' ? 'data:image/webp;base64,compressed-photo' : 'data:image/jpeg;base64,fallback-photo';
  };
  const photo = new w.File([new Uint8Array([1, 2, 3])], 'portrait.jpg', { type: 'image/jpeg' });
  const output = await w.convertAvatarImageToWebP(photo);
  assert.match(output, /^data:image\/webp;base64,/);
  assert.deepEqual(dimensions, [512, 384]);
});

