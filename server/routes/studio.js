const express = require('express');
const { randomUUID } = require('node:crypto');
const { resolvePublicBaseUrl } = require('../lib/config');
const { invalidateMemberCache } = require('../lib/cache');
const { getPage, pageArray, pageMeta } = require('../lib/pagination');

const trim = (value, length = 100) => typeof value === 'string' ? value.trim().slice(0, length) : '';
const emailPattern = /^[^\s@,;<>"']+@[^\s@,;<>"']+\.[^\s@,;<>"']+$/;
const escapeHtml = text => String(text).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const requireValue = (value, message, status = 400) => {
  if (!value) throw Object.assign(new Error(message), { status });
};
const kinds = ['design', 'flow', 'signup', 'segment', 'collaborator'];
const verified = user => user.email_confirmed_at && user.email.toLowerCase();

function getDesignLimit(store, userId) {
  try {
    const sub = store.subscription(userId);
    const planId = String(sub?.current?.plan || 'free').toLowerCase();
    const plan = (sub?.plans || []).find(p => String(p.id).toLowerCase() === planId);
    const key = `${planId} ${String(plan?.name || '').toLowerCase()}`;
    if (key.includes('unlimited') || key.includes('business') || key.includes('enterprise')) return { limit: 20, planName: plan?.name || 'Unlimited' };
    if (key.includes('campaigns') || key.includes('pro') || key.includes('premium')) return { limit: 10, planName: plan?.name || 'Campaign tools' };
    return { limit: 5, planName: plan?.name || 'Free' };
  } catch {
    return { limit: 5, planName: 'Free' };
  }
}

function hasCampaignTools(store, userId) {
  try {
    const sub = store.subscription(userId);
    const planId = String(sub?.current?.plan || 'free').toLowerCase();
    return ['campaigns', 'unlimited-month', 'unlimited-year', 'pro', 'premium', 'business', 'enterprise'].includes(planId);
  } catch {
    return false;
  }
}

function createStudioRouter(store, auth, limiter) {
  const router = express.Router();
  const invites = user => store.items(null,'collaborator').filter(invite => invite.email === verified(user));
  router.get('/api/studio', auth, (req,res) => {
    const owner = req.user.id;
    const page = getPage(req);
    const resourcePages = Object.fromEntries(kinds.map(kind => [kind,
      store.itemsPage(owner, kind, page.limit, page.offset, 'rowid', true)
    ]));
    const data = {};
    const pagination = {};
    for (const kind of kinds) {
      data[kind] = resourcePages[kind].data;
      pagination[kind] = pageMeta(resourcePages[kind].total,page);
    }
    const allInvites = invites(req.user);
    const designsByOwner = store.itemsByOwners(allInvites.filter(i => i.accepted).map(i => i.owner),'design');
    const sharedAll = allInvites.map(invite => {
      const paged = pageArray(invite.accepted ? (designsByOwner.get(invite.owner) || []) : [],page);
      return { ...invite, designs:paged.data, designPagination:paged.pagination };
    });
    const sharedPage = pageArray(sharedAll,page);
    const requestPage = store.itemsPage(owner,'request',page.limit,page.offset,'rowid',true);
    pagination.shared = sharedPage.pagination;
    pagination.requests = pageMeta(requestPage.total,page);
    const { limit, planName } = getDesignLimit(store, owner);
    const templates = store.itemsPage(owner,'template',1,0,'updatedAt',true);
    const designCount = resourcePages.design.total + templates.total;
    const campaignToolsUnlocked = hasCampaignTools(store, owner);
    res.json({success:true, ...data, shared:sharedPage.data, requests:requestPage.data, pagination, designCount, designLimit: limit, planName, campaignToolsUnlocked});
  });

  router.post('/api/studio', auth, (req,res) => {
    const user = req.user;
    const { kind, action, id, inviteId } = req.body;
    const owner = user.id;
    if (action === 'accept' || action === 'leave') {
      const invite = invites(user).find(i => i.id === id);
      requireValue(invite,'Invitation unavailable.',404);
      if (action === 'leave') store.removeItem(invite.owner,'collaborator',id);
      else store.write(invite.owner,'collaborator',{...invite,accepted:true},id);
      return res.json({success:true});
    }
    if (kind === 'request') {
      const entry = store.read(owner,kind,trim(id));
      requireValue(entry,'Request not found.',404);
      if (action === 'approve') {
        const form = store.read(owner,'signup',entry.form);
        requireValue(form,'This signup form was removed.');
        requireValue(!store.recipient(user,false,entry.email),'Address already exists. Review its status in Members.');
        const custom = {consent:true,signup:entry.form,consent_at:entry.at};
        if (entry.birthday) custom.birthday = entry.birthday;
        store.saveContacts(user,false,[{name:entry.name,email:entry.email,group:form.group,custom}]);
        invalidateMemberCache(owner).catch(() => {});
      } else requireValue(action === 'remove','Choose approve or dismiss.');
      store.removeItem(owner,kind,id);
      return res.json({success:true});
    }
    requireValue(kinds.includes(kind),'Unknown resource.');
    const invite = inviteId && invites(user).find(i => i.id === inviteId && i.accepted && i.role === 'editor');
    if (inviteId) requireValue(invite && kind === 'design' && action !== 'remove','Editor permission required.',403);
    const target = invite ? invite.owner : owner;
    const key = trim(id) || randomUUID();
    const previous = store.read(target,kind,key);
    if (id) requireValue(previous,'Item unavailable.',404);
    if (action === 'remove') {
      requireValue(previous,'Item unavailable.',404);
      store.removeItem(target,kind,key);
      return res.json({success:true});
    }
    if (action !== 'remove' && ['flow', 'signup', 'segment', 'collaborator'].includes(kind) && !hasCampaignTools(store, owner)) {
      throw Object.assign(
        new Error('Upgrade to Campaign tools (₹449/mo) or Unlimited (₹999/mo) to unlock automations, signup forms, segments, and team invites.'),
        { status: 403 }
      );
    }
    const name = trim(req.body.name);
    const group = trim(req.body.group);
    const now = new Date().toISOString();
    let data = {name,group,updated:now};
    if (kind !== 'collaborator') requireValue(name,'Enter a name.');
    switch (kind) {
      case 'design': {
        const subject = trim(req.body.subject,180);
        const html = trim(req.body.html,500001);
        requireValue(subject && html && html.length <= 500000,'Provide a subject and a design of up to 500,000 characters.');
        if (!previous) {
          const { limit, planName } = getDesignLimit(store, target);
          const count = store.items(target, 'design').length + store.items(target, 'template').length;
          if (count >= limit) {
            throw Object.assign(
              new Error(`Design limit reached (${count}/${limit} on ${planName} plan — Free / 100 emails: 5, Campaign tools: 10, Unlimited: 20). Remove an old design or upgrade your plan.`),
              { status: 403 }
            );
          }
        }
        data = {...data,subject,html,editedBy:user.email};
        break;
      }
      case 'collaborator': {
        const email = trim(req.body.email,254).toLowerCase();
        requireValue(verified(user) && emailPattern.test(email) && email !== verified(user),'Enter another email and verify your account first.');
        requireValue(!store.items(owner,kind).some(i => i.email === email && i.id !== key),'This person is already invited.');
        data = {email,role:req.body.role === 'editor' ? 'editor' : 'viewer',owner,by:user.email,
          accepted:previous?.email === email && previous.accepted === true};
        break;
      }
      case 'signup': {
        const color = trim(req.body.color);
        const logo = trim(req.body.logo,512);
        requireValue(!logo || /^https:\/\/[^\s]+$/i.test(logo),'Use an HTTPS logo URL.');
        data = {...data, group:group || 'General',logo,description:trim(req.body.description,240),
          color:/^#[a-f0-9]{6}$/i.test(color) ? color : '#2959ed',
          askBirthday: Boolean(req.body.askBirthday)};
        break;
      }
      case 'segment': {
        const {activity,days} = req.body;
        requireValue(['all','open','click','inactive','failed'].includes(activity),'Invalid engagement rule.');
        requireValue([7,30,90,365].includes(days),'Invalid time frame.');
        data = {...data,activity,days,organization:trim(req.body.organization)};
        break;
      }
      case 'flow': {
        if (previous && action === 'toggle') {
          data = {...previous,active:!previous.active};
          break;
        }
        const {trigger,steps} = req.body;
        requireValue(['welcome','birthday'].includes(trigger),'Choose a trigger.');
        requireValue(Array.isArray(steps) && steps.length && steps.length <= 10,'Use one to ten steps.');
        const sequence = steps.map(step => {
          const design = store.read(owner,'design',trim(step.design));
          requireValue(design && Number.isInteger(step.day) && step.day >= 0 && step.day <= 365,'Choose a design and valid day for every step.');
          return {design:step.design,day:step.day,subject:design.subject,html:design.html};
        }).sort((a,b) => a.day-b.day);
        const settings = store.read(owner,'settings') || {};
        requireValue(settings.gmailRefreshToken || settings.outlookRefreshToken || settings.zohoRefreshToken,
          'Connect Gmail, Outlook or Zoho before activating a sequence.');
        data = {...data,trigger,owner,sender:user.email,steps:sequence,active:true,created:now,baseUrl:resolvePublicBaseUrl(req)};
        break;
      }
    }
    store.write(target,kind,data,key);
    res.json({success:true,id:key});
  });

  // Only the public signup page can be embedded. The host application stays frame protected.
  router.all('/api/join/:id', limiter, (req,res) => {
    const form = store.lookup('signup',req.params.id);
    if (!form) return res.status(404).send('This signup form is no longer available.');
    let result = '';
    if (req.method === 'POST') {
      const email = trim(req.body.email,254).toLowerCase();
      const birthday = form.askBirthday ? trim(req.body.birthday,20) : '';
      requireValue(emailPattern.test(email) && req.body.consent === 'yes','Please check your email and consent.');
      if (form.askBirthday) requireValue(/^\d{4}-\d{2}-\d{2}$/.test(birthday),'Please enter your birth date.');
      const pending = store.items(form.owner,'request');
      if (!req.body.website && pending.length < 2000 && !pending.some(r => r.email === email && r.form === form.id)) {
        const requestObj = {form:form.id,title:form.name,email,name:trim(req.body.name),at:new Date().toISOString()};
        if (birthday) requestObj.birthday = birthday;
        store.write(form.owner,'request',requestObj,randomUUID());
      }
      result = 'Thank you! Your request has been submitted for review.';
    }
    res.removeHeader('X-Frame-Options');
    // Keep the form POST's same-origin Origin header for the server's CORS check.
    res.set('Referrer-Policy','same-origin');
    res.set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; img-src https:; frame-ancestors *; form-action 'self'; base-uri 'none'");
    res.set('Cache-Control','no-store');
    const title = escapeHtml(form.name);
    res.type('html').send(`<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">
      <title>${title}</title><style>*{box-sizing:border-box}body{font:16px/1.5 system-ui;color:#13223e;margin:0;background:#f5f8fe}
      main{max-width:460px;margin:3vh auto;background:white;border-top:5px solid ${form.color};padding:24px;border-radius:16px;overflow-wrap:anywhere}
      h1{font-size:26px;letter-spacing:-.04em}input:not([type=checkbox]),button{width:100%;font:inherit;padding:11px;border:1px solid #cdd8ed;border-radius:9px;margin:5px 0 14px}
      label{font-size:14px}button{background:${form.color};color:white;border:0;cursor:pointer;margin-top:16px;font-weight:600}</style>
      <main>${form.logo ? `<img alt="" height="44" src="${escapeHtml(form.logo)}">` : ''}<h1>${title}</h1>
      ${result ? `<p>${result}</p>` : `<p>${escapeHtml(form.description)}</p><form method="post">
      <label>Name<input name="name" maxlength="100" autocomplete="name"></label><label>Email<input type="email" name="email" required maxlength="254" autocomplete="email"></label>
      ${form.askBirthday ? '<label>Birth date<input type="date" name="birthday" required autocomplete="bday"></label>' : ''}
      <input hidden tabindex="-1" name="website" autocomplete="off"><label><input type="checkbox" name="consent" value="yes" required> I agree to receive emails from this list.</label>
      <button>Subscribe</button></form>`}</main></html>`);
  });
  return router;
}
module.exports = { createStudioRouter, getDesignLimit };
