import {PermissionFlagsBits as P,ChannelType} from 'discord.js';
import {ensureFeatureTools,toolEnabled} from './core.mjs';
const id=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
const requireIt=(v,m)=>{if(!v)throw Error(m)};
const noPing={parse:[],repliedUser:false};
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const num=(v,min,max)=>typeof v==='string'&&/^\d+$/.test(v)&&Number(v)>=min&&Number(v)<=max;
const enabled=v=>v==='1';
const toggle=v=>requireIt(['0','1'].includes(v),'Choose enabled or disabled.');
const confirm=f=>requireIt(f.confirm==='CONFIRM','Type CONFIRM to continue.');
const blank={moderation:{enabled:false,words:[],action:'warn',threshold:3,raid:false,raidCount:8,channel:''},tickets:{enabled:false,channel:'',category:'',message:''},xp:{enabled:false,channel:'',role:'',rewardLevel:5},birthdays:{enabled:false,channel:''}};
const safe=v=>String(v??'').replace(/@/g,'@\u200b').replace(/([\\*_~|\x60<>\[\]()#])/g,'\\$1');
export function wordsFrom(s){
 requireIt(typeof s==='string'&&s.length<=1200,'Maximum 1200 characters.');
 const words=[...new Set(s.split(/\r?\n|,/).map(x=>x.trim().toLowerCase()).filter(Boolean))];
 requireIt(words.length<=50&&words.every(w=>w.length<=60&&!/[\x00-\x1f\x7f]/.test(w)),'Up to 50 words or phrases, 60 characters each.');
 return words;
}
export function matchesWord(content,words){
 const input=String(content).toLowerCase();
 return words.some(w=>{let p=input.indexOf(w);while(p>=0){const before=input[p-1]||'',after=input[p+w.length]||'';if(!/[\p{L}\p{N}_]/u.test(before)&&!/[\p{L}\p{N}_]/u.test(after))return true;p=input.indexOf(w,p+1)}return false});
}
export const xpLevel=x=>Math.floor(Math.sqrt(Math.max(0,x)/100));
export function scheduleTime(s,now=Date.now()){
 requireIt(typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s),'Choose date and time (UTC).');
 const n=Date.parse(s+':00Z');requireIt(Number.isFinite(n)&&new Date(n).toISOString().slice(0,16)===s&&n>=now+60000&&n<=now+366*86400000,'Schedule 1 minute to 366 days ahead in UTC.');return n;
}
export function readCommunity(db,guild){
 try{
 const row=db.prepare('SELECT value FROM community_config WHERE guild=?').get(guild),c=row?JSON.parse(row.value):blank;
 const all=(s,...a)=>db.prepare(s).all(...a),get=(s,...a)=>db.prepare(s).get(...a);
 return {config:c,levels:all('SELECT user,name,xp,messages FROM community_activity WHERE guild=? ORDER BY xp DESC,messages DESC,user LIMIT 30',guild),totals:get('SELECT COUNT(*) members,COALESCE(SUM(messages),0) messages,COALESCE(SUM(xp),0) xp FROM community_activity WHERE guild=?',guild),joins:all('SELECT day,joins,leaves FROM community_growth WHERE guild=? ORDER BY day DESC LIMIT 30',guild),warnings:all('SELECT user,reason,created FROM community_warnings WHERE guild=? ORDER BY created DESC LIMIT 30',guild),tickets:all('SELECT id,user,channel,status,created FROM community_tickets WHERE guild=? ORDER BY id DESC LIMIT 30',guild),scheduled:all('SELECT id,channel,title,due,repeat,status FROM community_schedule WHERE guild=? ORDER BY id DESC LIMIT 50',guild)};
 }catch{return {config:blank,levels:[],totals:{members:0,messages:0,xp:0},joins:[],warnings:[],tickets:[],scheduled:[],unavailable:true}}
}
export function createCommunity({db,guildId,client,freshAdmin,audit,log,refresh=()=>{}}){
 ensureFeatureTools(db);
 db.exec("CREATE TABLE IF NOT EXISTS community_config(guild TEXT PRIMARY KEY,value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS community_activity(guild TEXT,user TEXT,name TEXT,xp INTEGER DEFAULT 0,messages INTEGER DEFAULT 0,last_xp INTEGER DEFAULT 0,PRIMARY KEY(guild,user)); CREATE TABLE IF NOT EXISTS community_growth(guild TEXT,day TEXT,joins INTEGER DEFAULT 0,leaves INTEGER DEFAULT 0,PRIMARY KEY(guild,day)); CREATE TABLE IF NOT EXISTS community_warnings(id INTEGER PRIMARY KEY,guild TEXT,user TEXT,reason TEXT,created INTEGER); CREATE TABLE IF NOT EXISTS community_tickets(id INTEGER PRIMARY KEY,guild TEXT,user TEXT,channel TEXT,status TEXT,created INTEGER); CREATE UNIQUE INDEX IF NOT EXISTS community_open_ticket ON community_tickets(guild,user) WHERE status IN ('creating','open'); CREATE TABLE IF NOT EXISTS community_schedule(id INTEGER PRIMARY KEY,guild TEXT,channel TEXT,title TEXT,body TEXT,color TEXT,due INTEGER,repeat TEXT,status TEXT); CREATE TABLE IF NOT EXISTS community_birthdays(guild TEXT,user TEXT,day TEXT,last TEXT,PRIMARY KEY(guild,user));");
 // Never retry a send whose outcome is unknown following a process crash.
 db.prepare("UPDATE community_schedule SET status='uncertain' WHERE guild=? AND status='sending'").run(guildId);
 const get=(s,...a)=>db.prepare(s).get(...a),all=(s,...a)=>db.prepare(s).all(...a),run=(s,...a)=>db.prepare(s).run(...a);
 const cfg=()=>{const r=get('SELECT value FROM community_config WHERE guild=?',guildId);return r?JSON.parse(r.value):JSON.parse(JSON.stringify(blank))};
 const save=c=>run('INSERT INTO community_config VALUES(?,?) ON CONFLICT(guild) DO UPDATE SET value=excluded.value',guildId,JSON.stringify(c));
 const guild=()=>client.guilds.fetch({guild:guildId,force:true});
 async function channel(g,c,category=false){
  requireIt(id(c),'Choose a channel.');
  const ch=await g.channels.fetch(c,{force:true});
  requireIt(ch&&ch.guildId===guildId&&(category?ch.type===4:[0,5].includes(ch.type))&&ch.permissionsFor(client.user)?.has(category?[P.ViewChannel,P.ManageChannels,P.ManageRoles]:[P.ViewChannel,P.SendMessages,P.EmbedLinks,P.ReadMessageHistory]),'Escapers needs the required permissions in the selected channel.');return ch;
 }
 async function ordinaryRole(g,r){
  await g.roles.fetch();const role=g.roles.cache.get(r),me=await g.members.fetchMe({force:true});
  // Only basic, non-staff permissions may be granted automatically.
  const allowed=[6,9,10,11,12,14,15,16,18,20,21,25,26,31,32,35,36,37,38,39,42,45,46,47,49,50].reduce((n,b)=>n|(1n<<BigInt(b)),0n);
  requireIt(role&&role.id!==guildId&&!role.managed&&role.editable&&role.comparePositionTo(me.roles.highest)<0&&me.permissions.has(P.ManageRoles)&&(role.permissions.bitfield&~allowed)===0n,'Choose an ordinary role below Escapers.');
  const channels=await g.channels.fetch();requireIt(![...channels.values()].some(c=>{const o=c?.permissionOverwrites?.cache.get(r);return o&&(o.allow.bitfield&~allowed)!==0n}),'Reward role has a privileged channel override.');return role;
 }
 const payload=(title,body,color='#d5aa51')=>({embeds:[{title,description:body,color:parseInt(color.slice(1),16)}],allowedMentions:noPing});
 const bodyFields=f=>{requireIt(text(f.title,100)&&text(f.body,1800)&&/^#[a-fA-F0-9]{6}$/.test(f.color||''),'Enter a title, message and valid colour.');return [f.title.trim(),f.body.trim(),f.color]};
 const lock=new Set();
 async function locked(key,fn){requireIt(!lock.has(key),'Action already in progress.');lock.add(key);try{return await fn()}finally{lock.delete(key)}}
 const logErr=(where,e)=>log('Community '+where+':',e.code||e.name);
 async function quickCommunity(name,f,actor){
  const scopes={'community-moderation':['words','raid'],'community-xp':['xp','rewards']};
  const scope=scopes[name],permitted=['community-birthday','community-tickets'].includes(name)||scope?.includes(f.scope);
  requireIt(permitted&&['0','1'].includes(f.enabled)&&Object.keys(f).every(k=>['quick','enabled',...(scope?['scope']:[])].includes(k)),'Invalid feature switch.');
  const before=cfg(),next=JSON.parse(JSON.stringify(before)),on=f.enabled==='1';
  if(name==='community-moderation'){
   if(f.scope==='words'){if(on){requireIt(before.moderation.words.length,'Add blocked words first.');requireIt(before.moderation.action!=='timeout','Open moderation settings to enable automatic timeouts.');}next.moderation.enabled=on;}
   else{if(on)await channel(await guild(),before.moderation.channel);next.moderation.raid=on;}
  }else if(name==='community-xp'){
   if(f.scope==='xp'){
    if(on){const g=await guild();if(before.xp.channel)await channel(g,before.xp.channel);if(before.xp.role&&!before.xp.rewardsPaused)await ordinaryRole(g,before.xp.role);}
    next.xp.enabled=on;
   }else{
    if(on){requireIt(before.xp.enabled&&id(before.xp.role),'Enable XP and configure a reward role first.');await ordinaryRole(await guild(),before.xp.role);}
    next.xp.rewardsPaused=!on;
   }
  }else if(name==='community-birthday'){if(on)await channel(await guild(),before.birthdays.channel);next.birthdays.enabled=on;}
  else if(name==='community-tickets'){
   if(on){const g=await guild(),ch=await channel(g,before.tickets.channel);await channel(g,before.tickets.category,true);requireIt(id(before.tickets.message),'Publish the ticket panel first.');const m=await ch.messages.fetch({message:before.tickets.message,force:true});requireIt(m.author.id===client.user.id,'Ticket panel not owned by Escapers.');}
   next.tickets.enabled=on;
  }
  await freshAdmin(actor);requireIt(JSON.stringify(cfg())===JSON.stringify(before),'Settings changed. Refresh and try again.');save(next);
  return 'Feature status saved.';
 }
 const action=(name,fn)=>async(f,actor)=>{
  try{await freshAdmin(actor);let result;if(f.quick==='1')result=await quickCommunity(name,f,actor);else{confirm(f);result=await fn(f,actor);}audit(actor,name,result.slice(0,200));refresh();return result;}
  catch(e){logErr(name,e);return 'Not confirmed: '+String(e.message||'Unknown error').slice(0,240)}
 };
 const actions={};
 actions['community-moderation']=action('community-moderation',async(f,actor)=>{
  toggle(f.enabled);toggle(f.raid);requireIt(['warn','timeout'].includes(f.action)&&num(f.threshold,2,10)&&num(f.raidCount,3,30),'Choose a warning threshold (2–10) and raid threshold (3–30).');
  const g=await guild(),words=wordsFrom(f.words||'');if(f.enabled==='1')requireIt(words.length,'Add words or phrases first.');
  if(f.raid==='1'||f.channel)await channel(g,f.channel);
  await freshAdmin(actor);const c=cfg();c.moderation={enabled:enabled(f.enabled),words,action:f.action,threshold:Number(f.threshold),raid:enabled(f.raid),raidCount:Number(f.raidCount),channel:f.channel||''};save(c);return 'Moderation settings saved.';
 });
 actions['community-warn']=action('community-warn',async(f,actor)=>{
  requireIt(id(f.user)&&text(f.reason,300),'Choose a member and warning reason.');
  const g=await guild(),m=await g.members.fetch({user:f.user,force:true});requireIt(!m.user.bot&&m.manageable&&!m.permissions.has(P.Administrator),'Cannot warn a protected member.');
  await freshAdmin(actor);run('INSERT INTO community_warnings(guild,user,reason,created) VALUES(?,?,?,?)',guildId,f.user,f.reason.trim(),Date.now());try{await m.send({content:'Escapers warning: '+f.reason.trim(),allowedMentions:noPing})}catch{}return 'Warning recorded. DM delivery is not guaranteed.';
 });
 actions['community-xp']=action('community-xp',async(f,actor)=>{
  toggle(f.enabled);requireIt(num(f.rewardLevel,1,100),'Reward level must be 1–100.');const g=await guild();
  if(f.channel)await channel(g,f.channel);if(f.role)await ordinaryRole(g,f.role);
  await freshAdmin(actor);const c=cfg();c.xp={enabled:enabled(f.enabled),channel:f.channel||'',role:f.role||'',rewardLevel:Number(f.rewardLevel),rewardsPaused:c.xp.rewardsPaused===true};save(c);return 'XP and level settings saved.';
 });
 actions['community-birthday']=action('community-birthday',async(f,actor)=>{
  toggle(f.enabled);if(f.enabled==='1'||f.channel)await channel(await guild(),f.channel);
  await freshAdmin(actor);const c=cfg();c.birthdays={enabled:enabled(f.enabled),channel:f.channel||''};save(c);return 'Birthday settings saved.';
 });
 actions['community-tickets']=action('community-tickets',async(f,actor)=>{
  toggle(f.enabled);const old=cfg().tickets;if(f.enabled==='1'){const g=await guild();await channel(g,f.channel);await channel(g,f.category,true)}
  await freshAdmin(actor);const c=cfg();c.tickets={enabled:enabled(f.enabled),channel:f.channel||old.channel,category:f.category||old.category,message:f.channel===old.channel?old.message:''};save(c);return 'Ticket settings saved. Publish the panel when ready.';
 });
 actions['community-ticket-post']=action('community-ticket-post',async(f,actor)=>{
  const c=cfg();requireIt(c.tickets.enabled,'Enable tickets first.');const g=await guild(),ch=await channel(g,c.tickets.channel);await channel(g,c.tickets.category,true);await freshAdmin(actor);
  const p={...payload('Escapers support','Need help? Open a private ticket. Only you, the bot and Discord administrators can access it.'),components:[{type:1,components:[{type:2,style:1,label:'Open ticket',custom_id:'esccommunity:open'}]}]};
  let msg;if(c.tickets.message){try{msg=await ch.messages.fetch({message:c.tickets.message,force:true});requireIt(msg.author.id===client.user.id,'Stored message is not owned by Escapers.');await msg.edit(p)}catch(e){if(Number(e.code)!==10008)throw e;msg=null}}
  if(!msg)msg=await ch.send(p);c.tickets.message=msg.id;save(c);return 'Support ticket panel published.';
 });
 async function closeTicket(n,actor,g){
  await freshAdmin(actor);const t=get("SELECT * FROM community_tickets WHERE guild=? AND id=?",guildId,n);requireIt(t&&t.status==='open'&&id(t.channel),'Open ticket unavailable.');
  const ch=await g.channels.fetch(t.channel,{force:true});requireIt(ch?.topic==='escapers-support:'+guildId+':'+t.id+':'+t.user,'Ticket identity changed.');
  await freshAdmin(actor);await ch.permissionOverwrites.edit(t.user,{SendMessages:false,SendMessagesInThreads:false,CreatePublicThreads:false,CreatePrivateThreads:false},{reason:'Escapers support ticket closed'});run("UPDATE community_tickets SET status='closed' WHERE guild=? AND id=?",guildId,n);try{await ch.send({content:'Ticket closed. The applicant can still read the conversation.',allowedMentions:noPing})}catch{}refresh();return 'Ticket closed (read-only).';
 }
 actions['community-ticket-close']=action('community-ticket-close',async(f,actor)=>{requireIt(num(f.ticket,1,Number.MAX_SAFE_INTEGER),'Invalid ticket.');return closeTicket(Number(f.ticket),actor,await guild())});
 actions['community-embed']=action('community-embed',async(f,actor)=>{
  const [title,body,color]=bodyFields(f),ch=await channel(await guild(),f.channel);await freshAdmin(actor);requireIt(toolEnabled(db,guildId,'messages'),'Messages & polls are paused in the Feature library.');const m=await ch.send(payload(title,body,color));return 'Embed published. Message ID '+m.id;
 });
 actions['community-poll']=action('community-poll',async(f,actor)=>{
  requireIt(text(f.title,100)&&typeof f.options==='string'&&f.options.length<=500,'Enter a question and options.');
  const opts=f.options.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);requireIt(opts.length>=2&&opts.length<=5&&opts.every(s=>s.length<=80)&&new Set(opts).size===opts.length,'Enter 2–5 distinct options, one per line.');
  const ch=await channel(await guild(),f.channel);requireIt(ch.permissionsFor(client.user)?.has(P.AddReactions),'Escapers needs Add Reactions.');await freshAdmin(actor);
  requireIt(toolEnabled(db,guildId,'messages'),'Messages & polls are paused in the Feature library.');const emojis=['1️⃣','2️⃣','3️⃣','4️⃣','5️⃣'];const m=await ch.send(payload(f.title,opts.map((s,i)=>emojis[i]+' '+safe(s)).join('\n')+'\n\nReact to vote. Multiple reactions are possible.'));
  try{for(let i=0;i<opts.length;i++)await m.react(emojis[i]);return 'Reaction poll published.'}catch{return 'Poll posted, but some reactions could not be added. Check Discord.'}
 });
 actions['community-schedule']=action('community-schedule',async(f,actor)=>{
  const [title,body,color]=bodyFields(f),due=scheduleTime(f.due);requireIt(['once','daily','weekly'].includes(f.repeat),'Choose a repeat schedule.');
  await channel(await guild(),f.channel);requireIt(get("SELECT COUNT(*) n FROM community_schedule WHERE guild=? AND status IN ('queued','sending')",guildId).n<30,'Maximum 30 active announcements.');
  await freshAdmin(actor);requireIt(toolEnabled(db,guildId,'messages'),'Messages & polls are paused in the Feature library.');run("INSERT INTO community_schedule(guild,channel,title,body,color,due,repeat,status) VALUES(?,?,?,?,?,?,?,'queued')",guildId,f.channel,title,body,color,due,f.repeat);return 'Announcement scheduled (UTC).';
 });
 actions['community-schedule-cancel']=action('community-schedule-cancel',async(f,actor)=>{
  requireIt(num(f.job,1,Number.MAX_SAFE_INTEGER),'Invalid schedule.');await freshAdmin(actor);requireIt(run("UPDATE community_schedule SET status='cancelled' WHERE guild=? AND id=? AND status='queued'",guildId,Number(f.job)).changes===1,'Only queued announcements can be cancelled.');return 'Announcement cancelled.';
 });
 const commands=new Map(),joinTimes=[];let raidLast=0;
 const recent=(m)=>{const now=Date.now(),k=m.author.id;if(now-(commands.get(k)||0)<5000)return false;commands.set(k,now);if(commands.size>3000)for(const [id,t] of commands)if(now-t>60000)commands.delete(id);return true};
 const reply=(m,content)=>m.reply({content,allowedMentions:noPing}).catch(()=>{});
 client.on('messageCreate',async m=>{
  try{
   if(m.guildId!==guildId||m.author.bot||m.webhookId||!m.member)return;
   const c=cfg(),now=Date.now(),mod=c.moderation,staff=m.member.permissions.has(P.Administrator)||m.member.permissions.has(P.ManageMessages)||m.member.permissions.has(P.ModerateMembers);
   if(mod.enabled&&!staff&&m.member.manageable&&matchesWord(m.content,mod.words)){
    // Record a warning without retaining the original message content.
    run('INSERT INTO community_warnings(guild,user,reason,created) VALUES(?,?,?,?)',guildId,m.author.id,'Configured word filter',now);
    if(m.deletable)try{await m.delete()}catch(e){logErr('delete',e)}
    const n=get('SELECT COUNT(*) n FROM community_warnings WHERE guild=? AND user=? AND created>?',guildId,m.author.id,now-86400000).n;
    if(mod.action==='timeout'&&n>=mod.threshold&&m.member.moderatable)try{await m.member.timeout(60000,'Escapers warning threshold')}catch(e){logErr('timeout',e)}
    try{await m.channel.send({content:'A message was flagged by the server word filter. Please follow the server rules.',allowedMentions:noPing})}catch{}
    if(mod.channel)try{const ch=await channel(m.guild,mod.channel);await ch.send(payload('Moderation warning','Member ID: '+m.author.id+'\nWarnings in past 24 hours: '+n));}catch(e){logErr('alert',e)}
    return;
   }
   const content=String(m.content||'').trim(),low=content.toLowerCase();
   if(low==='!escrank'||low==='!esctop'||low.startsWith('!escbirthday ')){
    if(!recent(m))return;
    if(low==='!escrank'&&c.xp.enabled){const r=get('SELECT xp FROM community_activity WHERE guild=? AND user=?',guildId,m.author.id);return reply(m,'Level '+xpLevel(r?.xp||0)+' · '+(r?.xp||0)+' XP')}
    if(low==='!esctop'&&c.xp.enabled){const rows=all('SELECT name,xp FROM community_activity WHERE guild=? AND xp>0 ORDER BY xp DESC,user LIMIT 10',guildId);return reply(m,rows.map((r,i)=>(i+1)+'. '+safe(r.name)+' — Level '+xpLevel(r.xp)+' ('+r.xp+' XP)').join('\n')||'No XP recorded yet.')}
    if(low==='!escbirthday off'){run('DELETE FROM community_birthdays WHERE guild=? AND user=?',guildId,m.author.id);return reply(m,'Birthday removed.')}
    if(low.startsWith('!escbirthday ')&&c.birthdays.enabled){const day=content.slice(13).trim(),stamp=Date.parse('2000-'+day+'T00:00:00Z');if(!/^\d{2}-\d{2}$/.test(day)||!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(5,10)!==day)return reply(m,'Use !escbirthday MM-DD, for example 12-25.');run("INSERT INTO community_birthdays VALUES(?,?,?,'') ON CONFLICT(guild,user) DO UPDATE SET day=excluded.day,last=''",guildId,m.author.id,day);return reply(m,'Birthday announcement opted in. Use !escbirthday off to remove it.')}
    return;
   }
   if(!c.xp.enabled||content.startsWith('!'))return;
   const old=get('SELECT xp,last_xp FROM community_activity WHERE guild=? AND user=?',guildId,m.author.id),earn=now-(old?.last_xp||0)>=60000&&content.length>=3;
   const name=String(m.member.displayName||m.author.username).slice(0,80),gain=earn?15:0;
   run('INSERT INTO community_activity VALUES(?,?,?,?,1,?) ON CONFLICT(guild,user) DO UPDATE SET name=excluded.name,xp=xp+excluded.xp,messages=messages+1,last_xp=CASE WHEN excluded.xp>0 THEN excluded.last_xp ELSE last_xp END',guildId,m.author.id,name,gain,earn?now:0);
   const previous=xpLevel(old?.xp||0),next=xpLevel((old?.xp||0)+gain);
   if(next>previous&&c.xp.channel){try{await (await channel(m.guild,c.xp.channel)).send(payload('Level up!',safe(name)+' reached level '+next+'.'))}catch(e){logErr('level announce',e)}}
   if(earn&&!c.xp.rewardsPaused&&c.xp.role&&next>=c.xp.rewardLevel&&!m.member.roles.cache.has(c.xp.role)&&m.member.manageable&&!staff&&now-(old?.last_xp||0)>=60000){
    try{const role=await ordinaryRole(m.guild,c.xp.role);const fresh=cfg().xp;const member=await m.guild.members.fetch({user:m.author.id,force:true});if(fresh.enabled&&!fresh.rewardsPaused&&fresh.role===role.id&&next>=fresh.rewardLevel&&member.manageable&&!member.permissions.has(P.Administrator))await member.roles.add(role,'Escapers level reward')}catch(e){logErr('level reward',e)}
   }
  }catch(e){logErr('message',e)}
 });
 function growth(kind){if(!toolEnabled(db,guildId,'stats'))return;const day=new Date().toISOString().slice(0,10);run('INSERT INTO community_growth VALUES(?,?,?,?) ON CONFLICT(guild,day) DO UPDATE SET joins=joins+excluded.joins,leaves=leaves+excluded.leaves',guildId,day,kind==='join'?1:0,kind==='leave'?1:0)}
 client.on('guildMemberAdd',async m=>{
  try{if(m.guild.id!==guildId||m.user.bot)return;growth('join');const mod=cfg().moderation,now=Date.now();joinTimes.push(now);while(joinTimes.length&&joinTimes[0]<now-60000)joinTimes.shift();if(mod.raid&&joinTimes.length>=mod.raidCount&&now-raidLast>300000){raidLast=now;await (await channel(m.guild,mod.channel)).send(payload('Possible raid / join surge',joinTimes.length+' human accounts joined within 60 seconds. Review manually. No automatic bans or lockdowns.'));}}catch(e){logErr('join',e)}
 });
 client.on('guildMemberRemove',m=>{try{if(m.guild.id===guildId&&!m.user.bot)growth('leave')}catch(e){logErr('leave',e)}});
 async function handle(i){
  if(!i.isButton()||i.guildId!==guildId||!i.guild)return;
  await i.deferReply({flags:64});
  try{
   if(i.customId==='esccommunity:open'){
    const c=cfg().tickets;requireIt(c.enabled&&i.channelId===c.channel&&i.message.id===c.message&&i.message.author.id===client.user.id,'Use the current support panel.');
    const link=await locked('ticket:'+i.user.id,async()=>{
     const g=i.guild;await channel(g,c.category,true);const member=await g.members.fetch({user:i.user.id,force:true});requireIt(!member.user.bot,'Bots cannot open tickets.');
     let t=get("SELECT * FROM community_tickets WHERE guild=? AND user=? AND status IN ('open','creating')",guildId,i.user.id);
     if(!t){run("INSERT INTO community_tickets(guild,user,channel,status,created) VALUES(?,?,'','creating',?)",guildId,i.user.id,Date.now());t=get("SELECT * FROM community_tickets WHERE guild=? AND user=? AND status='creating'",guildId,i.user.id)}
     const tag='escapers-support:'+guildId+':'+t.id+':'+i.user.id,allCh=await g.channels.fetch();
     let ch=[...allCh.values()].find(x=>x?.type===0&&x.topic===tag);
     if(ch){const o=ch.permissionOverwrites.cache;requireIt(o.get(guildId)?.deny.has(P.ViewChannel)&&o.get(i.user.id)?.allow.has(P.ViewChannel)&&[...o.keys()].every(k=>[guildId,client.user.id,i.user.id].includes(k)),'Ticket permissions changed. Ask an administrator.')}
     else{
      requireIt(t.status==='creating','Existing ticket missing. Ask an administrator.');const fresh=cfg().tickets;requireIt(fresh.enabled&&fresh.category===c.category&&fresh.message===c.message,'Ticket settings changed. Try again.');
      const rw=[P.ViewChannel,P.SendMessages,P.ReadMessageHistory];ch=await g.channels.create({name:'support-'+t.id,type:ChannelType.GuildText,parent:c.category,topic:tag,permissionOverwrites:[{id:guildId,type:0,deny:[P.ViewChannel]},{id:client.user.id,type:1,allow:[...rw,P.ManageChannels,P.ManageRoles,P.EmbedLinks]},{id:i.user.id,type:1,allow:rw,deny:[P.CreatePublicThreads,P.CreatePrivateThreads,P.SendMessagesInThreads]}],reason:'Escapers private support ticket'});
     }
     run("UPDATE community_tickets SET channel=?,status='open' WHERE guild=? AND id=?",ch.id,guildId,t.id);refresh();
     if(t.status==='creating')try{await ch.send({...payload('Support ticket #'+t.id,'Describe your issue here. An administrator will assist you.'),components:[{type:1,components:[{type:2,style:4,label:'Close ticket (admin)',custom_id:'esccommunity:close:'+t.id}]}]})}catch(e){logErr('ticket message',e)}
     return '<#'+ch.id+'>';
    });return i.editReply({content:'Your private ticket: '+link,allowedMentions:noPing});
   }
   if(/^esccommunity:close:\d+$/.test(i.customId)){const n=Number(i.customId.split(':')[2]);const t=get('SELECT channel FROM community_tickets WHERE guild=? AND id=?',guildId,n);requireIt(t?.channel===i.channelId,'Wrong ticket.');return i.editReply({content:await closeTicket(n,i,i.guild),allowedMentions:noPing})}
   throw Error('Unknown community action.');
  }catch(e){logErr('interaction',e);await i.editReply({content:'Unable to complete: '+String(e.message||'Unknown error').slice(0,180),allowedMentions:noPing})}
 }
 let tickBusy=false;
 async function tick(){
  if(tickBusy||!client.isReady())return;tickBusy=true;
  try{
   const now=Date.now();if(!cfg().birthdays.enabled&&!get("SELECT 1 FROM community_schedule WHERE guild=? AND status='queued' AND due<=? LIMIT 1",guildId,now))return;
   const g=await guild();
   for(const job of all("SELECT * FROM community_schedule WHERE guild=? AND status='queued' AND due<=? ORDER BY due LIMIT 5",guildId,now)){
    if(run("UPDATE community_schedule SET status='sending' WHERE guild=? AND id=? AND status='queued'",guildId,job.id).changes!==1)continue;
    try{await (await channel(g,job.channel)).send(payload(job.title,job.body,job.color));if(job.repeat==='once')run("UPDATE community_schedule SET status='sent' WHERE guild=? AND id=?",guildId,job.id);else{const period=job.repeat==='daily'?86400000:604800000,next=job.due+(Math.floor((now-job.due)/period)+1)*period;run("UPDATE community_schedule SET status='queued',due=? WHERE guild=? AND id=?",next,guildId,job.id)}}catch(e){run("UPDATE community_schedule SET status='uncertain' WHERE guild=? AND id=?",guildId,job.id);logErr('scheduled send',e)}
   }
   const c=cfg().birthdays,date=new Date(now).toISOString().slice(0,10);
   if(c.enabled){for(const r of all("SELECT user FROM community_birthdays WHERE guild=? AND day=? AND last<>? LIMIT 20",guildId,date.slice(5),date)){
    try{const m=await g.members.fetch({user:r.user,force:true});if(!cfg().birthdays.enabled)break;run('UPDATE community_birthdays SET last=? WHERE guild=? AND user=?',date,guildId,r.user);await (await channel(g,c.channel)).send(payload('Happy birthday!',safe(m.displayName)+' — have a great day!'))}catch(e){if(Number(e.code)===10007)run('DELETE FROM community_birthdays WHERE guild=? AND user=?',guildId,r.user);logErr('birthday',e)}
   }}
  }catch(e){logErr('scheduler',e)}finally{tickBusy=false}
 }
 const timer=setInterval(tick,60000).unref();
 return {actions,handle,stop:()=>clearInterval(timer)};
}
