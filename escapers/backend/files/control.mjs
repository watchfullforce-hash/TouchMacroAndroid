import http from 'node:http';
import fs from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
const socket='/run/escapers-server-actions/control.sock';
const api='https://discord.com/api/v10';
const id=x=>typeof x==='string'&&/^\d{17,20}$/.test(x);
class Refused extends Error {}
const requireIt=(v,msg)=>{if(!v)throw new Refused(msg)};
const permission=(bits,n)=>(bits&8n)!==0n||(bits&(1n<<BigInt(n)))!==0n;
const elevated=[1,2,3,4,5,7,13,17,19,22,23,24,27,28,29,30,33,34,40,41,43,44,48,51,52];
const sensitive=bits=>elevated.some(n=>(bits&(1n<<BigInt(n)))!==0n);
const clean=(v,min,max)=>typeof v==='string'&&v.length>=min&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const ordinaryBits=["6","9","10","11","14","15","16","18","20","21","25","26","31","35","36","37","38","42"];
const actions={
 'nickname':{fields:['member','nickname'],permission:27},
 'role-add':{fields:['member','role'],permission:28},
 'role-remove':{fields:['member','role'],permission:28},
 'role-create':{fields:['name','color'],permission:28},
 'role-rename':{fields:['role','name'],permission:28},
 'role-edit':{fields:['role','name','color','hoist','mentionable'],permission:28},
 'role-delete':{fields:['role'],permission:28,confirm:true},
 'role-permission':{fields:['role','bit','enabled'],permission:28,confirm:true},
 'channel-create':{fields:['name','type','parent'],permission:4},
 'channel-rename':{fields:['channel','name'],permission:4},
 'channel-edit':{fields:['channel','name','topic','slowmode','nsfw'],permission:4},
 'channel-move':{fields:['channel','parent'],permission:4,confirm:true},
 'channel-position':{fields:['channel','position'],permission:4,confirm:true},
 'voice-edit':{fields:['channel','name','limit'],permission:4},
 'timeout':{fields:['member','minutes'],permission:40,confirm:true},
 'timeout-clear':{fields:['member'],permission:40},
 'kick':{fields:['member'],permission:1,confirm:true},
 'ban':{fields:['member'],permission:2,confirm:true},
 'unban':{fields:['member'],permission:2,confirm:true}
};
export async function execute({action,fields,actor,owner,guild,call,now=Date.now()}){
 requireIt(id(actor)&&id(owner)&&id(guild)&&actor===owner,'Configured server owner required.');
 requireIt(Object.hasOwn(actions,action),'Unknown action.');
 requireIt(fields&&typeof fields==='object'&&!Array.isArray(fields),'Invalid fields.');
 const spec=actions[action], expected=[...spec.fields,...(spec.confirm?['confirm']:[])];
 requireIt(Object.keys(fields).length===expected.length&&expected.every(k=>Object.hasOwn(fields,k)&&typeof fields[k]==='string'),'Invalid fields.');
 if(spec.confirm)requireIt(fields.confirm==='CONFIRM','Type CONFIRM to approve this action.');
 const g='/guilds/'+guild;
 const [server,me,roles]=await Promise.all([call(g),call('/users/@me'),call(g+'/roles')]);
 requireIt(server.id===guild&&server.owner_id===owner&&id(me.id)&&Array.isArray(roles),'Server identity or ownership could not be verified.');
 const own=await call(g+'/members/'+me.id),byId=new Map(roles.map(r=>[r.id,r]));
 const everyone=byId.get(guild);
 requireIt(everyone&&Array.isArray(own.roles),'Bot permissions unavailable.');
 function roleList(member){return [everyone,...member.roles.map(r=>byId.get(r)).filter(Boolean)]}
 function bits(member){return roleList(member).reduce((a,r)=>a|BigInt(r.permissions),0n)}
 function top(member){return Math.max(0,...roleList(member).map(r=>Number(r.position)))}
 const botTop=top(own);
 requireIt(permission(bits(own),spec.permission),'The bot is missing the required Discord permission.');
 const reason='Escapers website owner '+actor+' | '+action;
 const editRole=roleId=>{
  requireIt(id(roleId)&&roleId!==guild,'Select a valid non-default role.');
  const role=byId.get(roleId);
  requireIt(role&&!role.managed&&Number.isFinite(role.position)&&role.position<botTop,'Role is managed or not strictly below the bot.');
  requireIt(!sensitive(BigInt(role.permissions)),'Privileged roles must be managed directly in Discord.');
  return role;
 };
 let target=null;
 if(Object.hasOwn(fields,'member')){
  requireIt(id(fields.member)&&fields.member!==owner&&fields.member!==me.id,'Protected or invalid member.');
  if(action!=='unban'){
   target=await call(g+'/members/'+fields.member);
   requireIt(target.user?.id===fields.member&&!target.user.bot&&Array.isArray(target.roles),'Only current human members are supported.');
   requireIt(top(target)<botTop&&!sensitive(bits(target)),'Protected member or role hierarchy restriction.');
  }
 }
 const memberPath=g+'/members/'+fields.member;
 switch(action){
 case 'nickname':
  requireIt(clean(fields.nickname,0,32),'Nickname must be 0–32 characters.');
  await call(memberPath,'PATCH',{nick:fields.nickname||null},reason);break;
 case 'role-add':case 'role-remove':
  editRole(fields.role);
  await call(memberPath+'/roles/'+fields.role,action==='role-add'?'PUT':'DELETE',undefined,reason);break;
 case 'role-create':
  requireIt(clean(fields.name.trim(),1,100)&&/^#[0-9a-fA-F]{6}$/.test(fields.color),'Enter a valid role name and colour.');
  await call(g+'/roles','POST',{name:fields.name.trim(),color:parseInt(fields.color.slice(1),16),permissions:'0',mentionable:false,hoist:false},reason);break;
 case 'role-rename':
  editRole(fields.role);
  requireIt(clean(fields.name.trim(),1,100),'Enter a valid role name.');
  await call(g+'/roles/'+fields.role,'PATCH',{name:fields.name.trim()},reason);break;
 case 'role-edit':
  editRole(fields.role);
  requireIt(clean(fields.name.trim(),1,100)&&/^#[0-9a-fA-F]{6}$/.test(fields.color)&&['0','1'].includes(fields.hoist)&&['0','1'].includes(fields.mentionable),'Invalid role appearance.');
  await call(g+'/roles/'+fields.role,'PATCH',{name:fields.name.trim(),color:parseInt(fields.color.slice(1),16),hoist:fields.hoist==='1',mentionable:fields.mentionable==='1'},reason);break;
 case 'role-permission':{
  const role=editRole(fields.role);
  requireIt(ordinaryBits.includes(fields.bit)&&['0','1'].includes(fields.enabled),'Only listed ordinary permissions are editable.');
  const bit=BigInt(fields.bit),before=BigInt(role.permissions);
  requireIt(fields.enabled==='0'||permission(bits(own),Number(bit)),'The bot does not have this permission.');
  const next=fields.enabled==='1'?before|(1n<<bit):before&~(1n<<bit);
  requireIt(!sensitive(next),'Privileged permissions are protected.');
  await call(g+'/roles/'+fields.role,'PATCH',{permissions:String(next)},reason);break;
 }
 case 'role-delete':{
  editRole(fields.role);
  const channels=await call(g+'/channels');
  requireIt(Array.isArray(channels)&&!channels.some(c=>(c.permission_overwrites||[]).some(o=>o.id===fields.role)),'Role is used in channel permissions. Manage directly in Discord.');
  let after='',complete=false;
  for(let i=0;i<5;i++){
    const batch=await call(g+'/members?limit=1000'+(after?'&after='+after:''));
    requireIt(Array.isArray(batch)&&batch.length<=1000,'Unable to verify role membership.');
    requireIt(!batch.some(m=>Array.isArray(m.roles)&&m.roles.includes(fields.role)),'Remove this role from all members before deleting it.');
    if(batch.length<1000){complete=true;break}
    const next=batch.at(-1)?.user?.id;
    requireIt(id(next)&&next!==after,'Unable to verify role membership.');after=next;
  }
  requireIt(complete,'Member list too large to safely delete this role here.');
  await call(g+'/roles/'+fields.role,'DELETE',undefined,reason);break;
 }
 case 'channel-create':{
  requireIt(clean(fields.name.trim(),1,100)&&['0','2','4'].includes(fields.type),'Select a valid channel name and type.');
  const body={name:fields.name.trim(),type:Number(fields.type)};
  if(fields.parent){requireIt(fields.type!=='4'&&id(fields.parent),'Invalid parent category.');const c=await call('/channels/'+fields.parent);requireIt(c.guild_id===guild&&c.type===4,'Category must belong to the configured server.');body.parent_id=fields.parent}
  await call(g+'/channels','POST',body,reason);break;
 }
 case 'channel-rename':{
  requireIt(id(fields.channel)&&clean(fields.name.trim(),1,100),'Enter a valid channel ID and name.');
  const c=await call('/channels/'+fields.channel);
  requireIt(c.guild_id===guild&&[0,2,4,5,13,15,16].includes(c.type),'Channel must belong to this server and not be a thread.');
  await call('/channels/'+fields.channel,'PATCH',{name:fields.name.trim()},reason);break;
 }
 case 'channel-edit':{
  requireIt(id(fields.channel)&&clean(fields.name.trim(),1,100)&&typeof fields.topic==='string'&&fields.topic.length<=1024&&/^\d{1,5}$/.test(fields.slowmode)&&Number(fields.slowmode)<=21600&&['0','1'].includes(fields.nsfw),'Invalid channel settings.');
  const c=await call('/channels/'+fields.channel);
  requireIt(c.guild_id===guild&&c.type===0,'These settings are supported for text channels only.');
  await call('/channels/'+fields.channel,'PATCH',{name:fields.name.trim(),topic:fields.topic||null,rate_limit_per_user:Number(fields.slowmode),nsfw:fields.nsfw==='1'},reason);break;
 }
 case 'channel-move':{
  requireIt(id(fields.channel)&&(fields.parent===''||id(fields.parent)),'Invalid channel or category.');
  const c=await call('/channels/'+fields.channel);
  requireIt(c.guild_id===guild&&[0,2].includes(c.type),'Only text and voice channels in this server can be moved.');
  if(fields.parent){const parent=await call('/channels/'+fields.parent);requireIt(parent.guild_id===guild&&parent.type===4,'Destination category must belong to this server.');}
  await call(g+'/channels','PATCH',[{id:c.id,parent_id:fields.parent||null,lock_permissions:false}],reason);break;
 }
 case 'channel-position':{
  requireIt(id(fields.channel)&&/^\d{1,3}$/.test(fields.position)&&Number(fields.position)<=499,'Choose a position from 0 to 499.');
  const c=await call('/channels/'+fields.channel);
  requireIt(c.guild_id===guild&&[0,2,4].includes(c.type),'Only text, voice and category channels in this server are supported.');
  await call(g+'/channels','PATCH',[{id:c.id,position:Number(fields.position)}],reason);break;
 }
 case 'voice-edit':{
  requireIt(id(fields.channel)&&clean(fields.name.trim(),1,100)&&/^\d{1,2}$/.test(fields.limit)&&Number(fields.limit)<=99,'Invalid voice channel settings.');
  const c=await call('/channels/'+fields.channel);
  requireIt(c.guild_id===guild&&c.type===2,'Voice channel must belong to this server.');
  await call('/channels/'+fields.channel,'PATCH',{name:fields.name.trim(),user_limit:Number(fields.limit)},reason);break;
 }
 case 'timeout':
  requireIt(['5','10','30','60','1440','10080'].includes(fields.minutes),'Choose a supported timeout duration.');
  await call(memberPath,'PATCH',{communication_disabled_until:new Date(now+Number(fields.minutes)*60000).toISOString()},reason);break;
 case 'timeout-clear':
  await call(memberPath,'PATCH',{communication_disabled_until:null},reason);break;
 case 'kick':
  await call(memberPath,'DELETE',undefined,reason);break;
 case 'ban':
  await call(g+'/bans/'+fields.member,'PUT',{delete_message_seconds:0},reason);break;
 case 'unban':
  await call(g+'/bans/'+fields.member,'DELETE',undefined,reason);break;
 }
 return 'Discord confirmed '+action+'. Inventory refreshes every five minutes.';
}
function requestFactory(token){
 return async(path,method='GET',body,reason)=>{
  const headers={Authorization:'Bot '+token};
  if(body!==undefined)headers['Content-Type']='application/json';
  if(reason)headers['X-Audit-Log-Reason']=encodeURIComponent(reason);
  const r=await fetch(api+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(9000),redirect:'error'});
  if(!r.ok)throw new Refused('Discord rejected the request (HTTP '+r.status+'). Check permissions and current server state.');
  return r.status===204?null:r.json();
 };
}

const bingoCatalog=[["Bandos chestplate","General Graardor"],["Bandos tassets","General Graardor"],["Bandos boots","General Graardor"],["Bandos hilt","General Graardor"],["Zamorakian spear","K'ril Tsutsaroth"],["Zamorak hilt","K'ril Tsutsaroth"],["Armadyl helmet","Kree'arra"],["Armadyl chestplate","Kree'arra"],["Armadyl chainskirt","Kree'arra"],["Saradomin hilt","Commander Zilyana"],["Armadyl crossbow","Commander Zilyana"],["Berserker ring","Dagannoth Rex"],["Warrior ring","Dagannoth Rex"],["Archers ring","Dagannoth Supreme"],["Seers ring","Dagannoth Prime"],["Ring of the gods","Calvar'ion / Vet'ion"],["Treasonous ring","Spindel / Venenatis"],["Tyrannical ring","Artio / Callisto"],["Voidwaker blade","Calvar'ion / Vet'ion"],["Voidwaker gem","Spindel / Venenatis"],["Voidwaker hilt","Artio / Callisto"],["Dragon pickaxe","Wilderness bosses / KQ"],["Tanzanite fang","Zulrah"],["Magic fang","Zulrah"],["Serpentine visage","Zulrah"],["Uncut onyx","Zulrah"],["Dragonbone necklace","Vorkath"],["Draconic visage","Dragon bosses"],["Skeletal visage","Vorkath"],["Primordial crystal","Cerberus"],["Pegasian crystal","Cerberus"],["Eternal crystal","Cerberus"],["Smouldering stone","Cerberus"],["Abyssal whip","Abyssal demons"],["Abyssal dagger","Abyssal Sire / demons"],["Occult necklace","Smoke devils"],["Kraken tentacle","Kraken"],["Dragon harpoon","Tempoross / Wyrms"],["Dragon axe","Dagannoth Kings / Wintertodt"],["Tome of fire (empty)","Wintertodt"],["Tome of water (empty)","Tempoross"],["Black tourmaline core","Grotesque Guardians"],["Granite hammer","Grotesque Guardians"],["Dharok's greataxe","Barrows"],["Guthan's warspear","Barrows"],["Ahrim's robetop","Barrows"],["Karil's leathertop","Barrows"],["Verac's flail","Barrows"],["Torag's platebody","Barrows"],["Lightbearer","Tombs of Amascut"],["Osmumten's fang","Tombs of Amascut"],["Dragon warhammer","Lizardman shamans"],["Dragon boots","Spiritual mages"],["Zenyte shard","Demonic gorillas"],["Basilisk jaw","Basilisk knights"],["Crystal armour seed","Gauntlet"]];
const bingoColors=['#d5aa51','#65a6e8','#76bc88','#c88bd8'];
const bingoId=v=>typeof v==='string'&&/^[a-f0-9]{24}$/.test(v);
const bText=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n&&!/[\x00-\x1f\x7f]/.test(v);
const bInt=(v,min,max)=>typeof v==='string'&&/^\d{1,4}$/.test(v)&&Number(v)>=min&&Number(v)<=max;
function bRandom(size,points,rand=Math.random){
 const items=bingoCatalog.map(([name,source])=>({name,source,points}));
 for(let i=items.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[items[i],items[j]]=[items[j],items[i]]}
 return items.slice(0,size*size);
}
function bTeam(e,actor){return e.teams.findIndex(t=>t.members.some(m=>m.id===actor))}
function bScores(e){
 return e.teams.map((t,i)=>{
  const claims=e.claims[i],members=t.members.map(m=>({...m,points:claims.reduce((sum,c,j)=>sum+(c?.member===m.id?e.tiles[j].points:0),0),drops:claims.filter(c=>c?.member===m.id).length})).sort((a,b)=>b.points-a.points||a.name.localeCompare(b.name));
  return {name:t.name,color:t.color,index:i,members,points:members.reduce((s,m)=>s+m.points,0),completed:claims.filter(Boolean).length};
 }).sort((a,b)=>b.points-a.points||b.completed-a.completed||a.index-b.index)
}
function bingoApply({state,action,f,actor,owner,member,randomId,rand=Math.random,now=Date.now()}){
 const manage=actor===owner;
 const onlyOwner=()=>requireIt(manage,'Only the configured server owner can manage bingo.');
 const draft=e=>requireIt(e.status==='draft','Board and team settings are locked after publishing.');
 if(action==='bingo-list')return {data:{events:state.events.filter(e=>manage||e.status!=='draft'&&bTeam(e,actor)>=0).map(e=>({id:e.id,title:e.title,status:e.status,size:e.size,teams:e.teams.length,created:e.created})),owner:manage}};
 if(action==='bingo-create'){
  onlyOwner();requireIt(state.events.length<12,'Maximum 12 boards. Delete an unused draft first.');
  requireIt(bText(f.title,80)&&['3','4','5'].includes(f.size)&&['2','3','4'].includes(f.teams)&&bInt(f.points,1,100),'Choose a name, board size, team count and default points.');
  const size=Number(f.size),teams=Array.from({length:Number(f.teams)},(_,i)=>({name:'Team '+(i+1),color:bingoColors[i],members:[]}));
  const e={id:randomId(),title:f.title.trim(),size,teams,tiles:bRandom(size,Number(f.points),rand),claims:teams.map(()=>Array(size*size).fill(null)),status:'draft',created:now};
  state.events.push(e);return {changed:true,event:e.id,message:'Draft created.'};
 }
 requireIt(bingoId(f.event),'Invalid bingo event.');
 const e=state.events.find(x=>x.id===f.event);requireIt(e,'Bingo event unavailable.');
 requireIt(manage||e.status!=='draft'&&bTeam(e,actor)>=0,'Only assigned participants can open this board.');
 if(action==='bingo-view')return {data:{event:e,standings:bScores(e),myTeam:bTeam(e,actor),owner:manage,actor}};
 if(action==='bingo-claim'||action==='bingo-undo'){
  requireIt(e.status==='live','This bingo is not accepting claims.');
  requireIt(bInt(f.tile,0,e.tiles.length-1),'Invalid tile.');
  const t=bTeam(e,actor),j=Number(f.tile);requireIt(t>=0,'You are not assigned to a team.');
  const old=e.claims[t][j];
  if(action==='bingo-claim'){requireIt(!old,'Your team already completed this tile.');e.claims[t][j]={member:actor,at:now};}
  else{requireIt(old?.member===actor,'Only the claimant can undo their own drop.');e.claims[t][j]=null;}
  return {changed:true,event:e.id,message:action==='bingo-claim'?'Drop recorded. Points updated.':'Drop removed. Points updated.'};
 }
 onlyOwner();
 switch(action){
 case 'bingo-random':
  draft(e);requireIt(bInt(f.points,1,100),'Points must be 1–100.');e.tiles=bRandom(e.size,Number(f.points),rand);break;
 case 'bingo-tile':{
  draft(e);requireIt(bInt(f.tile,0,e.tiles.length-1)&&bInt(f.points,1,100),'Invalid tile or points.');
  const name=String(f.item||'').trim();const item=bingoCatalog.find(x=>x[0]===name);
  requireIt(item,'Choose an item from the catalogue.');const j=Number(f.tile);
  requireIt(!e.tiles.some((x,i)=>i!==j&&x.name===name),'That item is already on this board.');
  e.tiles[j]={name:item[0],source:item[1],points:Number(f.points)};break;
 }
 case 'bingo-team':{
  draft(e);requireIt(bInt(f.team,0,e.teams.length-1)&&bText(f.name,32),'Invalid team name.');
  const i=Number(f.team);requireIt(!e.teams.some((t,j)=>j!==i&&t.name.toLowerCase()===f.name.trim().toLowerCase()),'Team names must be distinct.');
  e.teams[i].name=f.name.trim();break;
 }
 case 'bingo-assign':{
  draft(e);requireIt(bInt(f.team,0,e.teams.length-1)&&id(f.member)&&member?.user?.id===f.member&&!member.user.bot,'Choose a current human Discord member.');
  requireIt(bTeam(e,f.member)>=0||e.teams.reduce((n,t)=>n+t.members.length,0)<200,'Maximum 200 participants.');
  for(const t of e.teams)t.members=t.members.filter(m=>m.id!==f.member);
  e.teams[Number(f.team)].members.push({id:f.member,name:String(member.nick||member.user.global_name||member.user.username||'Member').slice(0,80)});break;
 }
 case 'bingo-remove':
  draft(e);requireIt(id(f.member),'Invalid member.');for(const t of e.teams)t.members=t.members.filter(m=>m.id!==f.member);break;
 case 'bingo-publish':
  draft(e);requireIt(f.confirm==='CONFIRM'&&e.teams.every(t=>t.members.length>0),'Every team needs a member; type CONFIRM to publish.');e.status='live';break;
 case 'bingo-close':
  requireIt(e.status==='live'&&f.confirm==='CONFIRM','Confirm closing the live event.');e.status='closed';break;
 case 'bingo-correct':
  requireIt(e.status!=='draft'&&bInt(f.team,0,e.teams.length-1)&&bInt(f.tile,0,e.tiles.length-1)&&f.confirm==='CONFIRM','Confirm the claim to remove.');
  e.claims[Number(f.team)][Number(f.tile)]=null;break;
 case 'bingo-delete':
  draft(e);requireIt(f.confirm==='CONFIRM','Confirm draft deletion.');state.events=state.events.filter(x=>x.id!==e.id);return {changed:true,message:'Draft deleted.'};
 default:throw new Refused('Unknown bingo action.');
 }
 return {changed:true,event:e.id,message:'Bingo saved.'};
}
async function bingoRequest({request,actor,cfg,call}){
 const {action,fields:f}=request;
 requireIt(typeof action==='string'&&/^bingo-[a-z]+$/.test(action)&&f&&typeof f==='object'&&!Array.isArray(f)&&Object.keys(f).length<=8&&Object.values(f).every(v=>typeof v==='string'&&v.length<=400),'Invalid bingo request.');
 const server=await call('/guilds/'+cfg.guild);
 requireIt(server.id===cfg.guild&&server.owner_id===cfg.owner,'Server ownership changed. Reconfigure first.');
 const current=await call('/guilds/'+cfg.guild+'/members/'+actor);
 requireIt(current.user?.id===actor&&!current.user.bot,'Current Discord membership required.');
 let member=null;
 if(action==='bingo-assign'){requireIt(actor===cfg.owner&&id(f.member),'Owner and valid member required.');member=await call('/guilds/'+cfg.guild+'/members/'+f.member);}
 const dbPath='/home/ubuntu/escapers/app/data/escapers.sqlite';
 requireIt(fs.existsSync(dbPath),'Clan database unavailable.');
 const db=new DatabaseSync(dbPath);
 try{
  db.exec('PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS bingo_state (guild TEXT PRIMARY KEY, value TEXT NOT NULL);');
  db.exec('BEGIN IMMEDIATE');
  try{
   const row=db.prepare('SELECT value FROM bingo_state WHERE guild=?').get(cfg.guild);
   const state=row?JSON.parse(row.value):{events:[]};
   const result=bingoApply({state,action,f,actor,owner:cfg.owner,member,randomId:()=>randomBytes(12).toString('hex')});
   if(result.changed)db.prepare('INSERT INTO bingo_state(guild,value) VALUES(?,?) ON CONFLICT(guild) DO UPDATE SET value=excluded.value').run(cfg.guild,JSON.stringify(state));
   db.exec('COMMIT');return result;
  }catch(e){db.exec('ROLLBACK');throw e}
 }finally{db.close()}
}

function start(){
 const cfg=JSON.parse(fs.readFileSync('/etc/escapers-server-actions.json','utf8'));
 if(!id(cfg.guild)||!id(cfg.owner))throw Error('Invalid deployment configuration');
 let busy=false;
 const server=http.createServer(async(req,res)=>{
  const reply=(status,message,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify({message,data}))};
  if(req.method!=='POST'||req.url!=='/action')return reply(404,'Unavailable.');
  if(busy)return reply(429,'Another action is in progress.');
  busy=true;
  let action='unknown',actor='unknown';
  try{
   const bearer=req.headers.authorization||'';
   requireIt(/^Bearer [A-Za-z0-9._~-]{10,300}$/.test(bearer),'Sign in again.');
   requireIt(req.headers['content-type']==='application/json','Invalid content type.');
   const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>8192)return reply(413,'Request is too large.');chunks.push(chunk)}
   const request=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   action=Object.hasOwn(actions,request.action)||typeof request.action==='string'&&/^bingo-[a-z]+$/.test(request.action)?request.action:'unknown';
   const response=await fetch(api+'/users/@me',{headers:{Authorization:bearer},signal:AbortSignal.timeout(8000),redirect:'error'});
   requireIt(response.ok,'Discord sign-in could not be verified.');
   const user=await response.json();actor=id(user.id)?user.id:'unknown';
   requireIt(id(actor),'Invalid Discord identity.');
   if(!action.startsWith('bingo-'))requireIt(actor===cfg.owner,'Configured server owner required.');
   const bot=JSON.parse(fs.readFileSync('/home/ubuntu/escapers/app/local-config.json','utf8').replace(/^\uFEFF/,''));
   requireIt(String(bot.guildId)===cfg.guild&&typeof bot.token==='string'&&bot.token,'Server configuration changed. Reconfigure before continuing.');
   if(action.startsWith('bingo-')){
    const result=await bingoRequest({request,actor,cfg,call:requestFactory(bot.token)});
    return reply(200,result.message||'Bingo loaded.',result);
   }
   const message=await execute({action:request.action,fields:request.fields,actor,owner:cfg.owner,guild:cfg.guild,call:requestFactory(bot.token)});
   const target=['member','role','channel'].map(k=>request.fields[k]).find(id)||'-';
   console.log('Website server action success: '+action+' actor='+actor+' target='+target);
   return reply(200,message);
  }catch(error){
   console.warn('Website server action refused or unconfirmed: '+action+' actor='+actor);
   return reply(error instanceof Refused?400:503,error instanceof Refused?error.message:'Action could not be confirmed. Check Discord before retrying.');
  }finally{busy=false}
 });
 server.requestTimeout=10000;
 server.headersTimeout=10000;
 server.on('error',()=>{console.error('Control socket failure');process.exitCode=1});
 try{if(fs.lstatSync(socket).isSocket())fs.unlinkSync(socket);else throw Error('Unexpected socket path')}catch(e){if(e.code!=='ENOENT')throw e}
 server.listen(socket,()=>{fs.chmodSync(socket,0o660);console.log('Owner-only Discord controls ready')});
}
if(process.argv[1]&&process.argv[1].endsWith('/control.mjs'))start();
