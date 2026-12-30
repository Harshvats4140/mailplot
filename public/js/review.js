function inspectMessage(subject,html,audience) {
  const template=document.createElement('template');
  template.innerHTML=html;
  const root=template.content;
  const problems=[];
  if(!subject.trim()) problems.push(['stop','Add a subject in Composer.']);
  if(!root.textContent.trim() && !root.querySelector('img')) problems.push(['stop','Add content in Composer.']);
  const broken=[...root.querySelectorAll('a,img')].map(node=>node.getAttribute(node.tagName==='IMG'?'src':'href'))
    .filter(url=>{
      if(!url || url.trim()==='#')return true;
      if(url.includes('{{'))return false;
      try {return !['https:','http:','mailto:','tel:','cid:'].includes(new URL(url).protocol);}
      catch{return true;}
    });
  if(broken.length) problems.push(['warn',`${broken.length} missing or malformed link or image URLs. First issue: ${broken[0]||'(empty)'}`]);
  const tags=new Set([...`${subject} ${html}`.matchAll(/\{\{\s*([\w.-]+)\s*\}\}/g)].map(m=>m[1]));
  for(const tag of tags){
    if(tag.toLowerCase()==='unsubscribe_url')continue;
    const missing=audience.filter(c=>!(c[tag.toLowerCase()]||c.custom?.[tag])).length;
    if(missing)problems.push(['warn',`${missing} recipients have no value for {{${tag}}}.`]);
  }
  if(!problems.length)problems.push(['ok','Subject, link formats and merge fields look ready.']);
  return problems;
}

async function reviewCampaign(mode) {
  const {modal,form,safe:h,localTime}=Pilot;
  const schedule=mode==='schedule';
  const audience=getAudience();
  const meta=JSON.parse(localStorage.getItem('mf_composer_meta')||'{}');
  const html=buildEmailHTML(null);
  const subject=meta.subject||'';
  const problems=inspectMessage(subject,html,audience);
  const duplicates=audience.length-new Set(audience.map(c=>c.email.toLowerCase().trim())).size;
  if(!audience.length)problems.push(['stop','Select at least one eligible recipient.']);
  if(duplicates)problems.push(['stop',`Remove ${duplicates} duplicate addresses or enable duplicate filtering in Settings.`]);
  if(audience.some(m=>!isValidEmail(m.email)))problems.push(['stop','Remove invalid addresses before sending.']);
  if(schedule && (!window._gmailOAuthConnected && !window._outlookOAuthConnected && !window._zohoOAuthConnected))
    problems.push(['stop','Connect Gmail, Outlook or Zoho in Settings to schedule.']);
  if(schedule && audience.length>5000)problems.push(['stop','Select at most 5,000 recipients for a scheduled broadcast.']);
  const el=modal(schedule?'Schedule broadcast':'Review before sending','<p>Checking your audience and quota…</p>');
  try{
    const withTimeout = (promise, ms = 10000) => Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('Our server is taking a moment to respond. Please try again in a few seconds.')), ms))
    ]);
    const [usage, studio]=await withTimeout(Promise.all([
      workspaceRequest('/api/subscription'),
      schedule ? workspaceRequest('/api/studio') : Promise.resolve({design:[]})
    ]));
    const activePlan = Array.isArray(usage?.plans) ? usage.plans.find(p => p.id === usage?.current?.plan) : null;
    const isUnlimited = !activePlan || activePlan.quota == null || activePlan.quota >= 999999 || String(activePlan.id || '').startsWith('unlimited');
    const left = isUnlimited ? Infinity : Math.max(0, Number(activePlan.quota || 0) - Number(usage?.used || 0));
    const designs=Array.isArray(studio.design)?studio.design:[];
    if(schedule && studio.campaignToolsUnlocked === false){
      el.querySelector('.pilot-content').innerHTML=`<p><strong>🔒 Scheduled broadcasts &amp; A/B testing are locked on your current plan.</strong></p><p>Upgrade to <strong>Campaign tools (₹449 / 30 days)</strong> or <strong>Unlimited</strong> to schedule emails and run A/B tests.</p><a class="btn btn-primary" href="plans.html">View plans &amp; upgrade →</a>`;
      return;
    }
    if(!isUnlimited && audience.length>left)problems.push(['warn',`Only ${Math.max(0,left)} sends left this month. Delivery stops when your quota runs out.`]);
    const checks=entries=>entries.map(([level,msg])=>`<li data-${level}>${level==='ok'?'✓':'!'} ${h(msg)}</li>`).join('');
    const blocked=problems.some(([level])=>level==='stop');
    const quotaLabel = isUnlimited ? 'Unlimited sends' : `${Math.max(0,left)} sends available this month`;
    const sample = audience.slice(0, 3).map(m => h(m.name ? `${m.name} <${m.email}>` : m.email)).join(', ');
    const more = audience.length > 3 ? ` and ${audience.length - 3} more` : '';
    const previewHtml = audience.length ? `<p style="font-size:12.5px;color:var(--text2,#4b5563);margin-top:6px"><strong>Preview:</strong> ${sample}${more}</p>` : '';
    el.querySelector('.pilot-content').innerHTML=`<strong>${h(subject)}</strong><p>${audience.length} eligible address${audience.length===1?'':'es'} · ${quotaLabel}</p>${previewHtml}
      <ul class="pilot-check">${checks(problems)}</ul><p>Checks URL format only. Confirm destinations with a test send.</p>
      <a href="composer.html">Edit in Composer ↗</a>
      ${blocked||mode==='review'?'':`<form class="pilot-stack">${schedule?`
        <label>Send time · ${h(Intl.DateTimeFormat().resolvedOptions().timeZone)}<input type="datetime-local" name="at" required value="${localTime(new Date(Date.now()+3600000))}"></label>
        <label><input type="checkbox" name="split">Run an A/B test with a random 50/50 split</label>
        <div class="pilot-stack" hidden id="variant-options"><label>Subject B<input name="subject" maxlength="180" value="${h(subject)}"></label>
        <label>Design B<select name="design"><option value="">Keep original design</option>${designs.map(d=>`<option value="${h(d.id)}">${h(d.name)}</option>`).join('')}</select></label>
        <ul class="pilot-check"></ul></div>`:''}
        <button class="btn btn-primary">${schedule?'Schedule broadcast':'Continue to send'}</button></form>`}`;
    if(blocked||mode==='review')return;
    const fields=el.querySelector('form').elements;
    const alternate=()=>({subject:fields.subject.value.trim(),html:designs.find(d=>d.id===fields.design.value)?.html||html});
    if(schedule){
      const options=el.querySelector('#variant-options');
      const check=()=>{const b=alternate();options.querySelector('ul').innerHTML=checks(inspectMessage(b.subject,b.html,audience));};
      fields.split.onchange=()=>{options.hidden=!fields.split.checked;check();};
      fields.design.onchange=check;
      fields.subject.onchange=check;
    }
    form(el,async data=>{
      if(!schedule) {
        el.close();
        await confirmBroadcastStart();
        return;
      }
      const when=new Date(data.at);
      if(!(when>Date.now()))throw new Error('Choose a future date and time.');
      const b=data.split?alternate():null;
      if(b && (!b.subject || audience.length<2 || (b.subject===subject && b.html===html)))throw new Error('Use at least two recipients and a different subject or design for B.');
      if(b && inspectMessage(b.subject,b.html,audience).some(([level])=>level==='stop'))throw new Error('Review your second design.');
      await workspaceRequest('/api/schedules',{
        subject,html,alternate:b,sendAt:when.toISOString(),campaign:STATE.activeCampaign?.id,
        group:STATE.broadcastAudience==='group'?STATE.broadcastGroup:'',
        requireConsent:getBroadcastPrefs().requireConsent===true,recipients:audience.map(({id,email})=>({id:String(id),email}))
      });
      showToast('Broadcast scheduled for '+when.toLocaleString());loadScheduledBroadcasts();
    });
  }catch(e){
    const msg = typeof window.friendlyError === 'function' ? window.friendlyError(e) : (e.message || 'Could not check your audience right now. Please try again.');
    el.querySelector('.pilot-content').innerHTML=`<p>${h(msg)}</p><button type="button" class="btn btn-primary btn-sm" id="review-retry">Try again</button>`;
    el.querySelector('#review-retry')?.addEventListener('click', () => { el.close(); reviewCampaign(mode); });
  }
}
document.getElementById('review-audience').onclick=()=>reviewCampaign('review');
