(() => {
  const {safe:h,byId:$,date,localTime,empty,modal,form} = Pilot;
  const tabs = {calendar:'Calendar',flows:'Automations',forms:'Signup forms',segments:'Segments',reports:'Reports',team:'Team designs'};
  const host = $('studio-content');
  const nav = document.querySelector('.studio-tabs');
  nav.innerHTML = Object.entries(tabs).map(([key,name])=>`<a href="#${key}">${name}</a>`).join('');
  let db, jobs, logs, contacts, reportRows;
  let month = new Date();
  month.setDate(1);
  let selectedDay = '';
  const button = (label,action,id='',primary=false)=>`<button class="btn ${primary?'btn-primary':'btn-outline'}" data-do="${action}" data-id="${h(id)}">${h(label)}</button>`;
  const remove = (kind,id)=>button('Remove','remove-'+kind,id);
  const panel = (title,actions,body)=>`<article class="studio-card"><header><h2>${h(title)}</h2><div class="pilot-row">${actions}</div></header>${body}</article>`;
  const row = (title,sub,actions)=>`<div class="studio-row"><div><strong>${h(title)}</strong><p>${h(sub)}</p></div><div class="pilot-row">${actions}</div></div>`;
  const input = (name,label,attrs='required')=>`<label>${label}<input name="${name}" maxlength="100" ${attrs}></label>`;
  const select = (name,label,options)=>`<label>${label}<select name="${name}">${Object.entries(options).map(([value,text])=>`<option value="${h(value)}">${h(text)}</option>`).join('')}</select></label>`;
  const group = ()=>input('group','Group (leave empty for all)','list="studio-groups"')+
    `<datalist id="studio-groups">${[...new Set(contacts.map(c=>c.group))].map(g=>`<option value="${h(g)}"></option>`).join('')}</datalist>`;
  const dayKey = d=>localTime(d).slice(0,10);
  function calendar() {
    const year = month.getFullYear(), m = month.getMonth();
    const title = month.toLocaleDateString(undefined,{month:'long',year:'numeric'});
    const upcoming = jobs.filter(j=>j.status==='scheduled').sort((a,b)=>a.sendAt.localeCompare(b.sendAt));
    const days = Array.from({length:new Date(year,m+1,0).getDate()},(_,i)=>{
      const d = new Date(year,m,i+1);
      const key = dayKey(d);
      const list = jobs.filter(j=>dayKey(new Date(j.sendAt))===key);
      return `<button data-do="day" data-id="${key}" aria-label="${key}, ${list.length} broadcasts" aria-pressed="${selectedDay===key}" class="${key===dayKey(new Date())?'today':''}" style="grid-column:${d.getDay()+1}">
        ${i+1}${list.length?`<span>${list.length}<em> · ${h(list[0].subject)}</em></span>`:''}</button>`;
    }).join('');
    const jobRow = j=>row(j.subject+(j.variantB?' · A/B':''),`${date(j.sendAt)} · ${j.recipientCount} recipients · ${j.status} ${j.error || ''}`,
      j.status==='scheduled'?button('Reschedule','move',j.id)+button('Cancel','cancel',j.id):button('Reports','view-report'));
    const visible = selectedDay ? jobs.filter(j=>dayKey(new Date(j.sendAt))===selectedDay) : upcoming;
    return panel(title,button('←','prev')+button('Today','today')+button('→','next'),
      `<div class="studio-calendar">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=>`<b>${d}</b>`).join('')}${days}</div>`)+
      panel(selectedDay || 'Upcoming broadcasts',selectedDay?button('Show upcoming','reset'):'<a href="broadcast.html" class="btn btn-outline">Schedule an email</a>',
        visible.map(jobRow).join('') || empty('No sends scheduled here. Schedule a message from Broadcast.'))+
      (!selectedDay ? panel('Recent activity','',jobs.filter(j=>j.status!=='scheduled').slice(0,15).map(jobRow).join('') || '<p>No previous sends.</p>') : '');
  }
  function segmentMembers(rule) {
    const cutoff = Date.now()-rule.days*86400000;
    const active = new Set(), found = new Set();
    for(const log of logs) {
      if(Date.parse(log.timestamp)<cutoff) continue;
      if(log.type===rule.activity) found.add(log.email.toLowerCase());
      if(['open','click'].includes(log.type)) active.add(log.email.toLowerCase());
    }
    return contacts.filter(c=>!c.is_deleted && !c.custom?.unsubscribed && (!rule.group || rule.group===c.group)
      && (!rule.organization || c.college?.toLowerCase().includes(rule.organization.toLowerCase()))
      && (rule.activity==='all' || (rule.activity==='inactive' ? !active.has(c.email.toLowerCase()) : found.has(c.email.toLowerCase()))));
  }
  function reports() {
    const grouped = new Map(),links = new Map();
    for (const log of logs) {
      const name = log.campaign || log.subject || 'Unassigned';
      const key = name + ':' + (log.variant || '');
      if(!grouped.has(key)) grouped.set(key,{name,subject:log.subject,variant:log.variant || '',sent:0,failed:0,sentEmails:new Set(),open:new Set(),click:new Set()});
      const record = grouped.get(key);
      const em = String(log.email || '').toLowerCase();
      if (['sent','failed'].includes(log.type)) record[log.type]++;
      if (log.type === 'sent' && em) record.sentEmails.add(em);
      if (['open','click'].includes(log.type) && em) record[log.type].add(em);
      if(log.type==='click' && log.url) links.set(log.url,(links.get(log.url)||0)+1);
    }
    const pct = (n,total)=>total ? Math.min(100,Math.round(n*100/total))+'%' : '—';
    reportRows = [['Campaign','Subject','Variant','Sent','Failed','Unique readers','Unique clickers','Open rate','Click rate']];
    const cards = [...grouped.values()].map(r=>{
      const denom = r.sentEmails.size || r.sent;
      const reads = pct(r.open.size,denom), clicks=pct(r.click.size,denom);
      reportRows.push([r.name,r.subject,r.variant,r.sent,r.failed,r.open.size,r.click.size,reads,clicks]);
      const label = STATE.campaigns.find(c=>c.id===r.name)?.name || db.flow.find(f=>f.id===r.name)?.name || r.name;
      return `<section class="studio-metric"><small>${h(label)} ${r.variant?`· Variant ${r.variant}`:''}</small><h3>${h(r.subject)}</h3>
        <p>${r.sent} sent · ${r.failed} failed</p>${[['Opened',reads],['Clicked',clicks]].map(([name,p])=>`<div>${name} <b>${p}</b><meter min="0" max="100" value="${parseInt(p)||0}"></meter></div>`).join('')}</section>`;
    });
    const sorted = [...links].sort((a,b)=>b[1]-a[1]);
    reportRows.push([],['Destination','Clicks'],...sorted);
    const heat = sorted.map(([url,n])=>`<div class="studio-heat" style="--heat:${n/sorted[0][1]*85}%"><span>${h(url)}</span><b>${n}</b></div>`).join('');
    return panel('Compare campaigns',button('Download CSV','export')+button('Refresh','refresh'),
      `<p>Unique readers and clickers divided by unique recipients. Privacy settings and automated scans can affect counts.</p>
      <div class="studio-metrics">${cards.join('') || empty('Send a campaign to start comparing engagement.')}</div>`)+
      panel('Link heatmap','',heat || '<p>Tracked links will appear here, ranked by clicks across campaigns.</p>');
  }
  function view() {
    if (!db) return;
    const key = Object.hasOwn(tabs,location.hash.slice(1))?location.hash.slice(1):'calendar';
    for (const a of nav.children) a.setAttribute('aria-current',a.hash==='#'+key?'page':'false');
    const views = {
      calendar,reports,
      forms:()=>panel('Signup forms',button('Create form','signup','',true),db.signup.map(f=>row(f.name,`${f.group}${f.askBirthday?' · asks birth date':''}`,button('Link & embed','embed',f.id)+remove('signup',f.id))).join('') || empty('Publish a branded subscription page or embed a form on your site.'))+
        panel('Review requests',button('Refresh','refresh'),db.requests.map(r=>row(r.email,`${r.name} · ${r.title}${r.birthday?' · Born '+r.birthday:''} · ${date(r.at)}`,button('Approve','approve',r.id,true)+button('Dismiss','remove-request',r.id))).join('') || '<p>Submitted addresses need your approval before they join a list.</p>'),
      flows:()=>panel('Email sequences',button('New automation','flow','',true),db.flow.map(f=>row(f.name,
        `${f.active?'Active':'Paused'} · ${f.trigger} · ${f.group||'All groups'} · `+f.steps.map(s=>`Day ${s.day} — ${s.subject}`).join(' → '),
        button(f.active?'Pause':'Resume','toggle',f.id)+remove('flow',f.id))).join('') || empty('Welcome new members, send birthday wishes or follow up with a drip sequence.'))+
        panel('How it works','',`<p>Publish a design from Composer, then choose one or more steps. Welcome sequences start for new server contacts. <strong>Birthday sequences</strong> read each member’s birth date (<code>YYYY-MM-DD</code> in UTC) — collect it via <strong>Members → Edit</strong>, CSV/Excel import (<code>birthday</code> column), or a <strong>Signup form</strong> with <em>Ask for birth date</em> checked. Paused welcome steps catch up on resume. Changes to a design do not alter an active sequence.</p>`),
      segments:()=>panel('Saved segments',button('New segment','segment','',true),db.segment.map(s=>row(s.name,
        `${segmentMembers(s).length} eligible · ${s.group || 'All groups'} · ${s.activity} · ${s.days} days`,
        button('Use audience','use',s.id)+remove('segment',s.id))).join('')||empty('Build a list from group, organization and recent engagement.')),
      team:()=>panel(`Shared designs${typeof db.designLimit==='number'?` (${db.designCount ?? db.design.length}/${db.designLimit})`:''}`,'<a class="btn btn-primary" href="composer.html">Open composer</a>',`<p>Use <strong>Publish design</strong> in Composer to save a design here (Free: 5 · Campaign tools: 10 · Unlimited: 20). Accepted teammates can view or edit published designs. Your contacts and sending account stay private.</p>`+
        (db.design.map(d=>row(d.name,d.subject,button('Preview','preview',d.id)+button('Edit','edit',d.id)+remove('design',d.id))).join('')||empty('Your published designs will appear here.')))+
        panel('Teammates',button('Invite','invite'),db.collaborator.map(c=>row(c.email,`${c.role} · ${c.accepted?'Joined':'Invited'}`,remove('collaborator',c.id))).join('') || '<p>Invitations appear here when the invited person signs in with their verified address.</p>')+
        db.shared.map(i=>panel('Designs from '+i.by,i.accepted?button('Leave','leave',i.id):button('Accept','accept',i.id,true)+button('Decline','leave',i.id),
          i.designs.map(d=>row(d.name,d.subject,button('Preview','preview',d.id)+(i.role==='editor'?button('Edit','edit',d.id):''))).join('') || `<p>${h(i.role)} access</p>`)).join('')
    };
    const locked = db && db.campaignToolsUnlocked === false;
    const lockBanner = locked
      ? `<div class="request-note" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;margin:0 0 16px;border-radius:12px;border:1px solid var(--accent);background:var(--tint);"><span><strong>🔒 Campaign tools are locked on the ${h(db.planName || 'Free')} plan.</strong> Upgrade to <strong>Campaign tools (₹449/30 days)</strong> or <strong>Unlimited</strong> to create automations, signup forms, segments, and invite teammates.</span><a class="btn btn-primary btn-sm" href="plans.html">Upgrade plan →</a></div>`
      : '';
    host.innerHTML = lockBanner + views[key]();
    if (locked) {
      for (const action of ['flow','signup','segment','invite','move','cancel']) {
        host.querySelectorAll(`[data-do="${action}"]`).forEach(btn => {
          btn.disabled = true;
          btn.title = 'Upgrade to Campaign tools (₹449/30 days) or Unlimited to unlock';
          btn.style.opacity = '0.5';
          btn.style.cursor = 'not-allowed';
        });
      }
    }
  }
  async function refresh() {
    const results = await Promise.all(['/api/studio','/api/schedules','/stats','/api/members'].map(path=>workspaceRequest(path)));
    [db] = results;
    jobs = results[1].data;
    logs = results[2].logs;
    contacts = results[3].data;
    view();
  }
  async function change(data) {
    await workspaceRequest('/api/studio',data);
    await refresh();
  }
  function popup(title,body,submit,callback,wide) {
    const el = modal(title,`<form class="pilot-stack">${body}<button class="btn btn-primary">${submit}</button></form>`,wide);
    form(el,callback);
    return el;
  }
  function openSignupModal(defaultAskBirthday = false) {
    popup('New signup form',
      input('name','Form title', defaultAskBirthday ? 'required value="Birthday Club"' : 'required')+
      input('description','Description', defaultAskBirthday ? 'value="Share your birth date to receive birthday wishes!"' : '')+
      input('group','Destination group','value="General" required')+
      input('logo','Logo URL (optional)','type="url" placeholder="https://"')+
      input('color','Brand color','type="color" value="#2959ed"')+
      `<label style="display:flex;align-items:center;gap:8px;cursor:pointer"><input type="checkbox" name="askBirthday" value="1"${defaultAskBirthday?' checked':''}> Ask for birth date (required for Birthday emails)</label>`,
      'Publish form',
      v=>change({kind:'signup',...v,askBirthday:Boolean(v.askBirthday)}));
  }
  function workflow() {
    if(!db.design.length) return modal('Publish a design first','<p>Click <strong>Publish design</strong> in the Composer toolbar, then return here to create your first sequence.</p><a class="btn btn-primary" href="composer.html">Open composer</a>');
    const el = popup('New automation',
      input('name','Sequence name')+
      select('trigger','Start when',{welcome:'A member joins',birthday:'A member has a birthday'})+
      group()+
      `<div id="flow-bday-guide" hidden style="padding:12px 14px;border-radius:10px;border:1px solid var(--border2);background:var(--bg3);font-size:13px;line-height:1.5">
        <strong style="display:block;margin-bottom:4px">How will we know each member’s birth date?</strong>
        <p id="flow-bday-stats" style="margin:0 0 8px;color:var(--text2)"></p>
        <div class="pilot-row" style="gap:8px;flex-wrap:wrap">
          <a href="members.html" class="btn btn-outline btn-sm">Add birth dates in Members</a>
          <button type="button" class="btn btn-outline btn-sm" id="flow-bday-signup">Create signup form with birth date</button>
        </div>
      </div>`+
      '<p>Each delay is measured from the trigger. Day 0 sends on the same day.</p><div class="pilot-stack" id="flow-steps"></div><button type="button" class="btn btn-outline">+ Add follow-up</button>',
      'Activate sequence',(values,f)=>change({kind:'flow',name:values.name,trigger:values.trigger,group:values.group,
        steps:[...f.querySelectorAll('.flow-step')].map(step=>({design:step.querySelector('select').value,day:+step.querySelector('input').value}))}));
    const triggerSel = el.querySelector('[name=trigger]');
    const groupInput = el.querySelector('[name=group]');
    const bdayGuide = el.querySelector('#flow-bday-guide');
    const bdayStats = el.querySelector('#flow-bday-stats');
    const updateBdayGuide = () => {
      const isBday = triggerSel.value === 'birthday';
      bdayGuide.hidden = !isBday;
      if (!isBday) return;
      const targetGroup = groupInput.value.trim();
      const pool = contacts.filter(c => !c.is_deleted && !c.custom?.user_hidden && (!targetGroup || c.group === targetGroup));
      const withBday = pool.filter(c => /^\d{4}-\d{2}-\d{2}$|^\d{2}-\d{2}$/.test(String(c.custom?.birthday || '').trim())).length;
      const missing = pool.length - withBday;
      bdayStats.innerHTML = pool.length
        ? `<strong>${withBday} of ${pool.length}</strong> members${targetGroup?` in “${h(targetGroup)}”`:''} have a birth date saved.${missing?` <strong>${missing} missing</strong> — add them in Members (or CSV <code>birthday</code> column), or share a Signup form that asks for birth date.`:' Everyone is ready!'}`
        : `No contacts yet. Create a <strong>Signup form</strong> asking for birth date, or add members with a birth date in <strong>Members</strong>.`;
    };
    triggerSel.addEventListener('change', updateBdayGuide);
    groupInput.addEventListener('input', updateBdayGuide);
    el.querySelector('#flow-bday-signup').onclick = () => { el.close(); openSignupModal(true); };
    const add = el.querySelector('#flow-steps + button');
    const box = el.querySelector('#flow-steps');
    add.onclick = ()=>{
      if(box.children.length>=10)return;
      const step = document.createElement('div');
      step.className = 'flow-step';
      step.innerHTML = select('design','Design',Object.fromEntries(db.design.map(d=>[d.id,d.name])))+
        input('day','Day',`type="number" min="0" max="365" required value="${box.children.length*3}"`)+
        '<button type="button" class="icon-btn" aria-label="Remove step">×</button>';
      step.querySelector('button').onclick=()=>{if(box.children.length>1)step.remove();};
      box.append(step);
    };
    add.click();
  }
  async function act(action,id) {
    if(action.startsWith('remove-')) {
      if (await window.mpConfirm({ title: 'Remove this item?', message: 'This item will be permanently removed.', confirmText: 'Remove', danger: true })) await change({kind:action.slice(7),action:'remove',id});
      return;
    }
    switch(action) {
      case 'prev':case 'next':month.setMonth(month.getMonth()+(action==='next'?1:-1));selectedDay='';view();break;
      case 'today':month=new Date();selectedDay=dayKey(month);month.setDate(1);view();break;
      case 'day':case 'reset':selectedDay=id;view();break;
      case 'view-report':location.hash='reports';break;
      case 'refresh':await refresh();break;
      case 'move': {
        const job = jobs.find(j=>j.id===id);
        popup('Reschedule broadcast',input('when','Local date and time',`type="datetime-local" required value="${localTime(new Date(job.sendAt))}"`),'Reschedule',async v=>{
          await workspaceRequest('/api/schedules/'+id,{sendAt:new Date(v.when).toISOString()});
          selectedDay='';month=new Date(v.when);month.setDate(1);await refresh();
        });
        break;
      }
      case 'cancel': {
        if (!(await window.mpConfirm({ title: 'Cancel scheduled send?', message: 'This scheduled email campaign will not be sent.', confirmText: 'Cancel send', danger: true }))) return;
        const res = await fetch(API_BASE_URL+'/api/schedules/'+id,{method:'DELETE',headers:await getAuthHeaders()});
        if(!res.ok) throw new Error('Could not cancel this send. Refresh the calendar.');
        await refresh();break;
      }
      case 'toggle':await change({kind:'flow',name:'toggle',action,id});break;
      case 'approve':await change({kind:'request',action,id});break;
      case 'leave':case 'accept':await change({action,id});break;
      case 'invite':popup('Invite a teammate',input('email','Verified email','type="email" required')+select('role','Design access',{viewer:'Viewer',editor:'Editor'})+'<p>This creates an in-app invitation. No email will be sent.</p>','Invite',v=>change({kind:'collaborator',...v}));break;
      case 'signup':openSignupModal(false);break;
      case 'embed': {
        const url = API_BASE_URL+'/api/join/'+encodeURIComponent(id);
        const el = modal('Share form',`<a href="${h(url)}" target="_blank" rel="noopener">View hosted form ↗</a>
          <label>Page link<input readonly value="${h(url)}"></label><label>Embed code<textarea readonly rows="4"></textarea></label><button class="btn btn-primary">Copy embed code</button>`);
        const area = el.querySelector('textarea');
        area.value = `<iframe src="${url}" title="Newsletter signup" width="100%" height="560" style="border:0"></iframe>`;
        el.querySelector('.btn').onclick=async event=>{area.select();try{await navigator.clipboard.writeText(area.value);event.target.textContent='Copied';}catch{event.target.textContent='Copy selected text';}};
        break;
      }
      case 'flow':workflow();break;
      case 'segment':popup('Create a segment',input('name','Segment name')+group()+input('organization','Organization contains','')+select('activity','Engagement',{all:'Any',open:'Opened',click:'Clicked',inactive:'No opens or clicks',failed:'Delivery failed'})+select('days','Look back',{7:'7 days',30:'30 days',90:'90 days',365:'365 days'}),'Save segment',v=>change({kind:'segment',...v,days:+v.days}));break;
      case 'use': {
        const list=segmentMembers(db.segment.find(s=>s.id===id));
        if(!list.length) throw new Error('No eligible members in this segment.');
        localStorage.setItem('mf_selected_ids',JSON.stringify(list.map(c=>c.id)));
        location.href='broadcast.html?segment='+encodeURIComponent(id);break;
      }
      case 'edit': case 'preview': {
        const invite=db.shared.find(i=>i.designs.some(d=>d.id===id));
        const design=(invite?.designs||db.design).find(d=>d.id===id);
        if(action==='preview'){
          const el=modal(design.name,`<strong>${h(design.subject)}</strong><iframe sandbox title="Shared email" referrerpolicy="no-referrer"></iframe>`,true);
          el.querySelector('iframe').srcdoc=design.html;
        }else{
          const el=popup('Edit published design',input('name','Design name')+input('subject','Subject')+'<label>HTML<textarea name="html" rows="12" required></textarea></label>','Save changes',v=>change({kind:'design',id,inviteId:invite?.id,...v}),true);
          for(const key of ['name','subject','html'])el.querySelector(`[name=${key}]`).value=design[key];
        }
        break;
      }
      case 'export': {
        const csv = encodeCsv(reportRows);
        const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download='mailpilot-report.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);break;
      }
    }
  }
  host.addEventListener('click',event=>{
    const target=event.target.closest('[data-do]');
    if(target)act(target.dataset.do,target.dataset.id).catch(error=>showToast(error.message,'err'));
  });
  window.addEventListener('hashchange',()=>{view();host.closest('main').scrollTop=0;});
  window.addEventListener('pilot:ready',()=>refresh().catch(error=>{
    renderRetryState(host, { title: 'Workspace unavailable', message: error.message, onRetry: refresh });
  }));
})();
