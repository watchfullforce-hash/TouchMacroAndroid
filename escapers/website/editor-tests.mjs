import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execute,editorTemplates,editorPlan} from '../backend/files/control.mjs';
import {renderDiscordEditor,editorTemplates as displayed} from '../backend/files/server-controls.mjs';
const guild='123456789012345678',owner='123456789012345679',bot='123456789012345680',role='123456789012345681';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function fixture(){
 let n=700,failAt=0;
 const channels=[],roles=[{id:guild,name:'@everyone',permissions:'0',position:0,color:0},{id:role,name:'Bot role',permissions:'8',position:10,managed:true,color:0}];
 const writes=[],g='/guilds/'+guild;
 const call=async(path,method='GET',body)=>{
  if(method==='GET'){if(path===g)return {id:guild,owner_id:owner,name:'Clan <test>'};if(path==='/users/@me')return {id:bot};if(path===g+'/roles')return roles;if(path===g+'/channels')return channels;if(path===g+'/members/'+bot)return {roles:[role]};throw Error('Unexpected read '+path);}
  writes.push({path,method,body});if(failAt===writes.length)throw Error('Failure');
  if(method==='POST'&&path===g+'/channels'){const r={...body,id:'123456789012345'+(++n),guild_id:guild,position:n,permission_overwrites:[]};channels.push(r);return r}
  if(method==='POST'&&path===g+'/roles'){const r={...body,id:'123456789012345'+(++n),position:1};roles.push(r);return r}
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
test('editor offers eight presets and a progressive selection interface',async()=>{
 assert.equal(editorTemplates.length,8);assert.deepEqual(editorTemplates,displayed);
 const f=fixture(),r=await f.run('editor-read',{template:'events'}),page=renderDiscordEditor({csrf:'token',esc,result:{ok:true,data:r.data},tab:'templates',template:'events'});
 assert.match(page,/CUSTOMISE YOUR TEMPLATE/);assert.match(page,/data-de-choice="0"/);assert.match(page,/Clear selection/);
 assert.match(page,/Clan Recruitment/);assert.match(page,/Minimal Starter/);assert.match(page,/Find a template/);
});
