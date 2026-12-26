const { DatabaseSync } = require('node:sqlite');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');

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
      ('free','Free',0,500,'For your first mailing list.'),
      ('premium','Premium',499,10000,'For regular newsletters and growing audiences.'),
      ('business','Business',1499,50000,'For high-volume campaigns.');
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY, email TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'free' REFERENCES plans(id),
      expires INTEGER, requested TEXT REFERENCES plans(id), requestedAt INTEGER, decision TEXT
    );
    CREATE TABLE IF NOT EXISTS plan_changes (
      id INTEGER PRIMARY KEY, actor TEXT NOT NULL, account TEXT, action TEXT, changed INTEGER
    );
    CREATE TABLE IF NOT EXISTS directory (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, creator TEXT NOT NULL,
      email TEXT COLLATE NOCASE NOT NULL, data TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0,
      added TEXT NOT NULL, UNIQUE(owner,email)
    );
    CREATE INDEX IF NOT EXISTS directory_email ON directory(email);
    CREATE TABLE IF NOT EXISTS workspace (
      owner TEXT NOT NULL, kind TEXT NOT NULL, id TEXT NOT NULL, payload TEXT NOT NULL,
      PRIMARY KEY(owner,kind,id)
    );
    CREATE TABLE IF NOT EXISTS mail_events (
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, email TEXT NOT NULL,
      subject TEXT, timestamp TEXT NOT NULL, hidden INTEGER DEFAULT 0, url TEXT
    );
    CREATE INDEX IF NOT EXISTS mail_period ON mail_events(owner,timestamp);
  `);
  // Migration for existing SQLite files missing the click URL column
  try { db.exec('ALTER TABLE mail_events ADD COLUMN url TEXT'); } catch { /* already exists */ }
  for (const column of ['campaign', 'variant']) {
    if (!db.prepare('PRAGMA table_info(mail_events)').all().some(c => c.name === column)) {
      db.exec('ALTER TABLE mail_events ADD COLUMN ' + column + ' TEXT');
    }
  }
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
  const kvHeaders = (extra = {}) => ({
    apikey: kvKey,
    Authorization: `Bearer ${kvKey}`,
    'Content-Type': 'application/json',
    ...extra
  });
  function syncKvUpsert(owner, kind, id, payload) {
    if (!kvEnabled || !kvSyncedKinds.has(kind)) return;
    fetch(`${kvUrl}/rest/v1/app_kv?on_conflict=owner,kind,id`, {
      method: 'POST',
      headers: kvHeaders({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify([{ owner, kind, id: id || '', payload, updated_at: new Date().toISOString() }])
    }).then(r => {
      if (r.status === 404) kvEnabled = false;
    }).catch(() => { /* best-effort background sync */ });
  }
  function syncKvDelete(owner, kind, id) {
    if (!kvEnabled || !kvSyncedKinds.has(kind)) return;
    fetch(`${kvUrl}/rest/v1/app_kv?owner=eq.${encodeURIComponent(owner)}&kind=eq.${encodeURIComponent(kind)}&id=eq.${encodeURIComponent(id || '')}`, {
      method: 'DELETE',
      headers: kvHeaders()
    }).then(r => {
      if (r.status === 404) kvEnabled = false;
    }).catch(() => { /* best-effort */ });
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
    return { current, plans, used: usage(id) };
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
      return atomic(()=>members.map(m=>{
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
        syncContact(id);
        return contact(get('SELECT * FROM directory WHERE id=?',id));
      }));
    },
    removeContact(user,admin,id,hard) {
      if (hard && !admin) problem('Admin access required.',403);
      const row = editable(user,admin,id);
      if (!row) problem('Member not found.',404);
      run(hard?'DELETE FROM directory WHERE id=?':'UPDATE directory SET hidden=1 WHERE id=?',id);
      if (hard) syncKvDelete(row.owner, 'contact', id);
      else syncContact(id);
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
      return atomic(()=>{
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
          syncContact(row.id);
        }
        return rows.length;
      });
    },
    kvStatus: () => (kvEnabled ? 'ok' : 'disabled'),
    close: () => db.close(),
    identify({id,email}) {
      const res = run(`INSERT INTO accounts(id,email) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET email=excluded.email
           WHERE email<>excluded.email`,id,email);
      if (res.changes) syncAccount(id);
    },
    subscription,
    overview() {
      return {
        plans: all('SELECT * FROM plans ORDER BY price,quota'),
        accounts: all('SELECT id FROM accounts ORDER BY requestedAt DESC,email').map(({id})=>({...account(id),used:usage(id)}))
      };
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
        const {current,plans,used} = subscription(id);
        if (used >= plans.find(p=>p.id===current.plan).quota) return null;
        const key = randomUUID();
        run("INSERT INTO mail_events(id,owner,kind,email,subject,timestamp,campaign,variant) VALUES(?,?,'pending',?,?,?,?,?)",
          key,id,email,subject,new Date().toISOString(),campaign,variant);
        return key;
      });
    },
    finish(key,success) {
      run("UPDATE mail_events SET kind=? WHERE id=? AND kind='pending'",success?'sent':'failed',key);
      if (success) syncEvent(key);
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
    clear(owner) {
      const rows = all("SELECT id FROM mail_events WHERE owner=? AND hidden=0 AND kind<>'pending'", owner);
      run("UPDATE mail_events SET hidden=1,email='',subject='',url='' WHERE owner=? AND kind<>'pending'",owner);
      for (const r of rows) syncEvent(r.id);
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
    async hydrateFromSupabase() {
      if (!kvEnabled) return 0;
      try {
        let total = 0;
        let offset = 0;
        const pageSize = 1000;
        while (offset < 50000) {
          const res = await fetch(`${kvUrl}/rest/v1/app_kv?select=owner,kind,id,payload&order=owner,kind,id&limit=${pageSize}&offset=${offset}`, {
            headers: kvHeaders()
          });
          if (!res.ok) {
            if (res.status === 404) kvEnabled = false;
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
        return total;
      } catch {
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
  const route = (method,path,admin,operation) => {
    app[method](path,requireAuth,async (req,res) => {
      try {
        const adminAccess = await isAdminUser(req);
        if (admin && !adminAccess) return res.status(403).json({success:false,error:'Admin access required.'});
        const result = operation(req);
        res.json({success:true,admin:adminAccess,...result});
      } catch (error) {
        if (!error.status) console.error('Subscription storage failed:',error.message);
        res.status(error.status || 500).json({success:false,error:error.status?error.message:'Unable to update subscriptions.'});
      }
    });
  };
  route('get','/api/subscription',false,req=>store.subscription(req.user.id));
  route('post','/api/subscription/request',false,req=>{
    store.request(req.user.id,req.body.plan);
    return store.subscription(req.user.id);
  });
  route('get','/api/admin/plans',true,()=>store.overview());
  route('post','/api/admin/plans',true,req=>({id:store.updatePlan(req.user.id,req.body)}));
  route('post','/api/admin/subscriptions',true,req=>store.assign(req.user.id,req.body.userId,req.body));
}

module.exports = {openStore,registerSubscriptions};
