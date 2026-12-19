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
  assert.equal(toolEnabled(db,guild,'loot'),false);setToolEnabled(db,guild,'loot',true);assert.equal(toolEnabled(db,guild,'loot'),true);setToolEnabled(db,guild,'loot',false);assert.equal(toolEnabled(db,guild,'loot'),false);assert.equal(toolEnabled(db,'other','loot'),false);assert.equal(toolEnabled(db,guild,'messages'),false);
 }finally{mod.stop();db.close()}
});

test('clan boards persist, reject forged fields, enforce capacity and private reminders',async()=>{
 const {DatabaseSync}=await import('node:sqlite'),{ensureFeatureTools,setToolEnabled}=await import('./core.mjs'),{createClanExtras,calculateLootSplit}=await import('./website-management-bot.mjs');
 const db=new DatabaseSync(':memory:'),guild='123456789012345678',a='123456789012345679',b='123456789012345680',c='123456789012345681';
 ensureFeatureTools(db);for(const k of ['groups','signups','suggestions','reminders','goals','monthly'])setToolEnabled(db,guild,k,true);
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

test('new member tools enforce server roles, privacy, deadlines, capacity, scoring and restart persistence',async()=>{
 const {DatabaseSync}=await import('node:sqlite'),{ensureFeatureTools,setToolEnabled,toolEnabled}=await import('./core.mjs'),{createClanExtras}=await import('./website-management-bot.mjs');
 const db=new DatabaseSync(':memory:'),guild='123456789012345678',a='123456789012345679',b='123456789012345680',c='123456789012345681';
 ensureFeatureTools(db);
 for(const k of ['personal','raids','times','slots','races','kills','contests','kudos','news','player','profiles','nights','lfg','games','calendar','mentors','skills','pvm','tourney','trivia']){
  assert.equal(toolEnabled(db,guild,k),false);setToolEnabled(db,guild,k,true);assert.equal(toolEnabled(db,'other',k),false);
 }
 let time=Date.parse('2026-12-16T01:00Z'),calls=0;
 const options={db,guild,now:()=>time,client:{isReady:()=>false},audit(){},authorize:async actor=>{if(actor.user.id!==a)throw Error('denied')},freshMember:async actor=>({guild:{id:guild,ownerId:a},user:{...actor.user,username:actor.user.id===a?'Alex':'Sam'}}),womApi:async path=>{calls++;assert.equal(path,'/players/A%20B');return {latestSnapshot:{createdAt:'2026-12-16T00:00Z',data:{skills:{agility:{level:99,experience:14000000}},bosses:{zulrah:{kills:50}}}}}}};
 let mod=createClanExtras(options);
 const act=(user,action,kind,fields={})=>mod.execute('clan-'+action,{kind,...fields},{user:{id:user}});
 const read=async(user,k)=>(await act(user,'read',k)).data;
 const create=async(user,k)=>{await act(user,'create',k,{title:'Example',body:'Details',due:'2026-12-17T01:00',capacity:'1',target:'100'});return String((await read(user,k)).items[0].id)};
 try{
  const goal=await create(b,'personal');
  assert.deepEqual((await read(a,'personal')).items,[]);
  await assert.rejects(act(a,'progress','personal',{item:goal,progress:'45'}));
  await assert.rejects(act(a,'close','personal',{item:goal}));
  await act(b,'progress','personal',{item:goal,progress:'45'});
  const raid=await create(a,'raids');
  await assert.rejects(act(b,'join','raids',{item:raid,role:'Owner'}));
  await act(b,'join','raids',{item:raid,role:'Tank'});
  await assert.rejects(act(c,'join','raids',{item:raid,role:'Mentor'}),/filled/);
  assert.deepEqual((await read(a,'raids')).items[0].roles,['Tank · Sam']);
  const kudos=await create(b,'kudos');
  await assert.rejects(act(b,'join','kudos',{item:kudos}));
  for(let i=0;i<2;i++)await act(c,'join','kudos',{item:kudos});
  assert.equal((await read(b,'kudos')).items[0].count,1);
  await assert.rejects(create(b,'news'),/Administrator/);
  await assert.rejects(create(b,'races'),/Administrator/);
  const race=await create(a,'races');
  await act(b,'score','races',{item:race,score:'50'});
  await act(c,'score','races',{item:race,score:'75'});
  await assert.rejects(act(c,'score','races',{item:race,score:'150',user:a}));
  const pb=await create(a,'times');
  await act(b,'score','times',{item:pb,score:'25'});
  await assert.rejects(act(b,'score','times',{item:pb,score:'30'}));
  mod.stop();mod=createClanExtras(options);
  assert.equal((await read(b,'personal')).items[0].progress,45);
  assert.deepEqual((await read(b,'races')).items[0].leaders.map(x=>x.score),[75,50]);
  time+=86400000;await assert.rejects(act(b,'score','races',{item:race,score:'100'}),/closed/);
  setToolEnabled(db,guild,'times',false);await assert.rejects(act(b,'score','times',{item:pb,score:'15'}),/paused/);
  db.exec("CREATE TABLE clan_profiles(guild TEXT,user TEXT,rsn TEXT,status TEXT)");
  db.prepare("INSERT INTO clan_profiles VALUES(?,?,?,?)").run(guild,b,'A B','approved');
  assert.ok((await read(a,'player')).player.error);
  assert.equal((await read(b,'player')).player.bosses[0].kills,50);
  assert.equal((await read(b,'player')).player.skills[0].level,99);assert.equal(calls,1);
 }finally{mod.stop();db.close()}
});

test('badge shop checks the saved price and prevents double spending',async()=>{
 const {DatabaseSync}=await import('node:sqlite'),{ensureFeatureTools,setToolEnabled}=await import('./core.mjs'),{createClanExtras}=await import('./website-management-bot.mjs');
 const db=new DatabaseSync(':memory:'),guild='123456789012345678',id='123456789012345679';
 db.exec('CREATE TABLE expansion_wallet(guild TEXT,user TEXT,coins INTEGER); CREATE TABLE expansion_config(guild TEXT,value TEXT)');
 db.prepare('INSERT INTO expansion_wallet VALUES(?,?,?)').run(guild,id,100);
 db.prepare('INSERT INTO expansion_config VALUES(?,?)').run(guild,JSON.stringify({economy:{enabled:true}}));
 ensureFeatureTools(db);setToolEnabled(db,guild,'shop',true);
 const mod=createClanExtras({db,guild,client:{isReady:()=>false},freshMember:async()=>({guild:{id:guild},user:{id}})});
 const buy=f=>mod.execute('clan-buy',{kind:'shop',badge:'Explorer',...f},{user:{id}});
 try{
  await assert.rejects(buy({price:'0'}));await buy({});await assert.rejects(buy({}),/already own/);
  await assert.rejects(buy({badge:'Clan champion'}),/more clan coins/);
  assert.equal(db.prepare('SELECT coins FROM expansion_wallet').get().coins,50);
  const view=await mod.execute('clan-read',{kind:'shop'},{user:{id}});assert.deepEqual(view.data.shop.owned,['Explorer']);assert.equal(view.data.shop.coins,50);
  assert.equal(db.prepare('SELECT count(*) n FROM clan_badges').get().n,1);
 }finally{mod.stop();db.close()}
});
