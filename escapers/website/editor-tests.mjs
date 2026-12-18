import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execute,editorTemplates,editorPlan,layoutFingerprint,arrangePlan,arrangementConfirmed,roleVisibility,restoreLayoutPlan,draftFingerprint,resolveEditorTemplate} from '../backend/files/control.mjs';
import {renderDiscordEditor,editorTemplates as displayed,resolveEditorTemplate as displayedVariant} from '../backend/files/server-controls.mjs';
const guild='123456789012345678',owner='123456789012345679',bot='123456789012345680',role='123456789012345681';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function fixture(){
 let n=700,failAt=0;
 const channels=[],roles=[{id:guild,name:'@everyone',permissions:'0',position:0,color:0},{id:role,name:'Bot role',permissions:'8',position:10,managed:true,color:0}];
 const writes=[],g='/guilds/'+guild;
 const call=async(path,method='GET',body)=>{
  if(method==='GET'){if(path===g)return {id:guild,owner_id:owner,name:'Clan <test>'};if(path==='/users/@me')return {id:bot};if(path===g+'/roles')return roles;if(path===g+'/channels')return channels;if(path.startsWith('/channels/'))return channels.find(c=>c.id===path.split('/').at(-1));if(path===g+'/members/'+bot)return {roles:[role]};throw Error('Unexpected read '+path);}
  writes.push({path,method,body});if(failAt===writes.length)throw Error('Failure');
  if(method==='POST'&&path===g+'/channels'){const r={...body,id:'123456789012345'+(++n),guild_id:guild,position:n,permission_overwrites:[]};channels.push(r);return r}
  if(method==='POST'&&path===g+'/roles'){const r={...body,id:'123456789012345'+(++n),position:1};roles.push(r);return r}
  if(method==='PATCH'&&path===g+'/channels'){for(const p of body){const c=channels.find(c=>c.id===p.id);if(!c)throw Error('Missing channel');c.position=p.position;if(Object.hasOwn(p,'parent_id'))c.parent_id=p.parent_id}return null}
  if(method==='PATCH'&&path.startsWith('/channels/')){const ch=channels.find(c=>c.id===path.split('/').at(-1));if(!ch)throw Error('Missing channel');Object.assign(ch,body);return ch}
  if(method==='PATCH'&&path.startsWith(g+'/roles/')){const role=roles.find(r=>r.id===path.split('/').at(-1));if(!role)throw Error('Missing role');Object.assign(role,body);return role}
  if(method==='POST'&&path.endsWith('/messages'))return {id:'123456789012345699'};
  throw Error('Unexpected write');
 };
 return {channels,roles,writes,failAt:v=>{failAt=v},run:(action,fields,actor=owner)=>execute({action,fields,actor,owner,guild,call})};
}
test('templates match the live editor and create only missing additions after preview',async()=>{
 assert.deepEqual(editorTemplates,displayed);
 const f=fixture();const r=await f.run('editor-read',{template:'osrs'});
 assert.equal(f.writes.length,0);assert.ok(r.data.plan.steps.length>0);
 await assert.rejects(f.run('editor-apply',{template:'osrs',fingerprint:r.data.plan.fingerprint,confirm:'NO'}),/CONFIRM/);
 await assert.rejects(f.run('editor-apply',{template:'osrs',fingerprint:r.data.plan.fingerprint,confirm:'CONFIRM'},bot),/owner/);
 const applied=await f.run('editor-apply',{template:'osrs',fingerprint:r.data.plan.fingerprint,confirm:'CONFIRM'});
 assert.equal(applied.data.completed,r.data.plan.steps.length);assert.ok(f.writes.every(w=>w.method==='POST'));
 assert.ok(f.writes.filter(w=>w.path.endsWith('/roles')).every(w=>w.body.permissions==='0'&&!w.body.mentionable));
 const after=await f.run('editor-read',{template:'osrs'});assert.equal(after.data.plan.steps.length,0);
 await assert.rejects(f.run('editor-apply',{template:'osrs',fingerprint:r.data.plan.fingerprint,confirm:'CONFIRM'}),/changed since preview/);
});
test('template refuses changed preview and leaves custom-permission categories untouched',async()=>{
 const f=fixture();const before=await f.run('editor-read',{template:'osrs'});
 f.channels.push({id:'123456789012345699',guild_id:guild,name:'START HERE',type:4,position:0,permission_overwrites:[{id:guild}]});
 const after=await f.run('editor-read',{template:'osrs'});
 assert.ok(after.data.plan.blocked.some(x=>x.includes('START HERE')));
 assert.ok(!after.data.plan.steps.some(x=>x.category==='START HERE'||x.name==='START HERE'));
 await assert.rejects(f.run('editor-apply',{template:'osrs',fingerprint:before.data.plan.fingerprint,confirm:'CONFIRM'}),/changed since preview/);
 assert.equal(f.writes.length,0);
});
test('partial template stops and reports confirmed additions',async()=>{
 const f=fixture(),preview=await f.run('editor-read',{template:'friends'});f.failAt(2);
 const result=await f.run('editor-apply',{template:'friends',fingerprint:preview.data.plan.fingerprint,confirm:'CONFIRM'});
 assert.equal(result.data.partial,true);assert.equal(result.data.completed,1);assert.equal(f.writes.length,2);
});
test('editor renders escaped names, safe templates, named controls and owner-only role protection',async()=>{
 const f=fixture(),data=(await f.run('editor-read',{template:'osrs'})).data;
 const page=renderDiscordEditor({csrf:'token',esc,result:{ok:true,data},tab:'templates',template:'osrs'});
 assert.match(page,/Clan &lt;test&gt;/);assert.match(page,/Preview changes/);assert.match(page,/Apply template/);assert.match(page,/name="fingerprint"/);assert.match(page,/name="confirm" value="CONFIRM" required/);
 const roles=renderDiscordEditor({csrf:'token',esc,result:{ok:true,data},tab:'roles'});assert.match(roles,/Protected, managed or above the bot/);assert.doesNotMatch(roles,/name="role" value="123456789012345681"/);
 const layout=renderDiscordEditor({csrf:'token',esc,result:{ok:true,data},tab:'layout'});assert.match(layout,/Add category/);assert.match(layout,/Add channel/);assert.match(layout,/No category/);
});

test('custom template selection creates only selected items and requires a new parent category',async()=>{
 const f=fixture(),p=(await f.run('editor-read',{template:'osrs'})).data.plan;
 const fields={template:'osrs',fingerprint:p.fingerprint,confirm:'CONFIRM'};
 const category=p.steps.findIndex(s=>s.kind==='category'),child=p.steps.findIndex(s=>s.kind==='channel'),role=p.steps.findIndex(s=>s.kind==='role');
 for(const selection of ['',String(child),'999',role+','+role])await assert.rejects(f.run('editor-apply-selection',{...fields,selection}));
 assert.equal(f.writes.length,0);
 const result=await f.run('editor-apply-selection',{...fields,selection:[category,child,role].join(',')});
 assert.equal(result.data.completed,3);assert.equal(f.writes.length,3);
 assert.equal(f.channels.length,2);assert.equal(f.channels[1].parent_id,f.channels[0].id);
 assert.equal(f.roles.length,3);
});
test('editor offers eighteen presets and a progressive selection interface',async()=>{
 assert.equal(editorTemplates.length,18);assert.deepEqual(editorTemplates,displayed);
 const f=fixture(),r=await f.run('editor-read',{template:'events'}),page=renderDiscordEditor({csrf:'token',esc,result:{ok:true,data:r.data},tab:'templates',template:'events'});
 assert.match(page,/CUSTOMISE YOUR TEMPLATE/);assert.match(page,/data-de-choice="0"/);assert.match(page,/Clear selection/);
 assert.match(page,/Clan Recruitment/);assert.match(page,/Minimal Starter/);assert.match(page,/Find a template/);
});

test('arrange checks stale state, custom access, channel type and confirms saved order',async()=>{
 const f=fixture(),id=n=>'123456789012345'+n;
 const [a,b,x,y,z,voice]=[710,711,712,713,714,715].map(id);
 f.channels.push(...[
  {id:a,type:4,name:'First',position:0},{id:b,type:4,name:'Second',position:1},
  {id:x,type:0,name:'x',position:0,parent_id:a},{id:y,type:0,name:'y',position:1,parent_id:a},
  {id:z,type:0,name:'z',position:2,parent_id:b},{id:voice,type:2,name:'voice',position:0,parent_id:b}
 ].map(c=>({...c,guild_id:guild,permission_overwrites:[]})));
 const fields=(channel,parent,before)=>({channel,parent,before,fingerprint:layoutFingerprint(f.channels,guild),confirm:'CONFIRM'});
 const draft=fields(y,b,z);
 await assert.rejects(f.run('editor-arrange',draft,bot),/owner/);
 await assert.rejects(f.run('editor-arrange',fields(a,b,'')),/nested/);
 await assert.rejects(f.run('editor-arrange',fields(y,b,voice)),/same channel kind/);
 assert.equal(f.writes.length,0);
 const plan=arrangePlan(f.channels,guild,draft);assert.equal(plan.patch.filter(p=>Object.hasOwn(p,'parent_id')).length,1);assert.equal(plan.patch.find(p=>p.id===y).lock_permissions,false);
 const result=await f.run('editor-arrange',draft);assert.match(result,/Discord confirmed/);assert.ok(arrangementConfirmed(f.channels,plan,y));
 await assert.rejects(f.run('editor-arrange',draft),/changed since preview/);
 f.channels.find(c=>c.id===a).permission_overwrites=[{id:guild,type:0,allow:'0',deny:'1024'}];
 await assert.rejects(f.run('editor-arrange',fields(x,b,'')),/custom access/);
 const catPlan=arrangePlan(f.channels,guild,fields(b,'',a));assert.equal(catPlan.lane,'category');
 await f.run('editor-arrange',fields(b,'',a));assert.ok(arrangementConfirmed(f.channels,catPlan,b));
});

test('batch arrangement validates all moves before writing and publishes one request',async()=>{
 const f=fixture(),id=n=>'123456789012345'+n,[a,b,x,y]=[720,721,722,723].map(id);
 f.channels.push(...[{id:a,type:4,name:'A',position:0},{id:b,type:4,name:'B',position:1},{id:x,type:0,name:'x',position:0,parent_id:a},{id:y,type:0,name:'y',position:1,parent_id:b}].map(c=>({...c,guild_id:guild,permission_overwrites:[]})));
 const fields=moves=>({moves:JSON.stringify(moves),fingerprint:layoutFingerprint(f.channels,guild),confirm:'CONFIRM'});
 await assert.rejects(f.run('editor-publish-layout',fields([[x,b,y],[a,b,'']])),/nested/);
 assert.equal(f.writes.length,0);
 const result=await f.run('editor-publish-layout',fields([[x,b,y],[y,a,'']]));
 assert.match(result,/Discord confirmed/);assert.equal(f.writes.length,1);
 assert.equal(f.channels.find(c=>c.id===x).parent_id,b);assert.equal(f.channels.find(c=>c.id===y).parent_id,a);
});

test('portable design preview is read-only and applies additive safe objects only',async()=>{
 const f=fixture(),design=JSON.stringify({schema:1,name:'My design',categories:[['My category',[['general',0]]]],roles:[['Member','#abcdef']]});
 const result=await f.run('editor-preview-design',{design});assert.equal(f.writes.length,0);assert.equal(result.data.plan.steps.length,3);
 const invalid=JSON.stringify({...JSON.parse(design),roles:[['Admin','#abcdef','8']]});
 await assert.rejects(f.run('editor-preview-design',{design:invalid}),/Invalid role/);
 await assert.rejects(f.run('editor-apply-design',{design,fingerprint:result.data.plan.fingerprint,confirm:'CONFIRM'},bot),/owner/);
 const applied=await f.run('editor-apply-design',{design,fingerprint:result.data.plan.fingerprint,confirm:'CONFIRM'});
 assert.equal(applied.data.completed,3);assert.equal(f.writes.find(w=>w.path.endsWith('/roles')).body.permissions,'0');
 const after=await f.run('editor-preview-design',{design});assert.equal(after.data.plan.steps.length,0);
 const page=renderDiscordEditor({csrf:'token',esc,result:{ok:true,data:result.data},tab:'designs'});
 assert.match(page,/Review imported design/);assert.match(page,/Apply design/);assert.match(page,/Save layout reference/);
 const health=renderDiscordEditor({csrf:'token',esc,result:{ok:true,data:result.data},tab:'setup'});assert.match(health,/Server health checklist/);assert.match(health,/Nothing is deleted automatically/);
});

test('role visibility applies everyone then selected role overrides without changing anything',async()=>{
 const f=fixture(),member='123456789012345699',chan='123456789012345698';
 f.roles.push({id:member,name:'Member',permissions:'1024',position:1,color:0});
 f.channels.push({id:chan,guild_id:guild,type:0,name:'private',position:0,permission_overwrites:[{id:guild,type:0,deny:'1024',allow:'0'},{id:member,type:0,deny:'0',allow:'1024'}]});
 assert.equal(roleVisibility(f.channels,f.roles,guild,guild)[0].visible,false);
 assert.equal(roleVisibility(f.channels,f.roles,guild,member)[0].visible,true);
 const r=await f.run('editor-view-role',{role:member});assert.equal(r.data.roleView.rows[0].visible,true);assert.equal(f.writes.length,0);
 await f.run('editor-private-channel',{role:member,name:'members-only',confirm:'CONFIRM'});
 assert.deepEqual(f.writes[0].body.permission_overwrites,[{id:guild,type:0,deny:'1024',allow:'0'},{id:member,type:0,deny:'0',allow:'1024'}]);
});
test('restore preview never writes and restores only the same set of current channels',async()=>{
 const f=fixture(),a='123456789012345690',b='123456789012345691';
 f.channels.push(...[{id:a,type:0,name:'A',position:0},{id:b,type:0,name:'B',position:1}].map(c=>({...c,guild_id:guild,permission_overwrites:[]})));
 const backup=JSON.stringify({schema:1,kind:'layout-order',guild,channels:[[a,0,'',1],[b,0,'',0]]});
 const preview=await f.run('editor-preview-restore',{backup});assert.equal(preview.data.restore.changes.length,2);assert.equal(f.writes.length,0);
 const result=await f.run('editor-restore-layout',{backup,fingerprint:preview.data.layoutFingerprint,confirm:'CONFIRM'});
 assert.match(result,/restored/);assert.equal(f.writes.length,1);assert.equal(f.channels[0].position,1);
 const bad=JSON.stringify({...JSON.parse(backup),channels:[[a,0,'',1]]});
 await assert.rejects(f.run('editor-preview-restore',{backup:bad}),/added or deleted/);
});
test('duplicate normal text channel without copying messages or access rules',async()=>{
 const f=fixture(),id='123456789012345699';
 f.channels.push({id,guild_id:guild,type:0,name:'general',position:0,topic:'Hello',permission_overwrites:[]});
 await f.run('editor-duplicate',{channel:id,name:'general-copy',confirm:'CONFIRM'});
 assert.equal(f.writes.length,1);assert.equal(f.writes[0].body.name,'general-copy');assert.equal(f.writes[0].body.topic,'Hello');assert.equal(Object.hasOwn(f.writes[0].body,'permission_overwrites'),false);
 f.channels[0].permission_overwrites=[{id:guild,type:0,deny:'1024',allow:'0'}];
 await assert.rejects(f.run('editor-duplicate',{channel:id,name:'private-copy',confirm:'CONFIRM'}),/restricted/);
});

test('all expanded templates use consistent unique category and channel names and bounded additions',async()=>{
 for(const template of editorTemplates){
  const f=fixture(),p=(await f.run('editor-read',{template:template.id})).data.plan;
  assert.ok(p.steps.length>0&&p.steps.length<=30);assert.equal(new Set(template.categories.map(([n])=>n.toLowerCase())).size,template.categories.length);
  for(const [,children] of template.categories)assert.equal(new Set(children.map(([n])=>n.toLowerCase())).size,children.length);
  for(const step of p.steps)if(step.topic)assert.equal(step.type,0);
  const page=renderDiscordEditor({csrf:'token',esc,result:{ok:true,data:(await f.run('editor-read',{template:template.id})).data},tab:'templates',template:template.id});
  assert.match(page,/Select group/);assert.match(page,/Channels only/);assert.match(page,/View full layout and roles/);
 }
});

test('legacy Friends template voice channel is retained rather than duplicated',async()=>{
 const f=fixture(),parent='123456789012345695',voice='123456789012345696';
 f.channels.push({id:parent,guild_id:guild,type:4,name:'GAMES',position:0,permission_overwrites:[]},{id:voice,guild_id:guild,type:2,name:'Gaming',position:1,parent_id:parent,permission_overwrites:[]});
 const result=await f.run('editor-read',{template:'friends'});
 assert.ok(result.data.plan.existing.some(s=>s.includes('existing legacy name')));
 assert.ok(!result.data.plan.steps.some(s=>s.kind==='channel'&&s.name==='Game voice'));
});

test('visual builder validates complete draft before applying appearance or layout',async()=>{
 const f=fixture(),a='123456789012345695',x='123456789012345696',r='123456789012345697';
 f.channels.push({id:a,guild_id:guild,type:4,name:'A',position:0,permission_overwrites:[]},{id:x,guild_id:guild,type:0,name:'general',position:0,parent_id:a,permission_overwrites:[]});
 f.roles.push({id:r,name:'Member',permissions:'0',position:1,color:0});
 const fields={fingerprint:draftFingerprint(f.channels,f.roles,guild),moves:'[]',edits:JSON.stringify([['channel',x,'chat','New topic'],['role',r,'Recruit','#abcdef']]),confirm:'CONFIRM'};
 await assert.rejects(f.run('editor-publish-draft',{...fields,edits:JSON.stringify([['channel',x,'chat','New topic'],['role',role,'Bot','#abcdef']])}),/managed/);
 assert.equal(f.writes.length,0);
 const result=await f.run('editor-publish-draft',fields);
 assert.equal(result.data.completed,2);assert.equal(f.channels[1].name,'chat');assert.equal(f.roles.at(-1).color,0xabcdef);
 await assert.rejects(f.run('editor-publish-draft',fields),/changed since/);
 const d=(await f.run('editor-read',{template:''})).data;
 const page=renderDiscordEditor({csrf:'token',esc,result:{ok:true,data:d},tab:'builder'});
 assert.match(page,/Item settings/);assert.match(page,/Visual builder/);assert.match(page,/editor-publish-draft/);
});

test('template variants are bounded, consistent and recognise existing plain or decorated names',async()=>{
 const base=resolveEditorTemplate('osrs'),variant=resolveEditorTemplate('osrs~small~cool~emoji');
 assert.deepEqual(variant,displayedVariant(variant.id));assert.ok(variant.categories.flatMap(c=>c[1]).length<base.categories.flatMap(c=>c[1]).length);assert.equal(variant.roles[0][1],'#79aee4');
 const f=fixture(),id='123456789012345690',category=base.categories[0][0],channel=base.categories[0][1][0];
 f.channels.push({id,guild_id:guild,type:4,name:category,position:0,permission_overwrites:[]},{id:'123456789012345691',guild_id:guild,type:channel[1],name:channel[0],parent_id:id,position:1,permission_overwrites:[]});
 const r=await f.run('editor-read',{template:variant.id});assert.equal(r.data.plan.template,variant.id);assert.ok(r.data.plan.existing.some(s=>s.includes(channel[0])));
 await assert.rejects(f.run('editor-read',{template:'osrs~bad~cool~emoji'}),/known template/);
});
test('message designer validates channel and disables mentions',async()=>{
 const f=fixture(),id='123456789012345690';f.channels.push({id,guild_id:guild,type:0,name:'rules',position:0,permission_overwrites:[]});
 const data={channel:id,title:'Rules',body:'No spam @everyone',color:'#abcdef',confirm:'CONFIRM'};
 await assert.rejects(f.run('editor-send-message',{...data,confirm:'NO'}),/CONFIRM/);assert.equal(f.writes.length,0);
 const result=await f.run('editor-send-message',data);assert.match(result.message,/posted/);assert.deepEqual(f.writes[0].body.allowed_mentions,{parse:[],users:[],roles:[]});
});

test('guided server plans keep restricted groups private and refuse downgraded permissions',async()=>{
 const f=fixture(),template='mixabcdefghijk~full~gold~emoji';
 const plan=(await f.run('editor-read',{template})).data.plan;
 assert.equal(plan.steps.filter(s=>s.restricted).length,4);
 assert.deepEqual(resolveEditorTemplate(template),displayedVariant(template));
 assert.equal(resolveEditorTemplate('mixaa'),null);
 const args={template,fingerprint:plan.fingerprint,confirm:'CONFIRM'};
 f.roles[1].permissions=String(16+2**28);
 await assert.rejects(f.run('editor-apply',args),/Administrator/);
 assert.equal(f.writes.length,0);
 f.roles[1].permissions='8';
 await f.run('editor-apply',args);
 const privateWrites=f.writes.filter(w=>w.body.permission_overwrites);
 assert.equal(privateWrites.length,4);
 for(const {body} of privateWrites)assert.equal(body.permission_overwrites[0].deny,'1024');
 assert.equal((await f.run('editor-read',{template})).data.plan.steps.length,0);
});
test('access presets validate selected role and isolate voice and announcement privileges',async()=>{
 const f=fixture(),member='123456789012345699';
 f.roles.push({id:member,name:'Member',permissions:'0',position:1,color:0});
 const create=(mode,role=member)=>f.run('editor-access-create',{mode,role,name:mode,confirm:'CONFIRM'});
 await assert.rejects(create('staff',guild));
 await assert.rejects(create('unknown'));
 await create('voice');await create('announce');await create('public','');
 assert.equal(f.writes.length,3);
 const rows=f.writes.map(({body},i)=>({...body,id:String(i)}));
 const [privateVoice,news]=roleVisibility(rows,f.roles,guild,guild);
 assert.equal(privateVoice.visible,false);assert.equal(news.visible,true);assert.equal(news.send,false);
 const [voice,post]=roleVisibility(rows,f.roles,guild,member);
 assert.equal(voice.speak,true);assert.equal(post.send,true);
 assert.equal(rows[2].permission_overwrites,undefined);
});
