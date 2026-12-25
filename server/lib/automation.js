const {randomUUID, randomInt} = require('node:crypto');
const {legacyMembers} = require('../routes/members');
const DAY = 86400000;

// Match only contacts belonging to the sender, even for workspace administrators.
async function currentRecipient(store, item, saved) {
  const user = {id:item.owner,email:item.sender};
  let member;
  try {
    if (!saved.id || saved.id.startsWith('mp_')) {
      member = store.recipient(user,false,saved.email,saved.id);
    } else if (item.sender && /^[a-z0-9_-]+$/i.test(saved.id)) {
      [member] = await legacyMembers({user},{id:'eq.'+saved.id},true);
    }
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
  if (!member || member.email.toLowerCase() !== saved.email.toLowerCase() ||
      member.is_deleted || member.custom?.user_hidden || member.custom?.unsubscribed || (item.group && member.group !== item.group)) return null;
  if (item.requireConsent && !(member.custom?.consent || member.custom?.opted_in)) return null;
  return member;
}

function divideAudience(members) {
  for (let i=members.length-1; i>0; i--) {
    const j = randomInt(i+1);
    [members[i],members[j]] = [members[j],members[i]];
  }
  return members.map((member,i) => ({...member, variant:i%2 ? 'B':'A'}));
}

function enqueueFlows(store,now=Date.now()) {
  for (const flow of store.items(null,'flow')) {
    if (!flow.active) continue;
    const {owner,id} = flow;
    const members = store.contacts({id:owner},false);
    const sent = new Set(flow.enrolled || []);
    const before = sent.size;
    for (const [index,step] of flow.steps.entries()) {
      const base = new Date(now - step.day*DAY).toISOString().slice(0,10);
      const birthday = flow.trigger === 'birthday';
      const recipients = [];
      for (const member of members) {
        if (member.custom?.unsubscribed || (flow.group && member.group !== flow.group)) continue;
        if (birthday) {
          if (String(member.custom?.birthday || '').slice(-5) !== base.slice(5) ||
              base < flow.created.slice(0,10) || base < member.added.slice(0,10)) continue;
        } else if (member.added < flow.created || Date.parse(member.added)+step.day*DAY > now) continue;
        const key = [member.id,index,birthday ? base.slice(0,4) : 'once'].join('.');
        if (sent.has(key)) continue;
        recipients.push({id:member.id,email:member.email,flowKey:key});
        sent.add(key);
      }
      if (!recipients.length) continue;
      const jobId = 'sch_'+randomUUID();
      store.write(owner,'schedule',{
        owner,sender:flow.sender || '',id:jobId,flow:id,campaign:id,group:flow.group,baseUrl:flow.baseUrl,
        subject:step.subject,html:step.html,recipients,status:'scheduled',
        sendAt:new Date(now).toISOString(),createdAt:new Date(now).toISOString()
      },jobId);
    }
    if (sent.size !== before) store.write(owner,'flow',{...flow,enrolled:[...sent]},id);
  }
}

async function enqueueSupabaseFlows(store, now = Date.now()) {
  for (const flow of store.items(null, 'flow')) {
    if (!flow.active || !flow.sender) continue;
    let members = [];
    try {
      members = await legacyMembers({ user: { id: flow.owner, email: flow.sender } }, {}, false);
    } catch { continue; }
    const { owner, id } = flow;
    const sent = new Set(flow.enrolled || []);
    const before = sent.size;
    for (const [index, step] of flow.steps.entries()) {
      const base = new Date(now - step.day * DAY).toISOString().slice(0, 10);
      const birthday = flow.trigger === 'birthday';
      const recipients = [];
      for (const member of members) {
        if (member.is_deleted || member.custom?.user_hidden || member.custom?.unsubscribed) continue;
        if (flow.group && member.group !== flow.group) continue;
        const added = member.custom?.consent_at || member.created_at || '';
        if (birthday) {
          if (String(member.custom?.birthday || '').slice(-5) !== base.slice(5) ||
              base < flow.created.slice(0, 10) || (added && base < added.slice(0, 10))) continue;
        } else {
          if (!added || added < flow.created || Date.parse(added) + step.day * DAY > now) continue;
        }
        const key = [member.id, index, birthday ? base.slice(0, 4) : 'once'].join('.');
        if (sent.has(key)) continue;
        recipients.push({ id: member.id, email: member.email, flowKey: key });
        sent.add(key);
      }
      if (!recipients.length) continue;
      const jobId = 'sch_' + randomUUID();
      store.write(owner, 'schedule', {
        owner, sender: flow.sender, id: jobId, flow: id, campaign: id, group: flow.group, baseUrl: flow.baseUrl,
        subject: step.subject, html: step.html, recipients, status: 'scheduled',
        sendAt: new Date(now).toISOString(), createdAt: new Date(now).toISOString()
      }, jobId);
    }
    if (sent.size !== before) store.write(owner, 'flow', { ...flow, enrolled: [...sent] }, id);
  }
}

module.exports = {currentRecipient, divideAudience, enqueueFlows, enqueueSupabaseFlows};
