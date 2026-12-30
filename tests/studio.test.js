
const test=require('node:test');
const assert=require('node:assert/strict');
const express=require('express');
const {once}=require('node:events');
process.env.MAILPILOT_DB=':memory:';
process.env.ENCRYPTION_KEY='studio-test-key';
process.env.PREFERENCE_SECRET='studio-test-secret';
const {openStore}=require('../server/store');
const {enqueueFlows,divideAudience,currentRecipient}=require('../server/lib/automation');
const {createStudioRouter}=require('../server/routes/studio');
const {createScheduleRouter,createScheduleRunner}=require('../server/routes/schedule');
const {encrypt}=require('../server/lib/crypto');
const owner={id:'owner',email:'owner@example.org',email_confirmed_at:'2026-01-01'};
const editor={id:'editor',email:'editor@example.org',email_confirmed_at:'2026-01-01'};
async function fixture(t){
 const db=openStore(':memory:');db.identify(owner);db.identify(editor);db.assign(owner.id,owner.id,{action:'assign',plan:'campaigns'});t.after(()=>db.close());
 const app=express();app.use(express.json(),express.urlencoded({extended:false}));
 const auth=(req,res,next)=>{req.user=req.headers.actor==='editor'?editor:owner;next()};
 app.use(createStudioRouter(db,auth,(req,res,next)=>next()),createScheduleRouter(db,auth,false));
 app.use((err,req,res,next)=>res.status(err.status||500).json({success:false,error:err.message}));
 const server=app.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
 const base='http://127.0.0.1:'+server.address().port;
 async function request(body=null,actor='owner',status=200,path='/api/studio'){
  const r=await fetch(base+path,{method:body?'POST':'GET',headers:{actor,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  const data=path.startsWith('/api/join/')?await r.text():await r.json();
  assert.equal(r.status,status,typeof data==='string'?data:JSON.stringify(data));return data;
 }
 return {db,request,base};
}
test('Design sharing requires acceptance, respects roles and revokes access',async t=>{
 const {request}=await fixture(t),design={kind:'design',name:'Welcome',subject:'Hello',html:'<p>Hi</p>'};
 const {id}=await request(design),invite=(await request({kind:'collaborator',email:editor.email,role:'viewer'})).id;
 assert.deepEqual((await request(null,'editor')).shared[0].designs,[]);
 await request({action:'accept',id:invite},'editor');
 assert.equal((await request(null,'editor')).shared[0].designs[0].id,id);
 await request({...design,id,inviteId:invite},'editor',403);
 await request({kind:'collaborator',id:invite,email:editor.email,role:'editor'});
 await request({...design,id,inviteId:invite,subject:'Updated'},'editor');
 assert.equal((await request()).design[0].subject,'Updated');
 await request({kind:'collaborator',action:'remove',id:invite});
 await request({...design,id,inviteId:invite},'editor',403);
});
test('Signup requests deduplicate, require consent and owner approval',async t=>{
 const {db,request,base}=await fixture(t),{id}=await request({kind:'signup',name:'<News>',group:'Events'});
 assert.match(await request(null,'owner',200,'/api/join/'+id),/&#60;News&#62;/);
 const post=consent=>fetch(base+'/api/join/'+id,{method:'POST',body:new URLSearchParams({email:'reader@example.org',name:'Reader',consent})});
 assert.equal((await post('no')).status,400);
 await post('yes');await post('yes');
 assert.equal(db.contacts(owner,false).length,0);
 const entry=(await request()).requests[0];
 await request({kind:'request',action:'approve',id:entry.id},'editor',404);
 await request({kind:'request',action:'approve',id:entry.id});
 const [member]=db.contacts(owner,false);
 assert.equal(member.group,'Events');assert.equal(member.custom.consent,true);
 db.setPreference(member.email,true,member.id);
 assert.equal(db.contacts(owner,false)[0].custom.unsubscribed,true);
});
test('Schedules verify current consent, personalize A/B variants and preserve attribution',async t=>{
 const {db,request}=await fixture(t);
 const contacts=db.saveContacts(owner,false,[0,1,2,3].map(i=>({email:'m'+i+'@example.org',name:'Member '+i})));
 db.write(owner.id,'settings',{zohoRefreshToken:encrypt('fake'),zohoAccessToken:encrypt('fake')});
 const body={subject:'A',html:'<p>Hello {{Name}}</p>',alternate:{subject:'B',html:'<p>Welcome {{Name}}</p>'},
  recipients:[...contacts,contacts[0]],sendAt:new Date(Date.now()+3600000).toISOString()};
 const {schedule}=await request(body,'owner',200,'/api/schedules');assert.equal(schedule.recipientCount,4);
 const route='/api/schedules/'+schedule.id;
 await request({sendAt:body.sendAt},'editor',403,route);
 await request({sendAt:'invalid'},'owner',400,route);
 await request({sendAt:new Date(Date.now()+500000).toISOString()},'owner',200,route);
 const job=db.read(owner.id,'schedule',schedule.id);
 assert.deepEqual(job.recipients.map(r=>r.variant),['A','B','A','B']);
 const unsub=job.recipients.find(r=>r.variant==='B');
 const removed=job.recipients.find(r=>r.variant==='A');
 db.setPreference(unsub.email,true,unsub.id);
 db.removeContact(owner,false,removed.id,false);
 db.write(owner.id,'schedule',{...job,sendAt:new Date(0).toISOString()},job.id);
 const sent=[],runner=createScheduleRunner(db,{sendZohoApi:async message=>{
  message.onTokenRefresh({accessToken:'fresh',expiresAt:123});sent.push(message);
 }});
 await runner();assert.equal(sent.length,2);
 assert.equal(sent.length,2);
 assert.deepEqual(sent.map(x=>x.html.includes('Welcome Member')?'B':'A').sort(),['A','B']);
 assert.equal(db.read(owner.id,'schedule',job.id).skippedCount,2);
 const variantB=sent.find(message=>message.html.includes('Welcome Member'));
 const event=db.logs(owner.id).find(row=>row.type==='sent'&&row.variant==='B'&&row.email===variantB.to);
 assert.ok(event);db.open(event.id);db.click(event.id,'https://example.org');
 assert.ok(db.logs(owner.id).filter(row=>row.type==='open'||row.type==='click').every(row=>row.variant==='B'&&row.campaign===job.id));
});
test('Welcome automation enqueues once and releases paused recipients to catch up',async t=>{
 const db=openStore(':memory:');db.identify(owner);t.after(()=>db.close());
 const members=db.saveContacts(owner,false,[0,1,2].map(i=>({email:'person'+i+'@example.org'})));
 db.write(owner.id,'settings',{zohoRefreshToken:encrypt('fake'),zohoAccessToken:encrypt('fake')});
 const flow={owner:owner.id,group:'',created:new Date(Date.now()-1000).toISOString(),active:true,trigger:'welcome',
  baseUrl:'https://example.org',steps:[{day:0,subject:'Welcome',html:'<p>Hi</p>'}],enrolled:[]};
 db.write(owner.id,'flow',flow,'welcome');enqueueFlows(db);enqueueFlows(db);
 const first=db.items(owner.id,'schedule')[0];assert.equal(db.items(owner.id,'schedule').length,1);
 let calls=0;const runner=createScheduleRunner(db,{sendZohoApi:async()=>{
  if(++calls===1)db.write(owner.id,'flow',{...db.read(owner.id,'flow','welcome'),active:false},'welcome');
 }});
 await runner();
 assert.equal(db.read(owner.id,'schedule',first.id).status,'partial');
 assert.equal(db.read(owner.id,'schedule',first.id).skippedCount,2);
 assert.deepEqual(db.read(owner.id,'flow','welcome').enrolled,[first.recipients[0].flowKey]);
 db.write(owner.id,'flow',{...db.read(owner.id,'flow','welcome'),active:true},'welcome');
 enqueueFlows(db,Date.now()+1000);
 const retry=db.items(owner.id,'schedule').find(job=>job.id!==first.id);
 assert.deepEqual(retry.recipients.map(r=>r.id),first.recipients.slice(1).map(r=>r.id));
 const [member]=members;
 const today=new Date().toISOString().slice(0,10);
 assert.equal(member.email,'person0@example.org');
 assert.equal(divideAudience([1,2,3,4,5].map(id=>({id}))).filter(x=>x.variant==='B').length,2);
 assert.equal(today.length,10);
 assert.equal(await currentRecipient(db,{owner:'editor'},member),null);
});
