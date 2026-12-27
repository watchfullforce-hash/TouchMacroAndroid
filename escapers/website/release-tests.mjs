import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

test('website release satisfies the deployed installer contract', async()=>{
 const manifest=JSON.parse(readFileSync(new URL('./manifest.json',import.meta.url),'utf8'));
 const source=readFileSync(new URL('./feature.mjs',import.meta.url));
 assert.match(manifest.version,/^[0-9]{1,9}\.[0-9]{1,9}\.[0-9]{1,9}$/);
 assert.match(manifest.sha256,/^[0-9a-f]{64}$/);
 assert.ok(source.length<=256*1024);
 assert.equal(createHash('sha256').update(source).digest('hex'),manifest.sha256);
 const mod=await import('./feature.mjs');
 assert.equal(typeof mod.dashboard,'function');
 assert.ok(mod.routes);
 assert.ok(Object.values(mod.routes).every(route=>typeof route==='function'));
 assert.equal(typeof mod.dashboard({esc:String}),'string');
 assert.equal(mod.version,manifest.version,'Feature version differs from manifest');
});

test('backend release files match the deployed manifest',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../backend/manifest.json',import.meta.url),'utf8'));
 for(const [name,entry] of Object.entries(manifest.files)){
  const file=readFileSync(new URL('../backend/files/'+name,import.meta.url));
  assert.equal(file.length,entry.size,name);
  assert.equal(createHash('sha256').update(file).digest('hex'),entry.sha256,name);
 }
});

import {renderBingo} from '../backend/files/server-controls.mjs';
import {EventEmitter} from 'node:events';
import crypto from 'node:crypto';

// Exercise the actual request handler without binding a port or contacting Discord.
async function signedInSite(lifetime=86400,sendBingo=()=>{},admin=false,snapshot=null){
 const source=readFileSync(new URL('../backend/files/server.mjs',import.meta.url),'utf8');
 const start=source.indexOf('const origin ='),end=source.indexOf('server.listen(');
 assert.ok(start>0&&end>start);
 let now=0,calls=0;
 const replies=[];
 const fetch=async url=>{
  if(url.endsWith('/oauth2/token'))return Response.json({access_token:'example',expires_in:lifetime});
  if(url.endsWith('/users/@me'))return Response.json({id:admin?'admin':'owner',username:'Player'});
  assert.ok(url.endsWith('/users/@me/guilds?limit=200'));
  calls++;
  return replies.shift()||Response.json([{id:'guild',owner:!admin,permissions:'8',name:'Guild'}]);
 };
 const site=new Function('fs','renderBingo','sendBingo','crypto','http','Date','fetch','setInterval','setTimeout',
  "const renderInventory=()=>null,stateDir='',oauth={},guildId='guild',ownerId='owner',websiteFeature=async()=>({});"+
  source.slice(start,end)+';return {server,sessions,origin}')({readFileSync:()=>JSON.stringify(snapshot)},renderBingo,sendBingo,crypto,{createServer:f=>f},class extends Date {static now(){return now}},fetch,()=>({unref(){}}),f=>f());
 let cookie='';
 async function request(url,mode='navigate',method='GET',body='',headers={}){
  const res=new EventEmitter();
  Object.assign(res,{setHeader(){},appendHeader(k,v){if(k==='Set-Cookie'&&!v.includes('Max-Age=0'))cookie=v.split(';')[0]},
   writeHead(status,headers){this.statusCode=status;this.headers=headers},end(body){this.body=body;this.emit('finish')}});
  await site.server({url,method,async *[Symbol.asyncIterator](){yield body},headers:{'content-type':'application/x-www-form-urlencoded',cookie,origin:site.origin,'sec-fetch-mode':mode,...headers}},res);
  return res;
 }
 const auth=await request('/login'),state=new URL(auth.headers.Location).searchParams.get('state');
 const callback=await request('/auth/discord/callback?state='+state+'&code=example');
 assert.equal(callback.statusCode,303);
 return {request,replies,sessions:site.sessions,advance:minutes=>{now+=minutes*60000},calls:()=>calls};
}
test('navigation renews active sessions up to eight hours and never beyond token expiry',async()=>{
 const site=await signedInSite();
 for(let i=0;i<9;i++){
  site.advance(50);
  const r=await site.request('/website-updates');
  assert.equal(r.statusCode,200);assert.match(r.body,/Software updates/);
 }
 site.advance(30);assert.equal((await site.request('/api/dashboard-status')).statusCode,401);
 const short=await signedInSite(900);
 short.advance(10);await short.request('/website-updates');short.advance(6);
 assert.equal((await short.request('/api/dashboard-status')).statusCode,401);
});
test('background refresh cannot extend idle sessions and manual logout is immediate',async()=>{
 const site=await signedInSite();site.advance(55);
 await site.request('/website-updates','cors');await site.request('/api/dashboard-status');
 site.advance(6);assert.equal((await site.request('/api/dashboard-status')).statusCode,401);
 const other=await signedInSite();await other.request('/logout','navigate','POST');
 assert.equal(other.sessions.size,0);
});
test('temporary failures retry without dropping login or serving stale permissions',async()=>{
 const site=await signedInSite();
 site.replies.push(new Response('',{status:429,headers:{'Retry-After':'0.1'}}));
 const pair=await Promise.all([site.request('/website-updates'),site.request('/website-updates')]);
 assert.equal(site.calls(),2);
 for(const response of pair)assert.match(response.body,/Software updates/);
 site.replies.push(new Response('',{status:502}),new Response('',{status:503}));
 const failed=await site.request('/website-updates');
 assert.equal(failed.statusCode,503);assert.match(failed.body,/Retry this page/);assert.doesNotMatch(failed.body,/Sign in again|Software updates/);
 assert.equal(site.sessions.size,1);
 site.replies.push(Response.json([]));assert.equal((await site.request('/website-updates')).statusCode,403);
 assert.match((await site.request('/website-updates')).body,/Software updates/);
 site.replies.push(new Response('',{status:401}));
 assert.equal((await site.request('/website-updates')).statusCode,401);
 assert.equal(site.sessions.size,0);
});

test('owner can grant and revoke access with CSRF protection and fixed server identity',async()=>{
 const calls=[],user='123456789012345678';
 const site=await signedInSite(86400,async(token,action,fields)=>{
  calls.push({action,fields});return {ok:true,message:'Saved',data:{managers:[{user,name:'<admin>'}]}};
 });
 const page=await site.request('/bot-managers');
 assert.equal(page.statusCode,200);assert.match(page.body,/&lt;admin&gt;/);
 const csrf=[...site.sessions.values()][0].csrf;
 const post=(action,c)=>site.request('/bot-managers','navigate','POST',new URLSearchParams({action,csrf:c,user,owner:'bad',guild:'bad',confirm:'CONFIRM'}).toString());
 assert.equal((await post('manager-grant','bad')).statusCode,403);
 assert.equal((await post('manager-control',csrf)).statusCode,400);
 for(const action of ['manager-grant','manager-revoke']){
  assert.equal((await post(action,csrf)).statusCode,303);
  assert.deepEqual(calls.at(-1),{action,fields:{guild:'guild',owner:'owner',user,confirm:'CONFIRM'}});
 }
 assert.equal(calls.length,3);
});
test('manager can open updates but cannot delegate, losing authorization blocks the same session',async()=>{
 let allowed=true;
 const site=await signedInSite(86400,async(token,action)=>{
  if(allowed===null)throw Error('offline');
  return {ok:action==='manager-access',data:{allowed}};
 },true);
 const r=await site.request('/website-updates');
 assert.equal(r.statusCode,200);assert.match(r.body,/Bot Manager/);assert.doesNotMatch(r.body,/href="\/bot-managers"/);
 for(const path of ['/bot-managers','/staff-permissions'])assert.equal((await site.request(path)).statusCode,403);
 assert.equal((await site.request('/bot-managers','navigate','POST')).statusCode,403);
 allowed=false;assert.equal((await site.request('/website-updates')).statusCode,403);
 allowed=null;assert.equal((await site.request('/website-updates')).statusCode,403);
});

test('invite survives Discord OAuth and signup requires a valid session form without server membership',async()=>{
 const event='a'.repeat(24),invite='b'.repeat(48),path='/bingo?event='+event+'&invite='+invite,calls=[];
 const site=await signedInSite(86400,async(token,action,fields)=>{
  calls.push({action,fields});
  return {ok:true,data:{event,data:{owner:false,registration:{title:'Winter',id:event,invite}}}};
 });
 site.sessions.clear();
 const landing=await site.request(path);
 assert.match(landing.body,/Sign in with Discord/);
 const login=await site.request(landing.body.match(/href="(\/login[^"]+)"/)[1].replaceAll('&amp;','&'));
 const state=new URL(login.headers.Location).searchParams.get('state');
 const callback=await site.request('/auth/discord/callback?state='+state+'&code=example');
 assert.equal(callback.headers.Location,path);
 const r=await site.request(path);
 assert.equal(r.statusCode,200);assert.match(r.body,/value="bingo-register"/);
 assert.deepEqual(calls[0],{action:'bingo-view',fields:{event,invite,lobby:'1'}});
 const send=csrf=>site.request('/bingo','navigate','POST',new URLSearchParams({csrf,action:'bingo-register',event,invite,rsn:'Alice'}).toString());
 assert.equal((await send('bad')).statusCode,403);
 const saved=await send([...site.sessions.values()][0].csrf);
 assert.equal(saved.headers.Location,'/bingo?event='+event+'&lobby=1');
 assert.deepEqual(calls[1],{action:'bingo-register',fields:{event,invite,rsn:'Alice'}});
 assert.equal(site.calls(),0);
});

test('board stats require an organiser, use confirmed claims and omit sensitive event fields',async()=>{
 const id='a'.repeat(24),path='/bingo?event='+id+'&stats=1';
 const event={id,title:'Weekend @everyone',status:'live',invite:'secret',signups:[{name:'Waiting'}],pending:[{tile:1}],teams:[{name:'Red',members:[{id:'123',name:'Private',rsn:'Alice'}]}],tiles:[{name:'Whip',points:2},{name:'Fang',points:3}],claims:[[{member:'123',via:'Dink',at:987},null]]};
 const data={owner:false,event,standings:[{index:0,name:'Red',points:4,completed:1,bonus:2,members:[{id:'123',name:'Private',rsn:'Alice',points:2}]}]};
 const site=await signedInSite(86400,async()=>({ok:true,data:{data}}));
 assert.equal((await site.request(path)).statusCode,403);
 data.owner=true;
 const result=await site.request(path);assert.equal(result.statusCode,200);
 assert.doesNotMatch(result.body,/secret|Waiting|Private|@everyone/);
 const t=JSON.parse(result.body).teams[0];
 assert.deepEqual(t.players[0].items,['Whip']);assert.equal(t.players[0].drops[0].source,'Dink');
 assert.doesNotMatch(result.body,/Fang|needed/);assert.equal(t.bonus,2);
 assert.equal((await site.request(path.replace(id,'b'.repeat(24)))).statusCode,403);
 event.claims[0][0]=null;data.standings[0].bonus=0;
 const updated=JSON.parse((await site.request(path)).body).teams[0];
 assert.equal(updated.completed,0);assert.equal(updated.players[0].points,0);assert.equal(updated.points,0);
 event.status='draft';assert.equal((await site.request(path)).statusCode,403);
});

test('notification endpoint requires administrator permission and polling never extends idle sessions',async()=>{
 const site=await signedInSite(86400,undefined,true,{schema:1,guild:'guild',generated:0,attention:[]});
 const check=()=>site.request('/api/admin-attention','cors');
 assert.equal((await check()).statusCode,200);
 site.advance(55);
 assert.equal((await check()).statusCode,503);
 site.advance(6);
 assert.equal((await check()).statusCode,401);
 const member=await signedInSite(86400,undefined,true);
 member.replies.push(Response.json([{id:'guild',owner:false,permissions:'0'}]));
 assert.equal((await member.request('/api/admin-attention','cors')).statusCode,403);
});

test('guest preview requires a matching current invite and guest navigation excludes member tools',async()=>{
 const event='a'.repeat(24),invite='b'.repeat(48),path='/bingo?event='+event+'&invite='+invite;
 const snapshot={schema:1,guild:'guild',generated:0,bingoInvites:[{event,title:'Festival',cover:'tavern',count:7,digest:createHash('sha256').update(invite).digest('hex')}]};
 const site=await signedInSite(86400,async()=>({ok:true,data:{data:{owner:false,external:true,registration:{id:event,title:'Festival',count:7,rsn:'Geo',team:'Red',roster:[{label:'Geo',me:true},{label:'Teammate'}]}}}}),false,snapshot);
 const signed=await site.request(path);
 assert.match(signed.body,/Teammate/);assert.match(signed.body,/Bingo guest/);
 assert.doesNotMatch(signed.body,/href="\/(my-profile|member-dashboard)"/);
 site.sessions.clear();
 const page=await site.request(path);
 assert.match(page.body,/christmas-tavern.webp/);assert.match(page.body,/7 registered/);
 assert.doesNotMatch(page.body,/Teammate/);
 assert.doesNotMatch((await site.request(path.replace(invite,'d'.repeat(48)))).body,/Festival|7 registered/);
 site.advance(4);
 assert.doesNotMatch((await site.request(path)).body,/Festival|7 registered/);
});

test('inline Bingo setup checks CSRF and current administrator rights, returns only status and navigation',async()=>{
 const event='a'.repeat(24),calls=[];
 const site=await signedInSite(86400,async(token,action,f)=>{
  calls.push({action,f});
  return {ok:f.auto==='0',message:'Checked',data:{event,internal:'private'}};
 },true);
 const csrf=[...site.sessions.values()][0].csrf;
 const save=(token=csrf,auto='0',headers={'x-bingo-setup':'1'})=>site.request('/bingo','cors','POST',new URLSearchParams({csrf:token,action:'bingo-access',event,returnStep:'send',auto,proof:'1',join:'0'}).toString(),headers);
 assert.equal((await save('bad')).statusCode,403);
 site.replies.push(Response.json([{id:'guild',permissions:'0'}]));
 assert.equal((await save()).statusCode,403);
 assert.equal(calls.length,0);
 const r=await save();
 assert.equal(r.statusCode,200);
 assert.deepEqual(JSON.parse(r.body),{ok:true,message:'Checked',target:'/bingo?event='+event+'&step=send'});
 assert.deepEqual(calls[0].f,{event,auto:'0',proof:'1',join:'0'});
 assert.equal((await save(csrf,'1')).statusCode,409);
 assert.equal((await save(csrf,'0',{})).statusCode,303);
});
