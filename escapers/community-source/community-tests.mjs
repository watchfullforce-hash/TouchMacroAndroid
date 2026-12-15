import {test} from 'node:test';
import assert from 'node:assert/strict';
import {wordsFrom,matchesWord,xpLevel,scheduleTime} from './community.mjs';
test('word filter literal boundaries and normalization',()=>{assert.deepEqual(wordsFrom(' Spam, spam\nbad phrase '),['spam','bad phrase']);assert.equal(matchesWord('SPAM!', ['spam']),true);assert.equal(matchesWord('spammer',['spam']),false);assert.equal(matchesWord('a bad phrase.', ['bad phrase']),true);assert.equal(matchesWord('unrelated',['.*']),false)});
test('level thresholds and schedules',()=>{assert.equal(xpLevel(99),0);assert.equal(xpLevel(100),1);assert.equal(xpLevel(400),2);const now=Date.parse('2027-01-01T00:00:00Z');assert.equal(scheduleTime('2027-01-01T00:02',now),now+120000);assert.throws(()=>scheduleTime('2027-02-30T12:00',now));assert.throws(()=>scheduleTime('2027-01-01T00:00',now))});

test('quick community switches persist independently and reject forged settings',async()=>{
 const {DatabaseSync}=await import('node:sqlite'),{createCommunity,readCommunity}=await import('./community.mjs'),{setToolEnabled,toolEnabled}=await import('./core.mjs');
 const db=new DatabaseSync(':memory:'),guild='123456789012345678',id='123456789012345679';
 const client={on(){},isReady:()=>false};let allowed=true;
 const mod=createCommunity({db,guildId:guild,client,freshAdmin:async()=>{if(!allowed)throw Error('denied')},audit(){},log(){}});
 try{
  const c=readCommunity(db,guild).config;c.moderation={...c.moderation,enabled:true,raid:true,words:['spam'],channel:id};c.xp={...c.xp,enabled:true,role:id};
  db.prepare('INSERT INTO community_config VALUES(?,?)').run(guild,JSON.stringify(c));
  assert.match(await mod.actions['community-moderation']({quick:'1',enabled:'0',scope:'words'},{}),/saved/);
  let next=readCommunity(db,guild).config;assert.equal(next.moderation.enabled,false);assert.equal(next.moderation.raid,true);assert.deepEqual(next.moderation.words,['spam']);
  assert.match(await mod.actions['community-xp']({quick:'1',enabled:'0',scope:'rewards'},{}),/saved/);
  next=readCommunity(db,guild).config;assert.equal(next.xp.enabled,true);assert.equal(next.xp.role,id);assert.equal(next.xp.rewardsPaused,true);
  assert.match(await mod.actions['community-xp']({quick:'1',enabled:'0',scope:'xp',role:'forged'},{}),/Not confirmed/);
  allowed=false;assert.match(await mod.actions['community-xp']({quick:'1',enabled:'0',scope:'xp'},{}),/Not confirmed/);assert.equal(readCommunity(db,guild).config.xp.enabled,true);
  assert.equal(toolEnabled(db,guild,'loot'),true);setToolEnabled(db,guild,'loot',false);assert.equal(toolEnabled(db,guild,'loot'),false);assert.equal(toolEnabled(db,'other','loot'),true);assert.equal(toolEnabled(db,guild,'messages'),true);
 }finally{mod.stop();db.close()}
});
