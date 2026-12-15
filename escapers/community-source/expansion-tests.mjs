import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dailyAward,inferInvite,achievements} from './expansion.mjs';
test('daily reward only once per UTC date',()=>{assert.equal(dailyAward('2026-12-12','2026-12-13',50),50);assert.equal(dailyAward('2026-12-13','2026-12-13',50),0);assert.throws(()=>dailyAward('','2026-12-13',501))});
test('invite inference refuses ambiguity',()=>{const id='123456789012345678',a=new Map([['a',{uses:1,inviter:id}],['b',{uses:2,inviter:id}]]);const b=new Map([['a',{uses:2,inviter:id}],['b',{uses:2,inviter:id}]]);assert.equal(inferInvite(a,b),id);assert.equal(inferInvite(a,new Map([['a',{uses:2,inviter:id}]])),null);b.get('b').uses=3;assert.equal(inferInvite(a,b),null);assert.equal(inferInvite(null,b),null)});
test('achievement thresholds',()=>{assert.equal(achievements({days:7,xp:2500,voice:3600}).every(a=>a.earned),true);assert.equal(achievements().some(a=>a.earned),false)});

test('voice and economy switches keep saved settings and remain independent',async()=>{
 const {DatabaseSync}=await import('node:sqlite'),{createExpansion,readExpansion}=await import('./expansion.mjs');
 const db=new DatabaseSync(':memory:'),guild='123456789012345678',id='123456789012345679';
 const mod=createExpansion({db,guildId:guild,client:{on(){},isReady:()=>false},freshAdmin:async()=>{},audit(){},log(){}});
 try{db.prepare('INSERT INTO expansion_config VALUES(?,?)').run(guild,JSON.stringify({economy:{enabled:true,daily:75},voice:{enabled:true,lobby:id,track:true},invites:{enabled:true}}));
 assert.match(await mod.actions['expansion-voice']({quick:'1',enabled:'0',scope:'rooms'},{}),/saved/);let c=readExpansion(db,guild).config;assert.deepEqual(c.voice,{enabled:false,lobby:id,track:true});
 assert.match(await mod.actions['expansion-voice']({quick:'1',enabled:'0',scope:'tracking'},{}),/saved/);c=readExpansion(db,guild).config;assert.deepEqual(c.voice,{enabled:false,lobby:id,track:false});
 assert.match(await mod.actions['expansion-economy']({quick:'1',enabled:'0'},{}),/saved/);assert.deepEqual(readExpansion(db,guild).config.economy,{enabled:false,daily:75});
 }finally{mod.stop();db.close()}
});
