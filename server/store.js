const { DatabaseSync, backup } = require('node:sqlite');
const { randomUUID } = require('node:crypto');
const { createHmac, timingSafeEqual } = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');
const { getPage, pageMeta } = require('./lib/pagination');
const { logger } = require('./lib/logger');

const ITEM_SORT_COLUMNS = Object.freeze({
  rowid: 'rowid',
  createdAt: "json_extract(payload, '$.createdAt')",
  updatedAt: "json_extract(payload, '$.updatedAt')",
  sendAt: "json_extract(payload, '$.sendAt')"
});

function problem(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

// Kept outside the public asset paths. Use a persistent volume in a hosted deployment.
function openStore(location = process.env.MAILPILOT_DB || path.join(require('node:os').homedir(), '.mailpilot', 'mailpilot.sqlite')) {
  if (location !== ':memory:') fs.mkdirSync(path.dirname(location), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(location);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE NOT NULL, price INTEGER NOT NULL,
      quota INTEGER NOT NULL, description TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1
    );
    INSERT OR IGNORE INTO plans (id,name,price,quota,description) VALUES
      ('free','Free',0,20,'20 emails each month. Essential templates.'),
      ('mail100','100 emails',49,100,'100 emails for 30 days. Essential templates.'),
      ('campaigns','Campaign tools',449,1000,'1,000 emails, every template, campaign tools, and team invitations for 30 days.'),
      ('unlimited-month','Unlimited monthly',999,100000000,'Unlimited email, every template and campaign tool for 30 days.'),
      ('unlimited-year','Unlimited annual',9999,100000000,'Unlimited email, every template and campaign tool for one year.');
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, email TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'free' REFERENCES plans(id),
      expires INTEGER, requested TEXT REFERENCES plans(id), requestedAt INTEGER, decision TEXT,
      pending_order TEXT, organization TEXT, organization_verified INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS accounts_requested_timestamp_email ON accounts(requestedAt DESC,email);
    CREATE TABLE IF NOT EXISTS plan_changes (
      id INTEGER PRIMARY KEY, actor TEXT NOT NULL, account TEXT, action TEXT, changed INTEGER
    );
    CREATE INDEX IF NOT EXISTS plan_changes_actor_changed ON plan_changes(actor,changed DESC);
    CREATE TABLE IF NOT EXISTS directory (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, creator TEXT NOT NULL,
      email TEXT COLLATE NOCASE NOT NULL, data TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0,
      added TEXT NOT NULL, UNIQUE(owner,email)
    );
    CREATE INDEX IF NOT EXISTS directory_email ON directory(email);
    CREATE INDEX IF NOT EXISTS directory_owner_email_lower ON directory(owner,lower(email));
    CREATE INDEX IF NOT EXISTS directory_owner_visible_added ON directory(owner,hidden,added DESC,id DESC);
    CREATE INDEX IF NOT EXISTS directory_added ON directory(added DESC,id DESC);
    CREATE TABLE IF NOT EXISTS workspace (
      owner TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL,
      PRIMARY KEY(owner,kind,id)
    );
    CREATE INDEX IF NOT EXISTS workspace_kind_owner ON workspace(kind,owner);
    CREATE TABLE IF NOT EXISTS mail_events (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, email TEXT NOT NULL,
      subject TEXT, timestamp TEXT NOT NULL, hidden INTEGER DEFAULT 0, url TEXT
    );
    CREATE INDEX IF NOT EXISTS mail_period ON mail_events(owner,timestamp);
    CREATE INDEX IF NOT EXISTS mail_owner_hidden_period ON mail_events(owner,hidden,timestamp DESC,id DESC);
    CREATE INDEX IF NOT EXISTS mail_timestamp_owner_kind ON mail_events(timestamp,owner,kind);
    CREATE TABLE IF NOT EXISTS request_deduplication (
      key TEXT PRIMARY KEY, body_hash TEXT NOT NULL, state TEXT NOT NULL,
      status INTEGER, response_body TEXT, started_at INTEGER NOT NULL,
      completed_at INTEGER, expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS request_deduplication_expiry ON request_deduplication(expires_at);
    CREATE TABLE IF NOT EXISTS oauth_handoffs (
      id_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, provider TEXT NOT NULL,
      payload TEXT NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS oauth_handoffs_expiry ON oauth_handoffs(expires_at);
  `);
  const accountColumns = db.prepare('PRAGMA table_info(accounts)').all().map(column => column.name);
  if (!accountColumns.includes('pending_order')) db.exec('ALTER TABLE accounts ADD COLUMN pending_order TEXT');
  if (!accountColumns.includes('organization')) db.exec('ALTER TABLE accounts ADD COLUMN organization TEXT');
  if (!accountColumns.includes('organization_verified')) db.exec('ALTER TABLE accounts ADD COLUMN organization_verified INTEGER NOT NULL DEFAULT 0');
  // Migration for existing SQLite files missing the click URL column
  try { db.exec('ALTER TABLE mail_events ADD COLUMN url TEXT'); } catch { /* already exists */ }
  for (const column of ['campaign', 'variant']) {
    if (!db.prepare('PRAGMA table_info(mail_events)').all().some(c => c.name === column)) {
      db.exec('ALTER TABLE mail_events ADD COLUMN ' + column + ' TEXT');
    }
  }
  // Keep the published tiers accurate on existing installations (even after Supabase hydration).
  const CANONICAL_PLANS = [
    {id:'free',name:'Free',price:0,quota:20,description:'20 emails each month. Essential templates.',active:1},
    {id:'mail100',name:'100 emails',price:49,quota:100,description:'100 emails for 30 days. Essential templates.',active:1},
    {id:'campaigns',name:'Campaign tools',price:449,quota:1000,description:'1,000 emails, every template, campaign tools, and team invitations for 30 days.',active:1},
    {id:'unlimited-month',name:'Unlimited monthly',price:999,quota:100000000,description:'Unlimited email, every template and campaign tool for 30 days.',active:1},
    {id:'unlimited-year',name:'Unlimited annual',price:9999,quota:100000000,description:'Unlimited email, every template and campaign tool for one year.',active:1}
  ];
  function ensureCanonicalPlans() {
    for (const plan of CANONICAL_PLANS) {
      db.prepare(`INSERT INTO plans(id,name,price,quota,description,active) VALUES(?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET name=excluded.name,price=excluded.price,quota=excluded.quota,description=excluded.description,active=excluded.active`)
        .run(plan.id,plan.name,plan.price,plan.quota,plan.description,plan.active);
    }
    db.prepare("UPDATE plans SET active=0 WHERE id IN ('premium','business')").run();
  }
  ensureCanonicalPlans();
  // Any rows left 'pending' when the server restarts were interrupted before send completion.
  db.prepare("UPDATE mail_events SET kind='failed' WHERE kind='pending'").run();

  const kvSyncedKinds = new Set([
    'settings', 'admins', 'iam_roles', 'campaign_manager',
    'template', 'schedule', 'flow', 'signup', 'segment', 'design', 'collaborator', 'support_ticket',
    'contact', 'mail_event', 'account', 'plan', 'welcome_sent'
  ]);
  const kvUrl = process.env.SUPABASE_URL || '';
  const kvKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  let kvEnabled = Boolean(location !== ':memory:' && kvUrl && kvKey);
  let kvState = kvEnabled ? 'configured' : 'disabled';
  const kvRequestTimeoutMs = 15000;
  const kvHeaders = (extra = {}) => ({
    apikey: kvKey,
    Authorization: `Bearer ${kvKey}`,
    'Content-Type': 'application/json',
    ...extra
  });
  function noteKvResponse(response, operation) {
    if (response.status === 404) {
      kvEnabled = false;
      kvState = 'disabled';
      logger.error('supabase_kv_table_missing', { operation });
    } else if (!response.ok) {
      kvState = 'degraded';
      logger.warn('supabase_kv_request_failed', { operation, http_status: response.status });
    } else {
      kvState = 'ok';
    }
    return response;
  }
  function noteKvFailure(operation, error) {
    kvState = 'degraded';
    logger.warn('supabase_kv_request_failed', {
      operation,
      error_name: error?.name || 'Error',
      error_code: error?.code || 'KV_REQUEST_FAILED'
    });
  }
  function kvFetch(url, options = {}) {
    return fetch(url, {
      ...options,
      signal: options.signal || AbortSignal.timeout(kvRequestTimeoutMs)
    });
  }
  function syncKvUpsert(owner, kind, id, payload) {
    if (!kvEnabled || !kvSyncedKinds.has(kind)) return;
    kvFetch(`${kvUrl}/rest/v1/app_kv?on_conflict=owner,kind,id`, {
      method: 'POST',
      headers: kvHeaders({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify([{ owner, kind, id: id || '', payload, updated_at: new Date().toISOString() }])
    }).then(r => noteKvResponse(r, 'upsert')).catch(error => noteKvFailure('upsert', error));
  }
  function syncKvUpsertBatch(records) {
    if (!kvEnabled || !records.length) return;
    const rows = records.filter(r => kvSyncedKinds.has(r.kind)).map(r => ({
      owner: r.owner,
      kind: r.kind,
      id: r.id || '',
      payload: r.payload,
      updated_at: new Date().toISOString()
    }));
    for (let i = 0; i < rows.length; i += 200) {
      kvFetch(`${kvUrl}/rest/v1/app_kv?on_conflict=owner,kind,id`, {
        method: 'POST',
        headers: kvHeaders({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify(rows.slice(i, i + 200))
      }).then(r => noteKvResponse(r, 'upsert_batch')).catch(error => noteKvFailure('upsert_batch', error));
    }
  }
  function syncKvDelete(owner, kind, id) {
    if (!kvEnabled || !kvSyncedKinds.has(kind)) return;
    kvFetch(`${kvUrl}/rest/v1/app_kv?owner=eq.${encodeURIComponent(owner)}&kind=eq.${encodeURIComponent(kind)}&id=eq.${encodeURIComponent(id || '')}`, {
      method: 'DELETE',
      headers: kvHeaders()
    }).then(r => noteKvResponse(r, 'delete')).catch(error => noteKvFailure('delete', error));
  }
  function syncKvDeleteBatch(owner, kind, ids) {
    if (!kvEnabled || !kvSyncedKinds.has(kind) || !ids.length) return;
    for (let i = 0; i < ids.length; i += 200) {
      const group = ids.slice(i, i + 200);
      const quoted = group.map(id => `"${String(id).replace(/"/g, '""')}"`).join(',');
      kvFetch(`${kvUrl}/rest/v1/app_kv?owner=eq.${encodeURIComponent(owner)}&kind=eq.${encodeURIComponent(kind)}&id=in.(${encodeURIComponent(quoted)})`, {
        method: 'DELETE',
        headers: kvHeaders()
      }).then(r => noteKvResponse(r, 'delete_batch')).catch(error => noteKvFailure('delete_batch', error));
    }
  }
  const run = (sql,...args) => db.prepare(sql).run(...args);
  const get = (sql,...args) => db.prepare(sql).get(...args);
  const all = (sql,...args) => db.prepare(sql).all(...args);
  function atomic(operation) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  function account(id) {
    const row = get('SELECT * FROM accounts WHERE id=?', id);
    if (!row) problem('Account has not signed in yet.', 404);
    if (row.expires && row.expires <= Date.now()) {
      row.plan = 'free';
      row.expires = null;
    }
    return row;
  }
  function available(id) {
    if (typeof id !== 'string') problem('Select a plan.');
    const plan = get('SELECT * FROM plans WHERE id=? AND active=1', id);
    if (!plan) problem('This plan is unavailable.', 409);
    return plan;
  }
  function usage(id) {
    // Reset on the first day of the UTC calendar month. Clearing the feed never refunds quota.
    // Failed sends never count against quota; only recent in-flight 'pending' rows (last 2 min) are held.
    const start = new Date().toISOString().slice(0,7) + '-01';
    const pendingCutoff = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    return get(
      "SELECT count(*) AS used FROM mail_events WHERE owner=? AND timestamp>=? AND (kind='sent' OR (kind='pending' AND timestamp>=?))",
      id, start, pendingCutoff
    ).used;
  }
  function subscription(id) {
    const current = account(id);
    const plans = all('SELECT * FROM plans WHERE active=1 OR id=? ORDER BY price,quota',current.plan);
    const bonusRow = get("SELECT payload FROM workspace WHERE owner=? AND kind='referral_bonus' AND id='total'", id);
    const bonus = bonusRow ? (JSON.parse(bonusRow.payload) || {}) : {};
    const bonusCredits = Math.max(0, Number(bonus.credits) || 0);
    return { current, plans, used: usage(id), bonusCredits, referralCount: Math.max(0, Number(bonus.count) || 0) };
  }
  const configuredPlans = [
    ['free','Free',0,20,'20 emails each month. Essential templates.'],
    ['mail100','100 emails',49,100,'100 emails for 30 days. Essential templates.'],
    ['campaigns','Campaign tools',449,5000,'5,000 emails, all templates, campaign tools, and team invitations for 30 days.'],
    ['unlimited-month','Unlimited monthly',999,100000000,'Unlimited email and all tools for 30 days.'],
    ['unlimited-year','Unlimited annual',9999,100000000,'Unlimited email and all tools for one year.']
  ];
  for (const [id,name,price,quota,description] of configuredPlans) {
    run('UPDATE plans SET name=?,price=?,quota=?,description=?,active=1 WHERE id=?',name,price,quota,description,id);
    if (!get('SELECT id FROM plans WHERE id=?',id)) run('INSERT INTO plans(id,name,price,quota,description,active) VALUES(?,?,?,?,?,1)',id,name,price,quota,description);
  }
  // Remove retired legacy plans (Premium / Business) when no account references them
  for (const legacyId of ['premium', 'business']) {
    const legacy = get('SELECT id, active FROM plans WHERE id=?', legacyId);
    if (!legacy || legacy.active) continue;
    const refs = get('SELECT COUNT(*) AS n FROM accounts WHERE plan=? OR requested=?', legacyId, legacyId);
    if (!refs || Number(refs.n) === 0) {
      run('DELETE FROM plans WHERE id=?', legacyId);
    }
  }
  function change(actor, id, action) {
    run('INSERT INTO plan_changes(actor,account,action,changed) VALUES(?,?,?,?)',actor,id,action,Date.now());
  }
  function contact(row) {
    if (!row) return null;
    const data = JSON.parse(row.data);
    return {...data,id:row.id,email:row.email,is_deleted:Boolean(row.hidden),added:row.added,
      custom:{...data.custom,created_by:row.creator}};
  }
  function editable(user,admin,id) {
    const row = get('SELECT * FROM directory WHERE id=?',id);
    if (row && !admin && row.owner !== user.id) problem('Member not found.',404);
    return row;
  }
  function syncContact(id) {
    const row = get('SELECT * FROM directory WHERE id=?', id);
    if (row) syncKvUpsert(row.owner, 'contact', row.id, row);
  }
  function syncContacts(ids) {
    const unique = [...new Set(ids)];
    if (!kvEnabled || !unique.length) return;
    const rows = [];
    for (let i = 0; i < unique.length; i += 500) {
      const chunk = unique.slice(i, i + 500);
      rows.push(...all(`SELECT * FROM directory WHERE id IN (${chunk.map(() => '?').join(',')})`, ...chunk));
    }
    syncKvUpsertBatch(rows.map(row => ({
      owner: row.owner, kind: 'contact', id: row.id,
      payload: row
    })));
  }
  function syncEvents(ids) {
    const unique = [...new Set(ids)];
    if (!kvEnabled || !unique.length) return;
    const rows = [];
    for (let i = 0; i < unique.length; i += 500) {
      const chunk = unique.slice(i, i + 500);
      rows.push(...all(`SELECT * FROM mail_events WHERE id IN (${chunk.map(() => '?').join(',')})`, ...chunk));
    }
    syncKvUpsertBatch(rows.map(row => ({ owner: row.owner, kind: 'mail_event', id: row.id, payload: row })));
  }
  function syncEvent(id) {
    const row = get('SELECT * FROM mail_events WHERE id=?', id);
    if (row) syncKvUpsert(row.owner, 'mail_event', row.id, row);
  }
  function syncAccount(id) {
    const row = get('SELECT * FROM accounts WHERE id=?', id);
    if (row) syncKvUpsert(row.id, 'account', 'plan', row);
  }
  function syncPlan(id) {
    const row = get('SELECT * FROM plans WHERE id=?', id);
    if (row) syncKvUpsert('__system__', 'plan', row.id, row);
  }

  return {
    isPersistent: () => location !== ':memory:',
    contacts(user,admin) {
      const rows = (admin ? all('SELECT * FROM directory ORDER BY added DESC,id') :
        all('SELECT * FROM directory WHERE owner=? AND hidden=0 ORDER BY added DESC,id',user.id)).map(contact);
      return admin ? rows : rows.filter(r => !r.custom?.user_hidden);
    },
    recipient(user,admin,email,id) {
      const row = id ? editable(user,admin,id) :
        get('SELECT * FROM directory WHERE owner=? AND email=?',user.id,email);
      return row && row.email.toLowerCase()===email.toLowerCase() ? contact(row) : null;
    },
    saveContacts(user,admin,members,preference=false) {
      // One address per owner. Editing the address hides the original instead of overwriting it.
      const saved = atomic(()=>members.map(m=>{
        const email = m.email.trim().toLowerCase();
        const old = m.id && editable(user,admin,m.id);
        if (!old && m.id?.startsWith('mp_')) problem('Member no longer exists. Refresh your list.',409);
        const owner = old?.owner || user.id;
        const prior = get('SELECT * FROM directory WHERE owner=? AND email=?',owner,email);
        if (prior && !prior.hidden && !contact(prior)?.custom?.user_hidden && prior.id!==old?.id) problem('This address is already on your list.',409);
        if (old && old.email!==email) run('UPDATE directory SET hidden=1 WHERE id=?',old.id);
        const id = prior?.id || 'mp_'+randomUUID();
        const existing = contact(prior);
        const custom = {...existing?.custom,...m.custom};
        for (const key of ['settings','created_by','role','owner','unsubscribed','user_hidden']) delete custom[key];
        if (preference ? m.custom?.unsubscribed===true : existing?.custom?.unsubscribed) custom.unsubscribed=true;
        const data = JSON.stringify({name:m.name || email.split('@')[0],college:m.college || '',phone:m.phone || '',
          group:m.group || 'General',custom});
        run('INSERT INTO directory VALUES(?,?,?,?,?,0,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data,hidden=0',
          id,owner,old?.creator || user.email,email,data,new Date().toISOString());
        return contact(get('SELECT * FROM directory WHERE id=?',id));
      }));
      syncContacts(saved.map(row => row.id));
      return saved;
    },
    removeContact(user,admin,id,hard) {
      if (hard && !admin) problem('Admin access required.',403);
      const row = editable(user,admin,id);
      if (!row) problem('Member not found.',404);
      run(hard?'DELETE FROM directory WHERE id=?':'UPDATE directory SET hidden=1 WHERE id=?',id);
      if (hard) syncKvDelete(row.owner, 'contact', id);
      else syncContact(id);
    },
    removeContacts(user,admin,ids,hard) {
      if (hard && !admin) problem('Admin access required.',403);
      const unique = [...new Set(ids)];
      if (!unique.length) return 0;
      const rows = [];
      for (let i = 0; i < unique.length; i += 500) {
        const group = unique.slice(i, i + 500);
        rows.push(...all(`SELECT id,owner FROM directory WHERE id IN (${group.map(() => '?').join(',')})`, ...group));
      }
      const allowed = rows.filter(row => admin || row.owner === user.id);
      if (!allowed.length) return 0;
      const allowedIds = allowed.map(row => row.id);
      for (let i = 0; i < allowedIds.length; i += 500) {
        const group = allowedIds.slice(i, i + 500);
        const marks = group.map(() => '?').join(',');
        if (hard) run(`DELETE FROM directory WHERE id IN (${marks})`, ...group);
        else run(`UPDATE directory SET hidden=1 WHERE id IN (${marks})`, ...group);
      }
      if (hard) {
        const byOwner = new Map();
        for (const row of allowed) byOwner.set(row.owner, [...(byOwner.get(row.owner) || []), row.id]);
        for (const [owner, group] of byOwner) syncKvDeleteBatch(owner, 'contact', group);
      } else syncContacts(allowedIds);
      return allowed.length;
    },
    hideContactsForUser(user,ids) {
      const unique = [...new Set(ids)];
      if (!unique.length) return 0;
      const rows = [];
      for (let i = 0; i < unique.length; i += 500) {
        const group = unique.slice(i, i + 500);
        rows.push(...all(`SELECT id,data FROM directory WHERE owner=? AND id IN (${group.map(() => '?').join(',')})`, user.id, ...group));
      }
      for (const row of rows) {
        const data = JSON.parse(row.data);
        data.custom = { ...(data.custom || {}), user_hidden: true };
        run('UPDATE directory SET data=? WHERE id=?', JSON.stringify(data), row.id);
      }
      syncContacts(rows.map(row => row.id));
      return rows.length;
    },
    hideContactForUser(user,admin,id) {
      const row = editable(user,admin,id);
      if (!row) problem('Member not found.',404);
      const data = JSON.parse(row.data);
      data.custom = { ...(data.custom || {}), user_hidden: true };
      run('UPDATE directory SET data=? WHERE id=?',JSON.stringify(data),id);
      syncContact(id);
    },
    setPreference(email,unsubscribe,id,ownerId) {
      const updated = atomic(()=>{
        const normEmail = String(email || '').trim().toLowerCase();
        const rows = id && ownerId
          ? all('SELECT * FROM directory WHERE LOWER(email)=? AND id=? AND owner=?',normEmail,id,ownerId)
          : id
            ? all('SELECT * FROM directory WHERE LOWER(email)=? AND id=?',normEmail,id)
            : ownerId
              ? all('SELECT * FROM directory WHERE LOWER(email)=? AND owner=?',normEmail,ownerId)
              : [];
        for (const row of rows) {
          const data = JSON.parse(row.data);
          if (unsubscribe) data.custom.unsubscribed=true;
          else delete data.custom.unsubscribed;
          run('UPDATE directory SET data=? WHERE id=?',JSON.stringify(data),row.id);
        }
        return rows.map(row => row.id);
      });
      syncContacts(updated);
      return updated.length;
    },
    kvStatus: () => kvState,
    backupTo: destination => backup(db, destination),
    close: () => db.close(),
    identify({id,email}) {
      const res = run(`INSERT INTO accounts(id,email) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email
           WHERE email<>excluded.email`,id,email);
      if (res.changes) syncAccount(id);
    },
    activatePaidPlan(id, planId, orderId, paymentId) {
      return atomic(() => {
        const current = account(id);
        const plan = available(planId);
        const pending = String(current.pending_order || '');
        const [storedOrderId, storedPlanId] = pending.includes(':') ? pending.split(':') : [pending, ''];
        if (!orderId || !storedOrderId || storedOrderId !== orderId) problem('Payment order is expired or already used.',409);
        if (storedPlanId && storedPlanId !== planId) problem('Payment order does not match the selected plan.',400);
        const duration = planId === 'unlimited-year' ? 365 : 30;
        const expires = Date.now() + duration * 86400000;
        run("UPDATE accounts SET plan=?,expires=?,requested=NULL,requestedAt=NULL,decision='active',pending_order=NULL WHERE id=?",planId,expires,id);
        change(id,id,'Razorpay payment '+paymentId+' activated '+planId);
        syncAccount(id);
        return subscription(id);
      });
    },
    setPendingOrder(id, orderId, planId = '') {
      run('UPDATE accounts SET pending_order=? WHERE id=?',planId ? `${orderId}:${planId}` : orderId,id);
    },
    setOrganizationVerified(id, verified) {
      run('UPDATE accounts SET organization_verified=? WHERE id=?',Number(verified),id);
      syncAccount(id);
    },
    expiringPaidAccounts(daysAhead = 3) {
      const now = Date.now();
      const cutoff = now + Math.max(1, Number(daysAhead) || 3) * 86400000;
      const rows = all("SELECT a.id, a.email, a.plan, a.expires, p.name AS planName FROM accounts a LEFT JOIN plans p ON p.id=a.plan WHERE a.plan<>'free' AND a.expires>? AND a.expires<=?", now, cutoff);
      return rows;
    },
    subscription,
    overview(page = { limit: 100, offset: 0 }) {
      const start = new Date().toISOString().slice(0,7) + '-01';
      const pendingCutoff = new Date(Date.now() - 2 * 60 * 1000).toISOString();
      const total = get('SELECT COUNT(*) AS total FROM accounts').total;
      const accounts = all(`SELECT a.*, COALESCE(u.used,0) AS used FROM accounts a
        LEFT JOIN (
          SELECT owner, COUNT(*) AS used FROM mail_events
          WHERE timestamp>=? AND (kind='sent' OR (kind='pending' AND timestamp>=?)) GROUP BY owner
        ) u ON u.owner=a.id
        ORDER BY a.requestedAt DESC,a.email LIMIT ? OFFSET ?`,start,pendingCutoff,page.limit,page.offset)
        .map(row => row.expires && row.expires <= Date.now() ? {...row,plan:'free',expires:null} : row);
      return {
        plans: all('SELECT * FROM plans ORDER BY price,quota'),
        accounts,
        pagination: pageMeta(total,page)
      };
    },
    paymentsOverview() {
      const now = Date.now();
      const plans = all('SELECT * FROM plans ORDER BY price,quota');
      const planMap = new Map(plans.map(p => [p.id, p]));
      const accounts = all('SELECT id,email,plan,expires,requested,requestedAt,decision FROM accounts');
      const activeByPlan = new Map();
      let activePaidCount = 0;
      let mrrInr = 0;
      let pendingRequests = 0;
      for (const acc of accounts) {
        if (acc.requested) pendingRequests++;
        const expired = acc.expires && acc.expires <= now;
        const effectivePlan = expired ? 'free' : (acc.plan || 'free');
        activeByPlan.set(effectivePlan, (activeByPlan.get(effectivePlan) || 0) + 1);
        if (effectivePlan !== 'free') {
          activePaidCount++;
          const plan = planMap.get(effectivePlan);
          if (plan && plan.price > 0) {
            mrrInr += effectivePlan === 'unlimited-year' ? Math.round(plan.price / 12) : plan.price;
          }
        }
      }
      const breakdown = plans.map(p => {
        const subscribers = activeByPlan.get(p.id) || 0;
        const monthlyEstimate = p.id === 'unlimited-year'
          ? Math.round((p.price / 12) * subscribers)
          : (p.price || 0) * subscribers;
        return {
          id: p.id,
          name: p.name,
          price: p.price || 0,
          active: Boolean(p.active),
          subscribers,
          monthlyEstimate
        };
      });
      const events = all(
        `SELECT c.id, c.actor, c.account, c.action, c.changed, a.email AS accountEmail
         FROM plan_changes c
         LEFT JOIN accounts a ON a.id = c.account
         ORDER BY c.changed DESC
         LIMIT 100`
      ).map(row => {
        const action = String(row.action || '');
        const payMatch = action.match(/Razorpay payment (\S+) activated (\S+)/i);
        let type = 'change';
        let paymentId = '';
        let amount = null;
        if (payMatch) {
          type = 'payment';
          paymentId = payMatch[1];
          const p = planMap.get(payMatch[2]);
          if (p) amount = p.price;
        } else if (/request/i.test(action)) {
          type = 'request';
        }
        return {
          id: row.id,
          email: row.accountEmail || row.account || 'Unknown',
          action,
          type,
          paymentId,
          amount,
          changed: row.changed
        };
      });
      const paymentCount = events.filter(e => e.type === 'payment').length;
      const recordedRevenueInr = events
        .filter(e => e.type === 'payment' && typeof e.amount === 'number')
        .reduce((sum, e) => sum + e.amount, 0);
      return {
        kpis: {
          activePaidCount,
          mrrInr,
          paymentCount,
          recordedRevenueInr,
          pendingRequests
        },
        breakdown,
        events,
        gatewayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET)
      };
    },
    allTimeMailStats() {
      const row = get(
        `SELECT
           COALESCE(SUM(CASE WHEN kind='sent' THEN 1 ELSE 0 END), 0) AS sent,
           COALESCE(SUM(CASE WHEN kind='failed' THEN 1 ELSE 0 END), 0) AS failed
         FROM mail_events
         WHERE kind IN ('sent','failed')`
      ) || {};
      const sent = Number(row.sent) || 0;
      const failed = Number(row.failed) || 0;
      const total = sent + failed;
      return {
        sent,
        failed,
        total,
        successRate: total ? Math.round((sent / total) * 100) : 0
      };
    },
    deletePlan(actor, planId) {
      return atomic(() => {
        const id = String(planId || '').trim();
        if (!id) problem('Missing plan id.');
        if (id === 'free') problem('The default Free plan cannot be deleted.');
        const existing = get('SELECT * FROM plans WHERE id=?', id);
        if (!existing) problem('Plan not found.', 404);
        const refs = get('SELECT COUNT(*) AS n FROM accounts WHERE plan=? OR requested=?', id, id);
        if (refs && Number(refs.n) > 0) problem('Cannot delete a plan that is still assigned or requested by an account.', 409);
        run('DELETE FROM plans WHERE id=?', id);
        change(actor, null, 'Deleted plan ' + existing.name + ' (' + id + ')');
        return { deleted: id };
      });
    },
    updatePlan(actor,input) {
      return atomic(() => {
        const {id, price, quota, active} = input;
        const name = typeof input.name === 'string' ? input.name.trim() : '';
        const description = typeof input.description === 'string' ? input.description.trim() : '';
        if (!name || name.length>40 || description.length>160 || !Number.isSafeInteger(price) ||
            price<0 || price>10000000 || !Number.isSafeInteger(quota) || quota<1 ||
            quota>100000000 || typeof active !== 'boolean') problem('Check the name, price and monthly email limit.');
        if (id && (typeof id !== 'string' || !get('SELECT id FROM plans WHERE id=?',id))) problem('Unknown plan.');
        if (id==='free' && (price!==0 || !active)) problem('The default plan must stay free and available.');
        if (get('SELECT id FROM plans WHERE name=? AND id<>?',name,id || '')) problem('Plan name already exists.',409);
        const key = id || randomUUID();
        run(`INSERT INTO plans VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,
             price=excluded.price,quota=excluded.quota,description=excluded.description,active=excluded.active`,
          key,name,price,quota,description,Number(active));
        if (!active) run("UPDATE accounts SET requested=NULL,requestedAt=NULL,decision='unavailable' WHERE requested=?",key);
        change(actor,null,'Updated plan '+key);
        syncPlan(key);
        return key;
      });
    },
    request(id,plan) {
      atomic(() => {
        if (plan !== null) available(plan);
        if (plan === 'free' && account(id).plan === 'free') problem('Already on the default plan.');
        run('UPDATE accounts SET requested=?,requestedAt=?,decision=NULL WHERE id=?',plan,plan?Date.now():null,id);
        change(id,id,plan ? 'Requested '+plan : 'Cancelled request');
        syncAccount(id);
      });
    },
    assign(actor,id,{action,plan}) {
      atomic(() => {
        if (typeof id !== 'string') problem('Choose an account.');
        const current = account(id);
        if (!['approve','decline','assign'].includes(action)) problem('Invalid action.');
        if (action !== 'assign' && (!current.requested || plan !== current.requested)) problem('Request changed. Refresh and try again.',409);
        if (action === 'decline') {
          run("UPDATE accounts SET requested=NULL,requestedAt=NULL,decision='declined' WHERE id=?",id);
        } else {
          available(plan);
          const base = current.plan === plan && current.expires ? current.expires : Date.now();
          const expires = plan === 'free' ? null : base + 30*86400000;
          run("UPDATE accounts SET plan=?,expires=?,requested=NULL,requestedAt=NULL,decision='active' WHERE id=?",plan,expires,id);
        }
        change(actor,id,action+' '+plan);
        syncAccount(id);
      });
    },
    reserve(id,email,subject,campaign='',variant='') {
      return atomic(() => {
        const {current,plans,used,bonusCredits = 0} = subscription(id);
        const planQuota = plans.find(p=>p.id===current.plan).quota;
        if (used >= planQuota + bonusCredits) return null;
        const key = randomUUID();
        run("INSERT INTO mail_events(id,owner,kind,email,subject,timestamp,campaign,variant) VALUES(?,?,'pending',?,?,?,?,?)",
          key,id,email,subject,new Date().toISOString(),campaign,variant);
        return key;
      });
    },
    isBounceSuppressed(ownerId, email) {
      const key = String(email || '').trim().toLowerCase();
      if (!ownerId || !key) return false;
      const row = get("SELECT payload FROM workspace WHERE owner=? AND kind='bounce_state' AND id=?", ownerId, key);
      if (!row) return false;
      try { return Boolean(JSON.parse(row.payload)?.suppressed); } catch { return false; }
    },
    clearBounce(ownerId, email) {
      const key = String(email || '').trim().toLowerCase();
      if (!ownerId || !key) return;
      const changes = run("DELETE FROM workspace WHERE owner=? AND kind='bounce_state' AND id=?", ownerId, key).changes;
      if (changes) syncKvDelete(ownerId, 'bounce_state', key);
    },
    recordBounceFailure(ownerId, email) {
      const key = String(email || '').trim().toLowerCase();
      if (!ownerId || !key) return { count: 0, suppressed: false };
      const existing = get("SELECT payload FROM workspace WHERE owner=? AND kind='bounce_state' AND id=?", ownerId, key);
      let prev = { count: 0, suppressed: false };
      if (existing) { try { prev = JSON.parse(existing.payload) || prev; } catch {} }
      const nextCount = (Number(prev.count) || 0) + 1;
      const suppressed = nextCount >= 3;
      const value = { email: key, count: nextCount, suppressed, updatedAt: new Date().toISOString() };
      run("INSERT INTO workspace VALUES(?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET payload=excluded.payload", ownerId, 'bounce_state', key, JSON.stringify(value));
      syncKvUpsert(ownerId, 'bounce_state', key, value);
      if (suppressed) {
        const contactRow = get('SELECT id, data FROM directory WHERE owner=? AND LOWER(email)=?', ownerId, key);
        if (contactRow) {
          try {
            const data = JSON.parse(contactRow.data) || {};
            data.custom = { ...(data.custom || {}), bounced: true, bounceCount: nextCount };
            run('UPDATE directory SET data=? WHERE id=?', JSON.stringify(data), contactRow.id);
            syncContact(contactRow.id);
          } catch {}
        }
      }
      return value;
    },
    claimReferral(newUserId, referrerId) {
      const ref = String(referrerId || '').trim();
      if (!newUserId || !ref || ref === newUserId) return { ok: false, reason: 'invalid' };
      const referrerAcc = get('SELECT id FROM accounts WHERE id=?', ref);
      if (!referrerAcc) return { ok: false, reason: 'unknown_referrer' };
      const existing = get("SELECT payload FROM workspace WHERE owner=? AND kind='referral_origin' AND id='meta'", newUserId);
      if (existing) return { ok: false, reason: 'already_claimed' };
      const meta = { referrerId: ref, claimedAt: new Date().toISOString(), rewarded: false };
      run("INSERT INTO workspace VALUES(?,?,?,?)", newUserId, 'referral_origin', 'meta', JSON.stringify(meta));
      syncKvUpsert(newUserId, 'referral_origin', 'meta', meta);
      return { ok: true };
    },
    maybeRewardReferralOnSend(newUserId) {
      if (!newUserId) return false;
      const row = get("SELECT payload FROM workspace WHERE owner=? AND kind='referral_origin' AND id='meta'", newUserId);
      if (!row) return false;
      let meta = null;
      try { meta = JSON.parse(row.payload); } catch { return false; }
      if (!meta || meta.rewarded || !meta.referrerId || meta.referrerId === newUserId) return false;
      const updatedMeta = { ...meta, rewarded: true, rewardedAt: new Date().toISOString() };
      run("UPDATE workspace SET payload=? WHERE owner=? AND kind='referral_origin' AND id='meta'", JSON.stringify(updatedMeta), newUserId);
      syncKvUpsert(newUserId, 'referral_origin', 'meta', updatedMeta);
      const bonusRow = get("SELECT payload FROM workspace WHERE owner=? AND kind='referral_bonus' AND id='total'", meta.referrerId);
      let bonus = { count: 0, credits: 0 };
      if (bonusRow) { try { bonus = JSON.parse(bonusRow.payload) || bonus; } catch {} }
      const nextBonus = { count: (Number(bonus.count) || 0) + 1, credits: (Number(bonus.credits) || 0) + 10, updatedAt: new Date().toISOString() };
      run("INSERT INTO workspace VALUES(?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET payload=excluded.payload", meta.referrerId, 'referral_bonus', 'total', JSON.stringify(nextBonus));
      syncKvUpsert(meta.referrerId, 'referral_bonus', 'total', nextBonus);
      return true;
    },
    finish(key,success) {
      run("UPDATE mail_events SET kind=? WHERE id=? AND kind='pending'",success?'sent':'failed',key);
      if (success) syncEvent(key);
    },
    claimIdempotency(key,bodyHash,startedAt,ttlSeconds) {
      return atomic(() => {
        run('DELETE FROM request_deduplication WHERE expires_at<=?', startedAt);
        const existing = get('SELECT * FROM request_deduplication WHERE key=?', key);
        if (existing) {
          const record = {
            bodyHash: existing.body_hash,
            state: existing.state,
            status: existing.status,
            startedAt: existing.started_at,
            completedAt: existing.completed_at
          };
          if (existing.response_body !== null) record.body = JSON.parse(existing.response_body);
          return { claimed: false, record };
        }
        run('INSERT INTO request_deduplication (key,body_hash,state,started_at,expires_at) VALUES(?,?,\'processing\',?,?)',
          key, bodyHash, startedAt, startedAt + ttlSeconds * 1000);
        return { claimed: true, record: { bodyHash, state: 'processing', startedAt } };
      });
    },
    completeIdempotency(key,record) {
      const responseBody = Object.hasOwn(record, 'body') ? JSON.stringify(record.body) : null;
      const updated = run(`UPDATE request_deduplication
        SET state='complete',status=?,response_body=?,completed_at=?,expires_at=?
        WHERE key=? AND body_hash=? AND state='processing'`,
        record.status, responseBody, record.completedAt, record.expiresAt, key, record.bodyHash);
      return updated.changes === 1;
    },
    createOAuthHandoff(idHash,userId,provider,payload,ttlMs=120000) {
      if (!idHash || !userId || !['gmail','outlook','zoho'].includes(provider)) return false;
      const createdAt = Date.now();
      return atomic(() => {
        run('DELETE FROM oauth_handoffs WHERE expires_at<=?', createdAt);
        run('INSERT INTO oauth_handoffs (id_hash,user_id,provider,payload,created_at,expires_at) VALUES(?,?,?,?,?,?)',
          idHash, String(userId), provider, JSON.stringify(payload), createdAt, createdAt + ttlMs);
        return true;
      });
    },
    completeOAuthHandoff(idHash,userId,provider,now=Date.now()) {
      if (!idHash || !userId || !['gmail','outlook','zoho'].includes(provider)) return null;
      const result = atomic(() => {
        run('DELETE FROM oauth_handoffs WHERE expires_at<=?', now);
        const row = get('SELECT payload FROM oauth_handoffs WHERE id_hash=? AND user_id=? AND provider=? AND expires_at>?',
          idHash, String(userId), provider, now);
        if (!row) return null;
        const patch = JSON.parse(row.payload);
        if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return null;
        const currentRow = get('SELECT payload FROM workspace WHERE owner=? AND kind=? AND id=?', String(userId), 'settings', '');
        const current = currentRow ? JSON.parse(currentRow.payload) : {};
        const next = { ...current, ...patch };
        run('INSERT INTO workspace(owner,kind,id,payload) VALUES(?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET payload=excluded.payload',
          String(userId), 'settings', '', JSON.stringify(next));
        const removed = run('DELETE FROM oauth_handoffs WHERE id_hash=? AND user_id=? AND provider=?',
          idHash, String(userId), provider);
        return removed.changes === 1 ? { patch, settings: next } : null;
      });
      if (result) syncKvUpsert(String(userId), 'settings', '', result.settings);
      return result?.patch || null;
    },
    open(key) {
      const eventId = randomUUID();
      const res = run(`INSERT INTO mail_events (id,owner,kind,email,subject,timestamp,campaign,variant)
           SELECT ?,owner,'open',email,subject,?,campaign,variant FROM mail_events WHERE id=? AND kind='sent' AND hidden=0`,
        eventId,new Date().toISOString(),key);
      if (res.changes) syncEvent(eventId);
    },
    click(key, url) {
      const eventId = randomUUID();
      const res = run(`INSERT INTO mail_events (id,owner,kind,email,subject,timestamp,url,campaign,variant)
           SELECT ?,owner,'click',email,subject,?,?,campaign,variant FROM mail_events WHERE id=? AND kind='sent' AND hidden=0`,
        eventId,new Date().toISOString(),String(url || '').slice(0, 1000),key);
      if (res.changes) syncEvent(eventId);
    },
    logs(owner) {
      return all("SELECT id,kind AS type,email,subject,timestamp,url,campaign,variant FROM mail_events WHERE owner=? AND hidden=0 AND kind<>'pending' ORDER BY timestamp",owner);
    },
    logsPage(owner,limit,offset) {
      const total = get("SELECT COUNT(*) AS total FROM mail_events WHERE owner=? AND hidden=0 AND kind<>'pending'",owner).total;
      const data = all("SELECT id,kind AS type,email,subject,timestamp,url,campaign,variant FROM mail_events WHERE owner=? AND hidden=0 AND kind<>'pending' ORDER BY timestamp DESC,id DESC LIMIT ? OFFSET ?",owner,limit,offset);
      return { data, total };
    },
    logSummary(owner) {
      return get(`SELECT
        SUM(CASE WHEN kind='sent' THEN 1 ELSE 0 END) AS totalSent,
        COUNT(DISTINCT CASE WHEN kind='sent' THEN NULLIF(LOWER(email),'') END) AS uniqueSent,
        SUM(CASE WHEN kind='open' THEN 1 ELSE 0 END) AS totalOpens,
        COUNT(DISTINCT CASE WHEN kind='open' THEN NULLIF(LOWER(email),'') END) AS uniqueOpens,
        SUM(CASE WHEN kind='click' THEN 1 ELSE 0 END) AS totalClicks,
        COUNT(DISTINCT CASE WHEN kind='click' THEN NULLIF(LOWER(email),'') END) AS uniqueClicks
        FROM mail_events WHERE owner=? AND hidden=0`,owner);
    },
    clear(owner) {
      const rows = all("SELECT id FROM mail_events WHERE owner=? AND hidden=0 AND kind<>'pending'", owner);
      run("UPDATE mail_events SET hidden=1,email='',subject='',url='' WHERE owner=? AND kind<>'pending'",owner);
      syncEvents(rows.map(r => r.id));
    },
    eraseUserData(user) {
      const ownerId = String(user.id || '');
      const ownerEmail = String(user.email || '').trim().toLowerCase();
      const wsRows = all("SELECT kind,id FROM workspace WHERE owner=? AND kind NOT IN ('welcome_sent','referral_bonus','referral_origin')", ownerId);
      run("DELETE FROM workspace WHERE owner=? AND kind NOT IN ('welcome_sent','referral_bonus','referral_origin')", ownerId);
      for (const r of wsRows) syncKvDelete(ownerId, r.kind, r.id);
      // Permanently remove local contacts owned by this user
      const contactRows = all('SELECT id FROM directory WHERE owner=? OR LOWER(creator)=?', ownerId, ownerEmail);
      run('DELETE FROM directory WHERE owner=? OR LOWER(creator)=?', ownerId, ownerEmail);
      for (const c of contactRows) syncKvDelete('__contact__', 'contact', c.id);
      // Preserve mail_events so previous email sent history and monthly quota usage remain intact
      return {
        workspaceItems: wsRows.length,
        localContacts: contactRows.length,
        eventsCleared: 0
      };
    },
    lookup(kind,id) {
      const row = get('SELECT owner,payload FROM workspace WHERE kind=? AND id=?',kind,id);
      return row ? {...JSON.parse(row.payload),owner:row.owner,id} : null;
    },
    read(owner,kind,id='') {
      const row = get('SELECT payload FROM workspace WHERE owner=? AND kind=? AND id=?',owner,kind,id);
      return row ? JSON.parse(row.payload) : null;
    },
    write(owner,kind,value,id='') {
      run('INSERT INTO workspace VALUES(?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET payload=excluded.payload',owner,kind,id,JSON.stringify(value));
      syncKvUpsert(owner, kind, id, value);
    },
    removeItem(owner,kind,id) {
      const changes = run('DELETE FROM workspace WHERE owner=? AND kind=? AND id=?',owner,kind,id).changes;
      if (changes) syncKvDelete(owner, kind, id);
      return changes;
    },
    items(owner,kind) {
      const query = 'SELECT id,payload FROM workspace WHERE kind=?';
      return (owner ? all(query+' AND owner=?',kind,owner) : all(query,kind))
        .map(r => ({ ...JSON.parse(r.payload), id: r.id }));
    },
    itemsPage(owner,kind,limit,offset,sortField = 'rowid',descending = true) {
      const sortColumn = Object.hasOwn(ITEM_SORT_COLUMNS, sortField) ? ITEM_SORT_COLUMNS[sortField] : ITEM_SORT_COLUMNS.rowid;
      const order = descending ? 'DESC' : 'ASC';
      const where = owner ? 'WHERE owner=? AND kind=?' : 'WHERE kind=?';
      const args = owner ? [owner,kind] : [kind];
      const total = get(`SELECT COUNT(*) AS total FROM workspace ${where}`,...args).total;
      const rows = all(`SELECT id,payload FROM workspace ${where} ORDER BY ${sortColumn} ${order},id ${order} LIMIT ? OFFSET ?`,
        ...args,limit,offset);
      return { data: rows.map(r => ({ ...JSON.parse(r.payload), id: r.id })), total };
    },
    itemsByOwners(owners,kind) {
      const ids = [...new Set((owners || []).filter(id => typeof id === 'string' && id))];
      const result = new Map(ids.map(id => [id, []]));
      if (!ids.length) return result;
      for (let i = 0; i < ids.length; i += 500) {
        const chunk = ids.slice(i, i + 500);
        const placeholders = chunk.map(() => '?').join(',');
        const rows = all(`SELECT owner,id,payload FROM workspace WHERE kind=? AND owner IN (${placeholders})`,kind,...chunk);
        for (const row of rows) result.get(row.owner)?.push({ ...JSON.parse(row.payload), id: row.id });
      }
      return result;
    },
    async hydrateFromSupabase() {
      if (!kvEnabled) return 0;
      try {
        let total = 0;
        let offset = 0;
        const pageSize = 1000;
        while (offset < 50000) {
          const res = noteKvResponse(await kvFetch(`${kvUrl}/rest/v1/app_kv?select=owner,kind,id,payload&order=owner,kind,id&limit=${pageSize}&offset=${offset}`, {
            headers: kvHeaders()
          }), 'hydrate');
          if (!res.ok) {
            return total;
          }
          const rows = await res.json();
          if (!Array.isArray(rows) || !rows.length) break;
          for (const r of rows) {
            if (!r?.owner || !r?.kind || !r.payload) continue;
            const p = r.payload;
            if (r.kind === 'contact' && p.id && p.owner && p.email) {
              run(`INSERT INTO directory(id,owner,creator,email,data,hidden,added) VALUES(?,?,?,?,?,?,?)
                   ON CONFLICT(id) DO UPDATE SET owner=excluded.owner,creator=excluded.creator,email=excluded.email,data=excluded.data,hidden=excluded.hidden,added=excluded.added`,
                p.id, p.owner, p.creator || '', p.email, typeof p.data === 'string' ? p.data : JSON.stringify(p.data || {}), Number(p.hidden || 0), p.added || new Date().toISOString());
            } else if (r.kind === 'mail_event' && p.id && p.owner) {
              run(`INSERT INTO mail_events(id,owner,kind,email,subject,timestamp,hidden,url,campaign,variant) VALUES(?,?,?,?,?,?,?,?,?,?)
                   ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,email=excluded.email,subject=excluded.subject,timestamp=excluded.timestamp,hidden=excluded.hidden,url=excluded.url,campaign=excluded.campaign,variant=excluded.variant`,
                p.id, p.owner, p.kind, p.email || '', p.subject || '', p.timestamp || new Date().toISOString(), Number(p.hidden || 0), p.url || null, p.campaign || null, p.variant || null);
            } else if (r.kind === 'account' && p.id && p.email) {
              run(`INSERT INTO accounts(id,email,plan,expires,requested,requestedAt,decision) VALUES(?,?,?,?,?,?,?)
                   ON CONFLICT(id) DO UPDATE SET email=excluded.email,plan=excluded.plan,expires=excluded.expires,requested=excluded.requested,requestedAt=excluded.requestedAt,decision=excluded.decision`,
                p.id, p.email, p.plan || 'free', p.expires ?? null, p.requested ?? null, p.requestedAt ?? null, p.decision ?? null);
            } else if (r.kind === 'plan' && p.id && p.name) {
              run(`INSERT INTO plans(id,name,price,quota,description,active) VALUES(?,?,?,?,?,?)
                   ON CONFLICT(id) DO UPDATE SET name=excluded.name,price=excluded.price,quota=excluded.quota,description=excluded.description,active=excluded.active`,
                p.id, p.name, Number(p.price || 0), Number(p.quota || 500), p.description || '', Number(p.active ?? 1));
            } else {
              run('INSERT INTO workspace VALUES(?,?,?,?) ON CONFLICT(owner,kind,id) DO UPDATE SET payload=excluded.payload',
                String(r.owner), String(r.kind), String(r.id || ''), JSON.stringify(p));
            }
            total++;
          }
          if (rows.length < pageSize) break;
          offset += pageSize;
        }
        ensureCanonicalPlans();
        if (kvEnabled) kvState = 'ok';
        return total;
      } catch (error) {
        noteKvFailure('hydrate', error);
        return 0;
      }
    },
    campaigns(owner) {
      const query = "SELECT payload FROM workspace WHERE kind='campaign'";
      return (owner ? all(query+' AND owner=?',owner) : all(query)).map(r=>JSON.parse(r.payload))
        .sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
    },
    removeCampaign(owner,id) {
      return run("DELETE FROM workspace WHERE owner=? AND kind='campaign' AND id=?",owner,id).changes;
    }
  };
}

function registerSubscriptions(app,store,requireAuth,isAdminUser) {
  const DEFAULT_COUPONS = { MAILPILOT10: 10, FEST20: 20, LAUNCH25: 25 };
  function loadCouponMap() {
    const saved = store.read('__system__', 'coupons', 'active');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return { ...saved };
    let envMap = {};
    if (process.env.RAZORPAY_COUPONS_JSON) {
      try { envMap = JSON.parse(process.env.RAZORPAY_COUPONS_JSON) || {}; } catch {}
    }
    return { ...DEFAULT_COUPONS, ...envMap };
  }
  function getCouponDiscount(rawCode) {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) return { code: '', percent: 0 };
    const map = loadCouponMap();
    const pct = Number(map[code]) || 0;
    return pct > 0 && pct <= 90 ? { code, percent: pct } : { code: '', percent: 0 };
  }
  app.get('/api/admin/coupons', requireAuth, async (req, res) => {
    if (!(await isAdminUser(req))) return res.status(403).json({ success: false, error: 'Admin access required.' });
    const map = loadCouponMap();
    const coupons = Object.entries(map).map(([code, percent]) => ({ code, percent: Number(percent) || 0 })).sort((a, b) => a.code.localeCompare(b.code));
    res.json({ success: true, coupons });
  });
  app.post('/api/admin/coupons', requireAuth, async (req, res) => {
    if (!(await isAdminUser(req))) return res.status(403).json({ success: false, error: 'Admin access required.' });
    const code = String(req.body?.code || '').trim().toUpperCase();
    const percent = Math.round(Number(req.body?.percent));
    if (!/^[A-Z0-9_-]{3,24}$/.test(code)) return res.status(400).json({ success: false, error: 'Code must be 3–24 letters, numbers, - or _.' });
    if (!Number.isFinite(percent) || percent < 1 || percent > 90) return res.status(400).json({ success: false, error: 'Discount must be between 1% and 90%.' });
    const map = loadCouponMap();
    map[code] = percent;
    store.write('__system__', 'coupons', map, 'active');
    res.json({ success: true, code, percent, coupons: Object.entries(map).map(([c, p]) => ({ code: c, percent: Number(p) || 0 })).sort((a, b) => a.code.localeCompare(b.code)) });
  });
  app.delete('/api/admin/coupons/:code', requireAuth, async (req, res) => {
    if (!(await isAdminUser(req))) return res.status(403).json({ success: false, error: 'Admin access required.' });
    const code = String(req.params.code || '').trim().toUpperCase();
    const map = loadCouponMap();
    delete map[code];
    store.write('__system__', 'coupons', map, 'active');
    res.json({ success: true, deleted: code, coupons: Object.entries(map).map(([c, p]) => ({ code: c, percent: Number(p) || 0 })).sort((a, b) => a.code.localeCompare(b.code)) });
  });
  app.post('/api/subscription/coupon/validate', requireAuth, (req, res) => {
    const { code, percent } = getCouponDiscount(req.body?.code);
    if (!percent) return res.status(404).json({ success: false, error: 'Invalid or expired coupon code.' });
    res.json({ success: true, code, percent });
  });
  app.post('/api/subscription/razorpay/order',requireAuth,async(req,res)=>{
    const key=process.env.RAZORPAY_KEY_ID, secret=process.env.RAZORPAY_KEY_SECRET;
    if(!key||!secret)return res.status(503).json({success:false,error:'Online payments are not configured yet.'});
    try {
      const sub=store.subscription(req.user.id);
      const plan=sub.plans.find(item=>item.id===req.body?.plan);
      if(!plan||plan.id==='free'||!plan.active||!(plan.price>0))return res.status(400).json({success:false,error:'Choose an available paid plan.'});
      const coupon = getCouponDiscount(req.body?.coupon);
      const finalPrice = coupon.percent > 0 ? Math.max(1, Math.round(plan.price * (1 - coupon.percent / 100))) : plan.price;
      const response=await fetch('https://api.razorpay.com/v1/orders',{method:'POST',headers:{Authorization:'Basic '+Buffer.from(key+':'+secret).toString('base64'),'Content-Type':'application/json'},body:JSON.stringify({amount:finalPrice*100,currency:'INR',receipt:randomUUID(),notes:{userId:req.user.id,planId:plan.id,coupon:coupon.code||''}}),signal:AbortSignal.timeout(15000)});
      const order=await response.json();
      if(!response.ok||!order.id)throw new Error('Razorpay could not create the order.');
      store.setPendingOrder(req.user.id,order.id,plan.id);
      res.json({success:true,keyId:key,orderId:order.id,amount:order.amount,currency:order.currency,coupon:coupon.code,discountPercent:coupon.percent,plan:{id:plan.id,name:plan.name}});
    }catch(error){res.status(502).json({success:false,error:error.message||'Could not start checkout.'});}
  });
  app.post('/api/subscription/razorpay/verify',requireAuth,(req,res)=>{
    const secret=process.env.RAZORPAY_KEY_SECRET;
    const {plan,razorpay_order_id:order,razorpay_payment_id:payment,razorpay_signature:signature}=req.body||{};
    if(!secret)return res.status(503).json({success:false,error:'Online payments are not configured yet.'});
    const expected=createHmac('sha256',secret).update(String(order)+'|'+String(payment)).digest();
    let actual;try{actual=Buffer.from(String(signature),'hex')}catch{return res.status(400).json({success:false,error:'Invalid payment signature.'})}
    if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return res.status(400).json({success:false,error:'Payment verification failed.'});
    try {
      const activated = store.activatePaidPlan(req.user.id, plan, order, payment);
      const paidPlan = activated.plans.find(p => p.id === plan);
      const userName = String(req.user.user_metadata?.full_name || req.user.user_metadata?.name || req.user.email.split('@')[0] || 'there').trim();
      const { sendPaymentReceiptEmail, sendOwnerNotification } = require('./lib/welcomeEmail');
      void sendPaymentReceiptEmail(store, {
        to: req.user.email,
        userName,
        planName: paidPlan?.name || plan,
        amount: paidPlan?.price || 0,
        expiresAt: activated.current?.expires || null,
        paymentId: String(payment || '')
      });
      void sendOwnerNotification(store, {
        subject: `[MailPilot Payment] ${req.user.email} upgraded to ${paidPlan?.name || plan}`,
        html: `<h2>New Razorpay Payment Received</h2>
          <p><strong>User:</strong> ${String(req.user.email || '').replace(/</g, '&lt;')}</p>
          <p><strong>Plan:</strong> ${String(paidPlan?.name || plan).replace(/</g, '&lt;')}</p>
          <p><strong>Amount:</strong> ₹${Number(paidPlan?.price || 0).toLocaleString('en-IN')}</p>
          <p><strong>Payment ID:</strong> <code>${String(payment || '').replace(/</g, '&lt;')}</code></p>`
      });
      res.json({ success: true, ...activated });
    } catch (error) { res.status(error.status || 400).json({ success: false, error: error.message }); }
  });
  app.post('/api/support/coffee/order', requireAuth, async (req, res) => {
    const key = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
    if (!key || !secret) return res.status(503).json({ success: false, error: 'Online payments are not configured yet.' });
    const amountInr = Math.round(Number(req.body?.amount));
    if (!Number.isFinite(amountInr) || amountInr < 10 || amountInr > 10000) {
      return res.status(400).json({ success: false, error: 'Choose an amount between ₹10 and ₹10,000.' });
    }
    try {
      const response = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { Authorization: 'Basic ' + Buffer.from(key + ':' + secret).toString('base64'), 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: amountInr * 100, currency: 'INR', receipt: randomUUID(), notes: { kind: 'coffee', userId: req.user.id, amountInr } }),
        signal: AbortSignal.timeout(15000)
      });
      const order = await response.json();
      if (!response.ok || !order.id) throw new Error('Razorpay could not create the order.');
      res.json({ success: true, keyId: key, orderId: order.id, amount: order.amount, currency: order.currency, amountInr });
    } catch (error) {
      res.status(502).json({ success: false, error: error.message || 'Could not start checkout.' });
    }
  });
  app.post('/api/support/coffee/verify', requireAuth, (req, res) => {
    const secret = process.env.RAZORPAY_KEY_SECRET;
    const { amountInr, razorpay_order_id: order, razorpay_payment_id: payment, razorpay_signature: signature } = req.body || {};
    if (!secret) return res.status(503).json({ success: false, error: 'Online payments are not configured yet.' });
    const expected = createHmac('sha256', secret).update(String(order) + '|' + String(payment)).digest();
    let actual;
    try { actual = Buffer.from(String(signature), 'hex'); } catch { return res.status(400).json({ success: false, error: 'Invalid payment signature.' }); }
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      return res.status(400).json({ success: false, error: 'Payment verification failed.' });
    }
    const { sendOwnerNotification } = require('./lib/welcomeEmail');
    const safe = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
    void sendOwnerNotification(store, {
      subject: `[MailPilot Coffee] ${req.user.email} sent ₹${Number(amountInr) || 0}!`,
      html: `<h2>Thank you support received</h2><p><strong>From:</strong> ${safe(req.user.email)}</p><p><strong>Amount:</strong> ₹${Number(amountInr) || 0}</p><p><strong>Payment ID:</strong> <code>${safe(payment)}</code></p>`
    });
    res.json({ success: true, message: 'Thank you so much for supporting MailPilot Studio!' });
  });
  const route = (method,path,admin,operation) => {
    app[method](path,requireAuth,async (req,res) => {
      try {
        const adminAccess = await isAdminUser(req);
        if (admin && !adminAccess) return res.status(403).json({success:false,error:'Admin access required.'});
        const result = operation(req);
        res.json({success:true,admin:adminAccess,...result});
      } catch (error) {
        if (!error.status) logger.error('subscription_storage_failed', { error_name: error?.name || 'Error', error_code: error?.code });
        res.status(error.status || 500).json({success:false,error:error.status?error.message:'Unable to update subscriptions.'});
      }
    });
  };
  route('get','/api/subscription',false,req=>store.subscription(req.user.id));
  app.post('/api/referral/claim', requireAuth, (req, res) => {
    try {
      const ref = String(req.body?.referrerId || '').trim().slice(0, 120);
      const result = store.claimReferral(req.user.id, ref);
      res.json({ success: true, ...result });
    } catch {
      res.status(400).json({ success: false, error: 'Could not apply referral code.' });
    }
  });
  route('post','/api/subscription/request',false,req=>{
    store.request(req.user.id,req.body.plan);
    const sub = store.subscription(req.user.id);
    if (req.body.plan) {
      const plan = sub.plans.find(p => p.id === req.body.plan);
      const { sendOwnerNotification } = require('./lib/welcomeEmail');
      const safe = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
      void sendOwnerNotification(store, {
        subject: `[MailPilot Plan Request] ${req.user.email} requested ${plan?.name || req.body.plan}`,
        html: `<h2>New Plan Upgrade Request</h2>
          <p><strong>User:</strong> ${safe(req.user.email)}</p>
          <p><strong>Requested plan:</strong> ${safe(plan?.name || req.body.plan)} (${safe(plan ? '₹' + plan.price : '')})</p>
          <p><strong>Time:</strong> ${safe(new Date().toISOString())}</p>
          <p>Confirm payment via UPI (harshvats4140@oksbi) and approve the plan in your <a href="https://www.mailpilot.cv/admin.html">Admin Panel</a>.</p>`,
        replyTo: req.user.email
      });
    }
    return sub;
  });
  route('get','/api/admin/plans',true,req=>store.overview(getPage(req)));
  route('get','/api/admin/payments',true,()=>store.paymentsOverview());
  route('get','/api/admin/overview-stats',true,()=>store.allTimeMailStats());

  // ── Admin Security & Abuse overview (real-time from mail_events & accounts)
  route('get','/api/admin/security',true,()=>{
    const since = new Date(Date.now() - 30 * 86400000).toISOString();
    const accounts = store.overview({ limit: 500, offset: 0 }).accounts || [];
    const totalAccounts = accounts.length;
    const unverifiedOrgs = accounts.filter(a => a.organization && !a.organization_verified).length;
    const pendingRequests = accounts.filter(a => a.requested).length;
    const rawLogs = store.items ? store.items(null, 'log') : [];
    const recentFailures = (rawLogs || [])
      .filter(l => l && (l.type === 'error' || l.level === 'error' || l.kind === 'failed'))
      .slice(0, 30)
      .map(l => ({
        timestamp: l.timestamp || '',
        recipient: l.to || l.email || l.recipient || '—',
        subject: l.subject || l.message || 'Delivery error',
        reason: l.error || l.detail || l.status || 'Failed to deliver'
      }));
    const totalSent = (rawLogs || []).filter(l => l && (l.type === 'sent' || l.kind === 'sent')).length;
    const totalFailed = (rawLogs || []).filter(l => l && (l.type === 'error' || l.level === 'error' || l.kind === 'failed')).length;
    const errorRate = (totalSent + totalFailed) ? Math.round((totalFailed / (totalSent + totalFailed)) * 100) : 0;
    return {
      since,
      totalAccounts,
      unverifiedOrgs,
      pendingRequests,
      totalSent,
      totalFailed,
      errorRate,
      recentFailures
    };
  });

  // ── Admin Announcements (persisted in system store)
  const loadAnnouncements = () => {
    const saved = store.read('__system__', 'announcements', 'list');
    return Array.isArray(saved) ? saved : [];
  };
  route('get','/api/admin/announcements',true,()=>({ announcements: loadAnnouncements() }));
  app.post('/api/admin/announcements', requireAuth, async (req, res) => {
    if (!(await isAdminUser(req))) return res.status(403).json({ success: false, error: 'Admin access required.' });
    const title = String(req.body?.title || '').trim().slice(0, 120);
    const message = String(req.body?.message || '').trim().slice(0, 600);
    const level = ['info', 'success', 'warning'].includes(req.body?.level) ? req.body.level : 'info';
    if (!title || !message) return res.status(400).json({ success: false, error: 'Title and message are required.' });
    const list = loadAnnouncements();
    const item = {
      id: 'ann_' + randomUUID().slice(0, 8),
      title,
      message,
      level,
      active: true,
      createdAt: new Date().toISOString(),
      createdBy: req.user.email || 'Admin'
    };
    list.unshift(item);
    store.write('__system__', 'announcements', list.slice(0, 50), 'list');
    res.json({ success: true, item, announcements: list.slice(0, 50) });
  });
  app.patch('/api/admin/announcements/:id', requireAuth, async (req, res) => {
    if (!(await isAdminUser(req))) return res.status(403).json({ success: false, error: 'Admin access required.' });
    const id = String(req.params.id || '');
    const list = loadAnnouncements();
    const idx = list.findIndex(a => a.id === id);
    if (idx === -1) return res.status(404).json({ success: false, error: 'Announcement not found.' });
    if (typeof req.body?.active === 'boolean') list[idx].active = req.body.active;
    store.write('__system__', 'announcements', list, 'list');
    res.json({ success: true, announcements: list });
  });
  app.delete('/api/admin/announcements/:id', requireAuth, async (req, res) => {
    if (!(await isAdminUser(req))) return res.status(403).json({ success: false, error: 'Admin access required.' });
    const id = String(req.params.id || '');
    const list = loadAnnouncements().filter(a => a.id !== id);
    store.write('__system__', 'announcements', list, 'list');
    res.json({ success: true, announcements: list });
  });

  // ── Admin Platform Settings (persisted in system store)
  const DEFAULT_PLATFORM_SETTINGS = {
    allowSignups: true,
    maintenanceMode: false,
    maintenanceBanner: '',
    supportEmail: 'ascentcircle.official@gmail.com',
    defaultFreeQuota: 100,
    notifyAdminOnSignup: true
  };
  const loadPlatformSettings = () => {
    const saved = store.read('__system__', 'platform_settings', 'config');
    return { ...DEFAULT_PLATFORM_SETTINGS, ...(saved && typeof saved === 'object' ? saved : {}) };
  };
  route('get','/api/admin/platform-settings',true,()=>({ settings: loadPlatformSettings() }));
  app.post('/api/admin/platform-settings', requireAuth, async (req, res) => {
    if (!(await isAdminUser(req))) return res.status(403).json({ success: false, error: 'Admin access required.' });
    const current = loadPlatformSettings();
    const next = {
      allowSignups: typeof req.body?.allowSignups === 'boolean' ? req.body.allowSignups : current.allowSignups,
      maintenanceMode: typeof req.body?.maintenanceMode === 'boolean' ? req.body.maintenanceMode : current.maintenanceMode,
      maintenanceBanner: String(req.body?.maintenanceBanner ?? current.maintenanceBanner).trim().slice(0, 240),
      supportEmail: String(req.body?.supportEmail ?? current.supportEmail).trim().slice(0, 140),
      defaultFreeQuota: Math.max(10, Math.min(100000, Math.round(Number(req.body?.defaultFreeQuota ?? current.defaultFreeQuota)) || 100)),
      notifyAdminOnSignup: typeof req.body?.notifyAdminOnSignup === 'boolean' ? req.body.notifyAdminOnSignup : current.notifyAdminOnSignup,
      updatedAt: new Date().toISOString()
    };
    store.write('__system__', 'platform_settings', next, 'config');
    res.json({ success: true, settings: next });
  });
  route('post','/api/admin/plans',true,req=>({id:store.updatePlan(req.user.id,req.body)}));
  route('delete','/api/admin/plans/:id',true,req=>store.deletePlan(req.user.id,req.params.id));
  route('post','/api/admin/subscriptions',true,req=>store.assign(req.user.id,req.body.userId,req.body));
  route('post','/api/admin/accounts/verify-organization',true,req=>{
    const userId = String(req.body?.userId || '').trim();
    const verified = Boolean(req.body?.verified);
    if (!userId) { const err = new Error('Missing userId.'); err.status = 400; throw err; }
    store.setOrganizationVerified(userId, verified);
    return { userId, organization_verified: verified };
  });
}

module.exports = {openStore,registerSubscriptions};
