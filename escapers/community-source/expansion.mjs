import {PermissionFlagsBits as P,ChannelType} from 'discord.js';
const id=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
const need=(x,m)=>{if(!x)throw Error(m)};
const noPing={parse:[],repliedUser:false};
const day=(n=Date.now())=>new Date(n).toISOString().slice(0,10);
const safe=s=>String(s??'').replace(/@/g,'@\u200b').replace(/([\\*_~|\x60<>\[\]()#])/g,'\\$1');
const defaults=()=>({economy:{enabled:false,daily:50},voice:{enabled:false,lobby:'',track:false},invites:{enabled:false}});
export function dailyAward(previous,today,amount){
 need(/^\d{4}-\d{2}-\d{2}$/.test(today)&&Number.isSafeInteger(amount)&&amount>=1&&amount<=500,'Invalid daily reward.');
 return previous===today?0:amount;
}
export function inferInvite(before,after){
 if(!before||!after||before.size!==after.size)return null;
 let changed=null;
 for(const [code,next] of after){const old=before.get(code);if(!old||old.inviter!==next.inviter||!Number.isInteger(old.uses)||!Number.isInteger(next.uses))return null;
 const delta=next.uses-old.uses;
 if(delta===0)continue;
 if(delta!==1||changed||!id(next.inviter))return null;
 changed=next.inviter;
 }return changed;
}
export function achievements({days=0,xp=0,voice=0}={}){
 return [{name:'First steps',earned:days>=1},{name:'Regular visitor',earned:days>=7},{name:'Chat level 5',earned:xp>=2500},{name:'Voice regular',earned:voice>=3600}];
}
export function readExpansion(db,guild){
 try{
 const get=(s,...a)=>db.prepare(s).get(...a),all=(s,...a)=>db.prepare(s).all(...a);
 const r=get('SELECT value FROM expansion_config WHERE guild=?',guild),config=r?JSON.parse(r.value):defaults();
 return {config,balances:all('SELECT user,coins,days FROM expansion_wallet WHERE guild=? ORDER BY coins DESC,user LIMIT 30',guild),voice:all('SELECT user,seconds FROM expansion_voice WHERE guild=? ORDER BY seconds DESC,user LIMIT 30',guild),rooms:all('SELECT channel,owner,created FROM expansion_rooms WHERE guild=? ORDER BY created DESC LIMIT 30',guild),invites:all('SELECT inviter,COUNT(*) count FROM expansion_invites WHERE guild=? AND inviter IS NOT NULL GROUP BY inviter ORDER BY count DESC,inviter LIMIT 30',guild),inviteTotals:get('SELECT COUNT(*) total,COUNT(inviter) inferred FROM expansion_invites WHERE guild=?',guild)};
 }catch{return {config:defaults(),balances:[],voice:[],rooms:[],invites:[],inviteTotals:{total:0,inferred:0},unavailable:true}}
}
export function createExpansion({db,guildId,client,freshAdmin,audit,log,refresh=()=>{}}){
 db.exec("CREATE TABLE IF NOT EXISTS expansion_config(guild TEXT PRIMARY KEY,value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS expansion_wallet(guild TEXT,user TEXT,coins INTEGER NOT NULL DEFAULT 0,days INTEGER NOT NULL DEFAULT 0,last_day TEXT NOT NULL DEFAULT '',PRIMARY KEY(guild,user)); CREATE TABLE IF NOT EXISTS expansion_voice(guild TEXT,user TEXT,seconds INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(guild,user)); CREATE TABLE IF NOT EXISTS expansion_rooms(guild TEXT,channel TEXT,owner TEXT,parent TEXT,name TEXT,created INTEGER,PRIMARY KEY(guild,channel)); CREATE TABLE IF NOT EXISTS expansion_invites(guild TEXT,member TEXT,joined INTEGER,inviter TEXT,PRIMARY KEY(guild,member,joined));");
 const get=(s,...a)=>db.prepare(s).get(...a),all=(s,...a)=>db.prepare(s).all(...a),run=(s,...a)=>db.prepare(s).run(...a);
 const config=()=>{const r=get('SELECT value FROM expansion_config WHERE guild=?',guildId);return r?JSON.parse(r.value):defaults()};
 const save=c=>run('INSERT INTO expansion_config VALUES(?,?) ON CONFLICT(guild) DO UPDATE SET value=excluded.value',guildId,JSON.stringify(c));
 const guild=()=>client.guilds.fetch({guild:guildId,force:true});
 const report=(where,e)=>log('Community expansion '+where+':',e.code||e.name);
 const toggle=x=>need(['0','1'].includes(x),'Select Enabled or Disabled.');
 const actions={};
 function adminAction(name,fn){actions[name]=async(f,actor)=>{try{await freshAdmin(actor);let msg;if(f.quick==='1')msg=await quickExpansion(name,f,actor);else{need(f.confirm==='CONFIRM','Type CONFIRM.');msg=await fn(f,actor);}audit(actor,name,msg);refresh();return msg}catch(e){report(name,e);return 'Not confirmed: '+String(e.message||'Unknown error').slice(0,230)}}}
 async function lobby(g,c){
  need(id(c),'Choose a voice lobby.');const ch=await g.channels.fetch(c,{force:true});
  need(ch?.type===ChannelType.GuildVoice&&ch.guildId===guildId&&ch.parentId&&ch.permissionsFor(client.user)?.has([P.ViewChannel,P.ManageChannels,P.ManageRoles,P.MoveMembers]),'Choose a voice channel in a category where Escapers can manage channels, permissions and move members.');
  const cat=await g.channels.fetch(ch.parentId,{force:true});need(cat?.type===ChannelType.GuildCategory&&cat.permissionsFor(client.user)?.has([P.ViewChannel,P.ManageChannels,P.ManageRoles]),'Bot must be able to manage the lobby category.');return ch;
 }
 let inviteBaseline=null,inviteChain=Promise.resolve(),inviteGeneration=0;
 async function fetchInvites(g){
  const me=await g.members.fetchMe({force:true});need(me.permissions.has(P.ManageGuild),'Invite tracking requires Manage Server.');
  const rows=await g.invites.fetch();return new Map([...rows.values()].map(x=>[x.code,{uses:x.uses,inviter:x.inviterId||x.inviter?.id||null}]));
 }
 function resetInvites(){inviteBaseline=null;inviteGeneration++}
 adminAction('expansion-economy',async(f,actor)=>{
  toggle(f.enabled);need(/^\d{1,3}$/.test(f.daily||'')&&Number(f.daily)>=1&&Number(f.daily)<=500,'Daily reward must be 1–500.');
  await freshAdmin(actor);const c=config();c.economy={enabled:f.enabled==='1',daily:Number(f.daily)};save(c);return 'Economy settings saved.';
 });
 const voiceSessions=new Map(),creating=new Set(),emptySince=new Map();
 function settle(user,now){
  const start=voiceSessions.get(user);if(start===undefined)return;
  const seconds=Math.max(0,Math.min(120,Math.floor((now-start)/1000)));voiceSessions.delete(user);
  if(seconds)run('INSERT INTO expansion_voice VALUES(?,?,?) ON CONFLICT(guild,user) DO UPDATE SET seconds=seconds+excluded.seconds',guildId,user,seconds);
 }
 async function quickExpansion(name,f,actor){
  const voice=name==='expansion-voice';
  need((['expansion-economy','expansion-invites'].includes(name)||voice&&['rooms','tracking'].includes(f.scope))&&['0','1'].includes(f.enabled)&&Object.keys(f).every(k=>['quick','enabled',...(voice?['scope']:[])].includes(k)),'Invalid feature switch.');
  const before=config(),next=JSON.parse(JSON.stringify(before)),on=f.enabled==='1';let g,baseline;
  if(name==='expansion-economy')next.economy.enabled=on;
  else if(name==='expansion-invites'){if(on)baseline=await fetchInvites(await guild());next.invites.enabled=on;}
  else if(f.scope==='rooms'){if(on)await lobby(await guild(),before.voice.lobby);next.voice.enabled=on;}
  else{if(on)g=await guild();next.voice.track=on;}
  await freshAdmin(actor);need(JSON.stringify(config())===JSON.stringify(before),'Settings changed. Refresh and try again.');
  if(voice&&f.scope==='tracking'&&!on)for(const user of voiceSessions.keys())settle(user,Date.now());
  save(next);
  if(name==='expansion-invites'){resetInvites();inviteBaseline=baseline||null;}
  if(voice&&f.scope==='tracking'&&on){const now=Date.now();for(const v of g.voiceStates.cache.values())if(v.channelId&&v.member&&!v.member.user.bot&&!voiceSessions.has(v.id))voiceSessions.set(v.id,now);}
  return 'Feature status saved. Existing records retained.';
 }
 adminAction('expansion-voice',async(f,actor)=>{
  toggle(f.enabled);toggle(f.track);if(f.enabled==='1')await lobby(await guild(),f.lobby);
  await freshAdmin(actor);const c=config(),g=await guild();if(c.voice.track&&f.track==='0')for(const user of voiceSessions.keys())settle(user,Date.now());
  c.voice={enabled:f.enabled==='1',lobby:id(f.lobby)?f.lobby:'',track:f.track==='1'};save(c);
  if(c.voice.track){const now=Date.now();for(const v of g.voiceStates.cache.values())if(v.channelId&&v.member&&!v.member.user.bot&&!voiceSessions.has(v.id))voiceSessions.set(v.id,now)}
  return 'Voice settings saved. Existing temporary rooms are cleaned up when empty.';
 });
 adminAction('expansion-invites',async(f,actor)=>{
  toggle(f.enabled);const before=f.enabled==='1'?await fetchInvites(await guild()):null;
  await freshAdmin(actor);const c=config();c.invites={enabled:f.enabled==='1'};save(c);resetInvites();inviteBaseline=before;return 'Invite tracking settings saved. Attribution is inferred, not guaranteed.';
 });
 const lastCommand=new Map();
 client.on('messageCreate',async m=>{
  try{
   if(m.guildId!==guildId||m.author.bot||m.webhookId||!m.member)return;
   const cmd=String(m.content||'').trim().toLowerCase();if(!['!escdaily','!escbalance','!escachievements'].includes(cmd))return;
   const c=config();if(!c.economy.enabled)return;
   const now=Date.now(),u=m.author.id;if(now-(lastCommand.get(u)||0)<4000)return;lastCommand.set(u,now);if(lastCommand.size>3000)for(const [k,t] of lastCommand)if(now-t>60000)lastCommand.delete(k);
   let msg;
   if(cmd==='!escdaily'){
    const today=day(now);
    run("INSERT INTO expansion_wallet(guild,user,coins,days,last_day) VALUES(?,?,?,?,?) ON CONFLICT(guild,user) DO UPDATE SET coins=coins+excluded.coins,days=days+1,last_day=excluded.last_day WHERE last_day<>excluded.last_day",guildId,u,c.economy.daily,1,today);
    const r=get('SELECT coins,days,last_day FROM expansion_wallet WHERE guild=? AND user=?',guildId,u);
    msg='Daily reward checked for '+today+' (UTC). Balance: '+r.coins+' clan coins. One reward per day.';
   }else if(cmd==='!escbalance'){const r=get('SELECT coins FROM expansion_wallet WHERE guild=? AND user=?',guildId,u);msg='Your clan coin balance: '+(r?.coins||0)}
   else{
    const r=get('SELECT days FROM expansion_wallet WHERE guild=? AND user=?',guildId,u),x=get('SELECT xp FROM community_activity WHERE guild=? AND user=?',guildId,u),v=get('SELECT seconds FROM expansion_voice WHERE guild=? AND user=?',guildId,u);
    msg='Your achievements:\n'+achievements({days:r?.days,xp:x?.xp,voice:v?.seconds}).map(a=>(a.earned?'✓ ':'○ ')+a.name).join('\n');
   }
   await m.reply({content:msg,allowedMentions:noPing});
  }catch(e){report('economy',e)}
 });
 client.on('voiceStateUpdate',async(old,next)=>{
  try{
   if(next.guild.id!==guildId||!next.member||next.member.user.bot||old.channelId===next.channelId)return;
   const c=config().voice,u=next.id,now=Date.now();
   if(c.track){settle(u,now);if(next.channelId)voiceSessions.set(u,now)}else voiceSessions.delete(u);
   if(!c.enabled||next.channelId!==c.lobby||creating.has(u))return;
   creating.add(u);
   try{
    const g=next.guild,source=await lobby(g,c.lobby);if(g.voiceStates.cache.get(u)?.channelId!==source.id)return;
    // Reuse the member's existing tracked room when possible. Never create more than 20.
    let room;
    for(const row of all('SELECT * FROM expansion_rooms WHERE guild=? AND owner=?',guildId,u)){const ch=g.channels.cache.get(row.channel);if(ch?.type===ChannelType.GuildVoice&&ch.parentId===row.parent&&ch.name===row.name){room=ch;break}}
    if(!room){
     need(all('SELECT channel FROM expansion_rooms WHERE guild=?',guildId).length+creating.size<=20,'Temporary voice room limit reached.');
     const latest=config().voice;if(!latest.enabled||latest.lobby!==source.id||g.voiceStates.cache.get(u)?.channelId!==source.id)return;
     // Copy the lobby's actual permission overwrites, not an unrestricted public room.
     const overwrites=[...source.permissionOverwrites.cache.values()].map(o=>({id:o.id,type:o.type,allow:o.allow.bitfield,deny:o.deny.bitfield}));
     const name='Escapers room '+u;
     room=await g.channels.create({name,type:ChannelType.GuildVoice,parent:source.parentId,permissionOverwrites:overwrites,userLimit:source.userLimit||0,reason:'Escapers temporary voice room'});
     run('INSERT INTO expansion_rooms VALUES(?,?,?,?,?,?)',guildId,room.id,u,room.parentId,name,now);
    }
    if(config().voice.enabled&&g.voiceStates.cache.get(u)?.channelId===source.id)await next.member.voice.setChannel(room,'Escapers temporary voice room');
    refresh();
   }finally{creating.delete(u)}
  }catch(e){report('voice',e)}
 });
 client.on('guildMemberAdd',m=>{
  if(m.guild.id!==guildId||m.user.bot||!config().invites.enabled)return;
  const generation=inviteGeneration,joined=m.joinedTimestamp||Date.now();
  inviteChain=inviteChain.then(async()=>{
   if(generation!==inviteGeneration||!config().invites.enabled)return;
   let inviter=null;
   try{const after=await fetchInvites(m.guild);if(generation!==inviteGeneration)return;inviter=inferInvite(inviteBaseline,after);inviteBaseline=after}catch(e){inviteBaseline=null;report('invite lookup',e)}
   if(generation===inviteGeneration&&config().invites.enabled)run('INSERT OR IGNORE INTO expansion_invites VALUES(?,?,?,?)',guildId,m.id,joined,inviter);
  }).catch(e=>report('invite',e));
 });
 for(const event of ['inviteCreate','inviteDelete'])client.on(event,i=>{if(i.guild?.id===guildId)resetInvites()});
 let tickBusy=false;
 async function tick(){
  if(tickBusy||!client.isReady())return;tickBusy=true;
  try{
   const c=config();if(!c.voice.track&&!c.invites.enabled&&!get('SELECT 1 FROM expansion_rooms WHERE guild=? LIMIT 1',guildId))return;
   const g=await guild(),now=Date.now();
   if(c.voice.track){
    for(const u of [...voiceSessions.keys()])settle(u,now);
    for(const v of g.voiceStates.cache.values())if(v.channelId&&v.member&&!v.member.user.bot)voiceSessions.set(v.id,now);
   }else voiceSessions.clear();
   if(c.invites.enabled&&!inviteBaseline){
    const generation=inviteGeneration;
    // Serialize initial baseline with join processing.
    inviteChain=inviteChain.then(async()=>{if(config().invites.enabled&&!inviteBaseline&&generation===inviteGeneration){const b=await fetchInvites(g);if(generation===inviteGeneration)inviteBaseline=b}}).catch(e=>report('invite baseline',e));
   }
   for(const row of all('SELECT * FROM expansion_rooms WHERE guild=?',guildId)){
    if(creating.has(row.owner))continue;
    let ch;try{ch=await g.channels.fetch(row.channel,{force:true})}catch(e){if(Number(e.code)===10003)run('DELETE FROM expansion_rooms WHERE guild=? AND channel=?',guildId,row.channel);continue}
    if(!ch||ch.type!==ChannelType.GuildVoice||ch.parentId!==row.parent||ch.name!==row.name){run('DELETE FROM expansion_rooms WHERE guild=? AND channel=?',guildId,row.channel);emptySince.delete(row.channel);continue}
    if(ch.members.size||[...g.voiceStates.cache.values()].some(v=>v.channelId===ch.id)){emptySince.delete(ch.id);continue}
    const since=emptySince.get(ch.id);if(since===undefined){emptySince.set(ch.id,now);continue}
    if(now-since<120000||!client.isReady()||!g.available)continue;
    // Only delete rooms created by this module, never the lobby or a manually repurposed room.
    if(ch.id===c.voice.lobby||ch.members.size||[...g.voiceStates.cache.values()].some(v=>v.channelId===ch.id))continue;
    try{await ch.delete('Escapers temporary room empty for two minutes');run('DELETE FROM expansion_rooms WHERE guild=? AND channel=?',guildId,row.channel);emptySince.delete(ch.id)}catch(e){report('room cleanup',e)}
   }
  }catch(e){report('tick',e)}finally{tickBusy=false}
 }
 const timer=setInterval(tick,60000).unref();
 return {actions,stop:()=>clearInterval(timer)};
}
