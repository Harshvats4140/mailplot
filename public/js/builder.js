(() => {
  const {safe:h,modal,form,byId:$,date,empty} = Pilot;
  const subject = $('input-subject');
  const source = $('code-textarea');
  const key = kind => ['pilot',kind,getCurrentUserId(),STATE.activeCampaign?.id].join(':');
  const read = kind => { try { const v = JSON.parse(localStorage.getItem(key(kind)) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  let timer;
  function snapshot() {
    if (!getCurrentUserId() || !STATE.activeCampaign) return;
    const html=buildEmailHTML(null);
    const versions=read('history');
    if(!html || (versions[0]?.html===html && versions[0]?.subject===subject.value)) return;
    versions.unshift({html,subject:subject.value,at:Date.now()});
    versions.splice(12);
    while(versions.length){
      try { localStorage.setItem(key('history'),JSON.stringify(versions));return; }
      catch { versions.pop(); }
    }
    showToast('Browser storage full. Version history was not saved.','warn');
  }
  window.recordDraft=()=>{clearTimeout(timer);timer=setTimeout(snapshot,1400);};
  window.addEventListener('pagehide',()=>{if(timer)snapshot();});
  function apply(html,title=subject.value) {
    snapshot();
    subject.value=title;
    source.value=html;
    STATE.codeEdited=true;
    if(matchMedia('(max-width:820px)').matches)showComposerPane('preview');
    setViewport('desktop');
  }
  $('pilot-history').onclick=()=>{
    snapshot();
    const versions=read('history');
    const el=modal('Version history',`<p>Up to 12 recent versions for this campaign on this browser. Restore a version as HTML.</p>
      <div class="pilot-list">${versions.map((v,i)=>`<button data-index="${i}"><span>${h(v.subject || 'Untitled')}<small>${date(v.at)}</small></span>${i?'Restore':'Current'}</button>`).join('') || empty('Edit a draft to record its first version.')}</div>`);
    el.querySelectorAll('[data-index]').forEach(button=>button.onclick=()=>{
      const v=versions[button.dataset.index];
      if(button.dataset.index!=='0')apply(v.html,v.subject);
      el.close();
    });
  };
  $('pilot-dark').onclick=()=>{
    const active=$('email-preview-iframe').classList.toggle('pilot-dark-preview');
    $('pilot-dark').innerHTML=`<i class="fa-solid fa-circle-half-stroke"></i>${active?'Light preview':'Dark preview'}`;
    if(matchMedia('(max-width:820px)').matches)showComposerPane('preview');
    setViewport('desktop');
    showToast(active?'Simulated dark mode. Email clients may render colors differently.':'Light preview');
  };
  $('pilot-publish').onclick=async()=>{
    let quotaNote='Saved design limits: Free / 100 emails: 5 · Campaign tools: 10 · Unlimited: 20.';
    try{
      const info=await workspaceRequest('/api/studio');
      if(info && typeof info.designLimit==='number'){
        quotaNote=`Saved designs: ${info.designCount} / ${info.designLimit} on ${info.planName||'Free'} plan (Free / 100 emails: 5 · Campaign tools: 10 · Unlimited: 20).`;
      }
    }catch{}
    const el=modal('Publish design',`<form class="pilot-stack">
      <p>Publishes this design for <strong>Automations</strong>, <strong>A/B tests</strong>, and <strong>Team designs</strong>. ${h(quotaNote)}</p>
      <label>Design name<input name="name" required maxlength="100" value="${h(subject.value.slice(0,100))}"></label>
      <label>Subject<input name="subject" required maxlength="180" value="${h(subject.value)}"></label>
      <button class="btn btn-primary">Publish design</button></form>`);
    form(el,async data=>{
      await workspaceRequest('/api/studio',{kind:'design',...data,html:buildEmailHTML(null)});
      showToast('Published to Campaign tools → Team designs');
    });
  };
  $('pilot-subject').onclick=()=>{
    const el=modal('Subject ideas',`<form class="pilot-stack"><label>Topic or draft subject<input name="topic" required maxlength="160" value="${h(subject.value)}"></label>
      <label>Key detail for inbox preview<input name="detail" maxlength="150"></label>
      <p>Only these two fields are shared with your configured assistant.</p><button class="btn btn-primary">Suggest with Pilot</button></form><div class="pilot-stack" id="subject-results"></div>`);
    form(el,async v=>{
      const localResult = window.MailPilotLocalLLM?.isLoaded() ? await window.MailPilotLocalLLM.suggestSubjects(v.topic, v.detail).catch(()=>null) : null;
      const result = localResult || await workspaceRequest('/api/ai/pilot',{task:'subject',prompt:v.topic+'\n'+v.detail});
      const lines=result.answer.split(/\n/).map(l=>l.trim()).filter(Boolean);
      const ideas=lines.slice(0,3);
      $('subject-results').innerHTML=`<small>${h(result.mode)} · Select a subject to apply it.</small>
        <label>Preview text<input id="pilot-snippet" maxlength="150" value="${h(lines[3]||v.detail)}"></label>
        <p>Adding preview text saves this design as editable HTML.</p>${ideas.map((text,i)=>`<button class="btn btn-outline" data-index="${i}">${h(text)} · ${text.length}</button>`).join('')}`;
      el.querySelectorAll('[data-index]').forEach(btn=>btn.onclick=()=>{
        const snippet=$('pilot-snippet').value;
        const title=ideas[btn.dataset.index];
        const html=buildEmailHTML(null).replace(/<div data-pilot-preview[^>]*>[\s\S]*?<\/div>/gi,'');
        const tag=`<div data-pilot-preview style="display:none;max-height:0;overflow:hidden;opacity:0">${h(snippet)}</div>`;
        if(snippet)apply(/<body\b[^>]*>/i.test(html)?html.replace(/<body\b[^>]*>/i,match=>match+tag):tag+html,title);
        else {snapshot();subject.value=title;updatePreview();}
        el.close();
      });
      return false;
    });
  };
  const blocks = {
    Heading:{text:'Hello {{Name}}'},
    Text:{text:'Share a story, announcement or update.'},
    Image:{url:'',alt:'Image description'},
    Button:{text:'Learn more',url:'',color:'#2959ed'},
    Columns:{left:'First column',right:'Second column'},
    Divider:{}
  };
  function markup(list) {
    const content=list.map(({type,text,url,color,alt,left,right})=>{
      const link=/^https?:\/\/[^\s]+$/i.test(url) ? h(url) : '';
      const copy=t=>h(t).replace(/\n/g,'<br>');
      const html={
        Heading:`<h1 style="font:bold 28px/1.25 Arial;margin:0;color:#122448">${copy(text)}</h1>`,
        Text:copy(text),
        Image:link?`<img style="display:block;width:100%;height:auto;border-radius:12px" width="544" src="${link}" alt="${h(alt)}">`:'Add an image URL',
        Button:`<a href="${link}" style="display:inline-block;background:${h(color)};color:white;text-decoration:none;border-radius:9px;padding:12px 24px;font-weight:bold">${copy(text)}</a>`,
        Columns:`<table role="presentation" width="100%"><tr><td valign="top" width="50%" style="padding-right:12px">${copy(left)}</td><td valign="top">${copy(right)}</td></tr></table>`,
        Divider:'<hr style="border:0;border-top:1px solid #dbe1ee">'
      }[type];
      return `<tr><td style="padding:12px 28px;overflow-wrap:anywhere">${html}</td></tr>`;
    }).join('');
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
      <body style="background:#f2f5fb;color:#354668;font:16px/1.6 Arial;margin:0;padding:24px 0">
      <table role="presentation" width="100%" align="center" style="max-width:600px;background:white;padding:20px 0;margin:auto;border-radius:14px">${content}
      <tr><td style="padding:20px 28px;font-size:12px;text-align:center"><a href="{{unsubscribe_url}}">Unsubscribe</a></td></tr></table></body></html>`;
  }
  $('open-builder').onclick=()=>{
    const saved=read('blocks');
    const list=saved.length ? saved : [{type:'Heading',...blocks.Heading},{type:'Text',...blocks.Text}];
    const el=modal('Block builder',`<p>Drag blocks or use the arrows. Applying replaces the draft with HTML and keeps its previous version on this device.</p>
      <div class="pilot-row">${Object.keys(blocks).map(type=>`<button draggable="true" data-add="${type}" class="btn btn-outline">+ ${type}</button>`).join('')}</div>
      <div class="builder-grid"><div class="block-stack"></div><iframe sandbox title="Block preview" referrerpolicy="no-referrer"></iframe></div>
      <div class="pilot-row"><button class="btn btn-outline" id="block-clear">Clear blocks</button><button id="apply-blocks" class="btn btn-primary">Apply design</button></div>`,true);
    const stack=el.querySelector('.block-stack');
    let dragged;
    function preview(){el.querySelector('iframe').srcdoc=markup(list);}
    function move(from,to){
      const item=typeof from==='string'?{type:from,...blocks[from]}:list.splice(from,1)[0];
      list.splice(to,0,item);render();
    }
    function render(){
      stack.innerHTML=list.map(({type,...attrs},index)=>`<section class="block-unit" data-index="${index}">
        <div class="pilot-row"><strong draggable="true">⠿ ${type}</strong>
        <button aria-label="Move up" data-action="-1" ${index?'':'disabled'}>↑</button><button aria-label="Move down" data-action="1" ${index<list.length-1?'':'disabled'}>↓</button>
        <button aria-label="Remove block" data-action="delete">×</button></div>
        ${Object.entries(attrs).map(([key,value])=>`<label>${key==='url'?'URL':key}
          ${type==='Text'||type==='Columns'?`<textarea data-key="${key}" rows="3">${h(value)}</textarea>`:`<input type="${key==='color'?'color':key==='url'?'url':'text'}" data-key="${key}" value="${h(value)}">`}</label>`).join('')}</section>`).join('')||'<p>Drop or add blocks here.</p>';
      preview();
    }
    el.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>{move(b.dataset.add,list.length);stack.scrollTop=stack.scrollHeight;});
    el.ondragstart=e=>{
      const target=e.target.closest('[draggable=true]');
      if(!target)return;
      dragged=target.dataset.add||Number(target.closest('section').dataset.index);
      e.dataTransfer.setData('text/plain',String(dragged));
    };
    el.ondragend=()=>{dragged=undefined;stack.querySelectorAll('.drag-here').forEach(n=>n.classList.remove('drag-here'));};
    stack.ondragover=e=>{
      if(dragged===undefined)return;
      e.preventDefault();
      stack.querySelectorAll('.drag-here').forEach(n=>n.classList.remove('drag-here'));
      e.target.closest('section')?.classList.add('drag-here');
    };
    stack.ondrop=e=>{
      if(dragged===undefined)return;
      e.preventDefault();
      move(dragged,Number(e.target.closest('section')?.dataset.index??list.length));dragged=undefined;
    };
    stack.oninput=e=>{
      list[e.target.closest('section').dataset.index][e.target.dataset.key]=e.target.value;
      preview();
    };
    stack.onclick=e=>{
      const action=e.target.dataset.action;
      if(!action)return;
      const index=Number(e.target.closest('section').dataset.index);
      if(action==='delete'){list.splice(index,1);render();}
      else move(index,index+Number(action));
    };
    $('block-clear').onclick=()=>{list.length=0;render();};
    $('apply-blocks').onclick=()=>{
      if(!list.length||list.some(b=>'url' in b&&!/^https?:\/\/[^\s]+$/i.test(b.url))){
        el.querySelector('.pilot-error').textContent='Add content and supply a full web URL for each image and button.';return;
      }
      try{localStorage.setItem(key('blocks'),JSON.stringify(list));}catch{showToast('Block storage is full.','warn');}
      apply(markup(list));el.close();
    };
    render();
  };
})();
