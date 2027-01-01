const Pilot = (() => {
  const safe = esc;
  const byId = id => document.getElementById(id);
  const date = d => new Date(d).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
  const localTime = d => new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  const empty = text => `<div class="pilot-empty"><img src="assets/pilot-flight.webp" alt="" loading="lazy" decoding="async"><p>${safe(text)}</p></div>`;
  function modal(title, content, wide=false) {
    const el = document.createElement('dialog');
    el.className = 'pilot-dialog' + (wide?' pilot-wide':'');
    el.setAttribute('aria-label',title);
    el.innerHTML = `<header><h2>${safe(title)}</h2><button class="icon-btn" aria-label="Close" type="button">${uiIcon('x')}</button></header>
      <div class="pilot-content">${content}</div><p class="pilot-error" role="alert"></p>`;
    document.body.append(el);
    el.querySelector('header button').onclick = ()=>el.close();
    el.addEventListener('close',()=>el.remove(),{once:true});
    el.showModal();
    return el;
  }
  function form(el,submit) {
    const form = el.querySelector('form');
    form.onsubmit = async event=>{
      event.preventDefault();
      const btn = event.submitter;
      if (btn) btn.disabled = true;
      try {
        const result = await submit(Object.fromEntries(new FormData(form)),form);
        if (result !== false) el.close();
      } catch (e) { el.querySelector('.pilot-error').textContent = e.message; }
      finally { if(btn) btn.disabled = false; }
    };
  }
  const pages = {
    Dashboard:'dashboard',Members:'members',Composer:'composer',Templates:'template',Broadcast:'broadcast',
    Analytics:'stats',Calendar:'studio.html#calendar',Automations:'studio.html#flows','Signup forms':'studio.html#forms',
    Segments:'studio.html#segments',Reports:'studio.html#reports',Team:'studio.html#team',Settings:'setting',Guide:'guide',Support:'support',Profile:'profile'
  };
  function palette() {
    const el = modal('Jump to a page',`<input type="search" aria-label="Search pages" placeholder="Search pages and tools…" autofocus><div class="pilot-list"></div>`);
    const search = el.querySelector('input');
    const list = el.querySelector('.pilot-list');
    const renderSearchResults = debounce(()=>{
      list.innerHTML = Object.entries(pages).filter(([name])=>name.toLowerCase().includes(search.value.trim().toLowerCase()))
        .map(([name,page])=>`<a href="${page.includes('#')?page:page+'.html'}">${name} ${uiIcon('arrow-right')}</a>`).join('') || '<p>No pages found.</p>';
    }, 120);
    search.addEventListener('input', renderSearchResults);
    list.onclick = ()=>el.close();
    search.onkeydown = event=>{
      if(event.key === 'Enter') list.querySelector('a')?.click();
      if(event.key === 'ArrowDown'){event.preventDefault();list.querySelector('a')?.focus();}
    };
    renderSearchResults();
  }
  function tour() {
    const steps=[
      ['Connect a sender','Use Email Connection in Settings to choose Gmail, Outlook, Zoho or a manual connection.','setting.html#smtp','Open settings'],
      ['Build an audience','Add your own email for a test, import a list or create a signup form in Campaign tools.','members.html','Open members'],
      ['Design an email','Write your message, customize the look, and preview it for a contact. Click Publish design in the toolbar when ready.','composer.html','Open composer'],
      ['Review and send','Review your audience and merge fields. Send yourself a test before scheduling a broadcast.','broadcast.html','Open broadcast'],
      ['Compare results','Explore your calendar, automation rules and campaign reports from one place.','studio.html#reports','View reports']
    ];
    const el=modal('Workspace tour','');
    const content=el.querySelector('.pilot-content');
    function show(index) {
      const [title,copy,href,link]=steps[index];
      content.innerHTML='<small>Step '+(index+1)+' of '+steps.length+'</small><h2>'+title+'</h2>'+empty(copy)+
        '<a class="btn btn-outline" href="'+href+'">'+link+'</a><div class="pilot-row"><button class="btn btn-outline" '+(index?'':'disabled')+'>Back</button><button class="btn btn-primary">'+(index+1===steps.length?'Finish':'Next →')+'</button></div>';
      const [back,next]=content.querySelectorAll('button');
      back.onclick=()=>show(index-1);
      next.onclick=()=>index+1===steps.length?el.close():show(index+1);
    }
    show(0);
  }
  function coach() {
    const hints = {members:'Import a CSV, add a contact or create a segment.',composer:'Try Block builder to create a layout, or use More actions for subject ideas.',broadcast:'Check the audience, then send a test before scheduling.',studio:'Start by publishing a design from Composer for your team or automation.'};
    const el = modal('Ask Pilot',`${empty(hints[_currentPage] || 'I can help with lists, campaign design, schedules and reports.')}
      <form class="pilot-stack"><label>How can I help?<input name="question" required maxlength="600" placeholder="How do I automate a welcome email?"></label>
      <p>Only your question and page name go to the configured assistant. Leave out private details.</p>
      <button class="btn btn-primary">Ask Pilot</button></form><p class="pilot-answer" aria-live="polite"></p><button class="btn btn-outline" id="pilot-tour">Take a workspace tour</button>`);
    el.querySelector('#pilot-tour').onclick=()=>{el.close();tour();};
    form(el,async ({question})=>{
      const localResult = window.MailPilotLocalLLM?.isLoaded() ? await window.MailPilotLocalLLM.askPilot(question+'\nPage: '+_currentPage).catch(()=>null) : null;
      const result = localResult || await workspaceRequest('/api/ai/pilot',{prompt:question+'\nPage: '+_currentPage});
      el.querySelector('.pilot-answer').textContent = result.answer + '\n\n' + result.mode;
      return false;
    });
  }
  async function notifications() {
    const el = modal('Notifications','<div class="pilot-list">Loading activity…</div>');
    const box = el.querySelector('.pilot-list');
    try {
      const [jobs,studio,stats] = await Promise.all(['/api/schedules','/api/studio','/stats'].map(path=>workspaceRequest(path)));
      const events = [...jobs.data.map(job=>[job.finishedAt || job.createdAt,job.subject+' · '+job.status, 'calendar']),
        ...studio.requests.map(r=>[r.at,'New signup request · '+r.title,'forms']),
        ...stats.logs.filter(l=>l.type==='failed').slice(0,5).map(l=>[l.timestamp,'Delivery failed · '+l.subject,'reports'])];
      const invites = studio.shared.filter(i=>!i.accepted).map(i=>`<a href="studio.html#team">Design invitation from ${safe(i.by)}</a>`);
      box.innerHTML = invites.join('') + events.sort((a,b)=>Date.parse(b[0])-Date.parse(a[0])).slice(0,20)
        .map(([at,title,page])=>`<a href="studio.html#${page}"><span>${safe(title)}<small>${date(at)}</small></span>${uiIcon('arrow-right')}</a>`).join('') || empty('New signups, campaign updates and delivery issues will appear here.');
      box.onclick = ()=>el.close();
    } catch (e) { box.textContent = e.message; }
  }
  document.addEventListener('DOMContentLoaded',()=>{
    const nav = document.querySelector('.sidebar-nav');
    if (nav) {
      nav.insertAdjacentHTML('afterbegin',`<div class="pilot-shortcuts">
        <button title="Find a page (Ctrl + K)" aria-label="Find a page">${uiIcon('search')}<span>Search</span><kbd>Ctrl K</kbd></button></div>`);
      nav.querySelector('.pilot-shortcuts button').onclick = palette;
    }

    const topRight = document.querySelector('.topbar-right') || document.querySelector('.page-topbar');
    if (topRight && !document.getElementById('pilot-bell-btn') && !document.getElementById('btn-notifications')) {
      const bellBtn = document.createElement('button');
      bellBtn.type = 'button';
      bellBtn.id = 'pilot-bell-btn';
      bellBtn.className = 'icon-btn pilot-bell-btn';
      bellBtn.title = 'Notifications';
      bellBtn.setAttribute('aria-label', 'Notifications');
      bellBtn.innerHTML = uiIcon('bell');
      bellBtn.onclick = notifications;
      const themeBtn = topRight.querySelector('#btn-theme-toggle, .theme-toggle, [aria-label*="theme" i], [title*="theme" i]');
      if (themeBtn) topRight.insertBefore(bellBtn, themeBtn);
      else topRight.append(bellBtn);
    }

    if (nav && !document.getElementById('pilot-fab')) {
      const fab = document.createElement('button');
      fab.type = 'button';
      fab.id = 'pilot-fab';
      fab.className = 'pilot-fab';
      fab.title = 'Ask Pilot';
      fab.setAttribute('aria-label', 'Ask Pilot');
      fab.innerHTML = '<img src="assets/pilot-flight.webp" alt="" loading="lazy" decoding="async"><span>Ask Pilot</span>';
      fab.onclick = coach;
      document.body.append(fab);
    }

    const showShortcuts = () => modal('Keyboard shortcuts', `<div class="pilot-list">
      <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 4px;border-bottom:1px solid var(--border)"><span>Jump to any page</span><kbd style="font:600 12px var(--font);padding:3px 8px;border-radius:6px;background:var(--bg3);border:1px solid var(--border)">Ctrl + K</kbd></div>
      <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 4px;border-bottom:1px solid var(--border)"><span>Close active modal / menu</span><kbd style="font:600 12px var(--font);padding:3px 8px;border-radius:6px;background:var(--bg3);border:1px solid var(--border)">Esc</kbd></div>
      <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 4px;border-bottom:1px solid var(--border)"><span>Apply coupon or submit form</span><kbd style="font:600 12px var(--font);padding:3px 8px;border-radius:6px;background:var(--bg3);border:1px solid var(--border)">Enter</kbd></div>
      <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 4px"><span>Open this shortcuts guide</span><kbd style="font:600 12px var(--font);padding:3px 8px;border-radius:6px;background:var(--bg3);border:1px solid var(--border)">?</kbd></div>
    </div>`);

    document.addEventListener('keydown',event=>{
      const rzpOpen = [...document.querySelectorAll('.razorpay-container')].some(el => getComputedStyle(el).display !== 'none');
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase()==='k') {
        event.preventDefault();
        if(!document.querySelector('dialog[open]') && !rzpOpen) palette();
        return;
      }
      const tag = (event.target?.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || event.target?.isContentEditable;
      if (event.key === '?' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        if(!document.querySelector('dialog[open]') && !rzpOpen) {
          event.preventDefault();
          showShortcuts();
        }
      }
    });
  });
  return {safe,byId,date,localTime,empty,modal,form};
})();
