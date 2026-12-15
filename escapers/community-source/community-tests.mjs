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

test('clan boards persist, reject forged fields, enforce capacity and private reminders',async()=>{
 const {DatabaseSync}=await import('node:sqlite'),{ensureFeatureTools,setToolEnabled}=await import('./core.mjs'),{createClanExtras,calculateLootSplit}=await import('./website-management-bot.mjs');
 const db=new DatabaseSync(':memory:'),guild='123456789012345678',a='123456789012345679',b='123456789012345680',c='123456789012345681';
 ensureFeatureTools(db);for(const k of ['groups','signups','suggestions','reminders','goals'])setToolEnabled(db,guild,k,true);
 const now=()=>Date.parse('2026-12-15T00:00:00Z'),actor=id=>({user:{id}});
 const deps={db,guild,client:{isReady:()=>false},freshMember:async x=>({guild:{id:guild,ownerId:a},user:{id:x.user.id,username:'Test'},permissions:{has:()=>x.user.id===a}}),authorize:async x=>{if(x.user.id!==a)throw Error('denied')},audit(){},now};
 let mod=createClanExtras(deps);const call=(x,k,f)=>mod.execute(k,f,actor(x));
 const base={kind:'groups',title:'Raid',body:'Learner run',due:'2026-12-16T12:00',capacity:'1',target:''};
 try{
  await call(a,'clan-create',base);
  await assert.rejects(call(b,'clan-create',{...base,kind:'signups'}),/Administrator/);
  await assert.rejects(call(a,'clan-create',{...base,user:b}),/Unexpected/);
  let row=(await call(a,'clan-read',{kind:'groups'})).data.items[0];
  await call(b,'clan-join',{kind:'groups',item:String(row.id)});
  await assert.rejects(call(c,'clan-join',{kind:'groups',item:String(row.id)}),/filled/);
  await assert.rejects(call(c,'clan-close',{kind:'groups',item:String(row.id)}),/Only the creator/);
  await call(b,'clan-leave',{kind:'groups',item:String(row.id)});
  await call(c,'clan-join',{kind:'groups',item:String(row.id)});
  await call(b,'clan-create',{...base,kind:'reminders',title:'Private'});
  assert.equal((await call(a,'clan-read',{kind:'reminders'})).data.items.length,0);
  assert.equal((await call(b,'clan-read',{kind:'reminders'})).data.items.length,1);
  mod.stop();mod=createClanExtras(deps);
  assert.equal((await call(c,'clan-read',{kind:'groups'})).data.items[0].mine,1);
  assert.deepEqual((await call(c,'clan-read',{kind:'groups'})).data.items[0].participants,['Test']);
  await assert.rejects(call(b,'clan-read',{kind:'monthly'}),/Administrator/);
  setToolEnabled(db,guild,'groups',false);await assert.rejects(call(c,'clan-join',{kind:'groups',item:String(row.id)}),/paused/);
  assert.deepEqual(calculateLootSplit('100','10','4'),{total:100,cost:10,net:90,players:4,each:22,remainder:2});
  assert.throws(()=>calculateLootSplit('100','101','4'));
 }finally{mod.stop();db.close()}
});
