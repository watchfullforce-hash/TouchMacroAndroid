import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {validateRule,ruleMatches,renderRule,createRules,readRules} from './rules.mjs';
const id='123456789012345678',guild='123456789012345679',form={name:'Welcome',enabled:'1',trigger:'join',channel:id,body:'Hello {user}',cooldown:'60',confirm:'CONFIRM'};
test('rules are scoped, opt-in and rate limited',()=>{const r=validateRule(form);assert.equal(ruleMatches(r,'join'),true);assert.equal(ruleMatches({...r,enabled:false},'join'),false);assert.throws(()=>validateRule({...form,cooldown:'0'}));assert.throws(()=>validateRule({...form,trigger:'keyword',source:'bad',keyword:'hi'}));const k=validateRule({...form,trigger:'keyword',source:id,keyword:'Hello'});assert.equal(ruleMatches(k,'keyword',id,'HELLO!'),true);assert.equal(ruleMatches(k,'keyword','other','HELLO!'),false);assert.ok(!renderRule('Hello {user}','@everyone','Clan').includes('@everyone'))});
test('SQLite rules save, survive recreation and reject non-admin or unconfirmed writes',async()=>{const db=new DatabaseSync(':memory:'),events={},g={id:guild,name:'Clan',channels:{fetch:async()=>({id,guildId:guild,type:0,permissionsFor:()=>({has:()=>true}),send:async()=>{}})}};let allowed=true;const deps={db,guildId:guild,client:{user:{id},guilds:{fetch:async()=>g},on:(k,f)=>{events[k]=f}},freshAdmin:async()=>{if(!allowed)throw Error('denied')},audit:()=>{},log:()=>{}};try{let r=createRules(deps);assert.match(await r.actions['rule-save'](form,{}),/saved/);assert.equal(readRules(db,guild).length,1);r=createRules(deps);assert.equal(readRules(db,guild)[0].name,'Welcome');allowed=false;assert.match(await r.actions['rule-delete']({rule:'1',confirm:'CONFIRM'},{}),/Not confirmed/);allowed=true;assert.match(await r.actions['rule-delete']({rule:'1',confirm:'NO'},{}),/Not confirmed/);assert.equal(readRules(db,guild).length,1);await r.actions['rule-delete']({rule:'1',confirm:'CONFIRM'},{});assert.equal(readRules(db,guild).length,0)}finally{db.close()}});

test('quick rule switch is guild-scoped, preserves content and never creates a new rule',async()=>{
 const db=new DatabaseSync(':memory:'),g={id:guild,channels:{fetch:async()=>({id,guildId:guild,type:0,permissionsFor:()=>({has:()=>true})})}};
 const r=createRules({db,guildId:guild,client:{user:{id},guilds:{fetch:async()=>g},on(){}},freshAdmin:async()=>{},audit(){},log(){}});
 try{await r.actions['rule-save'](form,{});const old=readRules(db,guild)[0];
 assert.match(await r.actions['rule-save']({quick:'1',rule:String(old.id),enabled:'0'},{}),/saved/);assert.deepEqual(readRules(db,guild)[0],{...old,enabled:false});
 assert.match(await r.actions['rule-save']({quick:'1',rule:'999',enabled:'1'},{}),/Not confirmed/);assert.equal(readRules(db,guild).length,1);
 assert.match(await r.actions['rule-save']({quick:'1',rule:String(old.id),enabled:'1',body:'different'},{}),/Not confirmed/);
 assert.match(await r.actions['rule-save']({quick:'1',rule:String(old.id),enabled:'1'},{}),/saved/);assert.deepEqual(readRules(db,guild)[0],old);
 }finally{db.close()}
});
