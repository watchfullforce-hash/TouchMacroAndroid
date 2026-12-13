import fs from 'node:fs';
const root='/var/lib/escapers-server-inventory';
const valid=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
async function main(){
 const cfg=JSON.parse(fs.readFileSync('/home/ubuntu/escapers/app/local-config.json','utf8').replace(/^\uFEFF/,''));
 const guild=String(cfg.guildId);
 if(!valid(guild)||typeof cfg.token!=='string'||!cfg.token)throw Error('Invalid bot configuration');
 const g='/guilds/'+guild;
 async function api(route){
  const res=await fetch('https://discord.com/api/v10'+route,{headers:{Authorization:'Bot '+cfg.token},signal:AbortSignal.timeout(12000),redirect:'error'});
  if(!res.ok)throw Error('Discord HTTP '+res.status+' '+route.replace(/\d{17,20}/g,':id').split('?')[0]);
  return res.json();
 }
 const [server,me,roles,channels]=await Promise.all([api(g+'?with_counts=true'),api('/users/@me'),api(g+'/roles'),api(g+'/channels')]);
 if(server.id!==guild||!valid(me.id)||!Array.isArray(roles)||!Array.isArray(channels))throw Error('Invalid inventory');
 const own=await api(g+'/members/'+me.id);
 const ids=new Set([guild,...(own.roles||[])]);
 const ownRoles=roles.filter(r=>ids.has(r.id));
 const bits=ownRoles.reduce((a,r)=>a|BigInt(r.permissions),0n);
 const permissions=[['Manage Roles',28],['Manage Channels',4],['Manage Nicknames',27],['Kick Members',1],['Ban Members',2],['Moderate Members',40],['View Audit Log',7],['Manage Messages',13]].map(([name,bit])=>({name,allowed:(bits&8n)!==0n||(bits&(1n<<BigInt(bit)))!==0n}));
 const members=[],seen=new Set();let after='',complete=false;
 for(let i=0;i<5;i++){
  const batch=await api(g+'/members?limit=1000'+(after?'&after='+after:''));
  if(!Array.isArray(batch)||batch.length>1000)throw Error('Invalid members');
  for(const m of batch){const u=m.user;if(!u||!valid(u.id)||seen.has(u.id))continue;seen.add(u.id);members.push({id:u.id,name:String(u.username||''),display:String(m.nick||u.global_name||u.username||''),bot:!!u.bot,roles:(m.roles||[]).filter(valid),timeout:Date.parse(m.communication_disabled_until||'')||null});}
  if(batch.length<1000){complete=true;break}
  const next=batch.at(-1)?.user?.id;if(!valid(next)||next===after)throw Error('Invalid pagination');after=next;
 }
 // Optional moderation data must not break the main inventory.
 let bans=null,audit=null;
 if((bits&8n)!==0n||(bits&4n)!==0n){
  try{const data=await api(g+'/bans?limit=1000');if(Array.isArray(data))bans={partial:data.length>=1000,entries:data.filter(b=>valid(b.user?.id)).map(b=>({id:b.user.id,name:String(b.user.username||''),reason:String(b.reason||'').slice(0,512)}))}}catch{}
 }
 if((bits&8n)!==0n||(bits&128n)!==0n){
  try{const data=await api(g+'/audit-logs?limit=50');if(Array.isArray(data.audit_log_entries)){
   const users=new Map((data.users||[]).filter(u=>valid(u.id)).map(u=>[u.id,String(u.username||'')]));
   audit=data.audit_log_entries.filter(e=>valid(e.id)).map(e=>({id:e.id,action:Number(e.action_type),actor:valid(e.user_id)?e.user_id:'',actorName:users.get(e.user_id)||'',target:valid(e.target_id)?e.target_id:'',reason:String(e.reason||'').slice(0,512)}));
  }}catch{}
 }
 const snapshot={guild,bans,audit,generated:Date.now(),complete,memberCount:Number.isFinite(server.approximate_member_count)?server.approximate_member_count:null,permissions,botPosition:Math.max(0,...ownRoles.map(r=>Number(r.position)||0)),members,roles:roles.filter(r=>valid(r.id)).map(r=>({id:r.id,name:String(r.name||''),position:Number(r.position)||0,managed:!!r.managed,color:Number(r.color)||0,hoist:!!r.hoist,mentionable:!!r.mentionable,permissions:String(r.permissions||'0')})),channels:channels.filter(c=>valid(c.id)).map(c=>({id:c.id,name:String(c.name||''),type:Number(c.type),parent:valid(c.parent_id)?c.parent_id:null,position:Number(c.position)||0,topic:typeof c.topic==='string'?c.topic:'',slowmode:Number(c.rate_limit_per_user)||0,nsfw:!!c.nsfw,userLimit:Number(c.user_limit)||0}))};
 const tmp=root+'/.inventory-'+process.pid+'.tmp';
 try{fs.writeFileSync(tmp,JSON.stringify(snapshot),{mode:0o640,flag:'wx'});fs.renameSync(tmp,root+'/inventory.json')}finally{try{fs.unlinkSync(tmp)}catch{}}
 console.log('Inventory refreshed: '+members.length+' members, '+roles.length+' roles, '+channels.length+' channels');
}
main().catch(e=>{const m=String(e.message||'');console.error(/^Discord HTTP \d{3} [a-z/:_-]+$/.test(m)?m:'Inventory refresh failed: check bot configuration, network and permissions.');process.exitCode=1});
