import {PermissionFlagsBits as P} from 'discord.js';
const id=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
const need=(x,m)=>{if(!x)throw Error(m)};
const safe=s=>String(s??'').replace(/@/g,'@\u200b').replace(/([\\*_~|\x60<>\[\]()#])/g,'\\$1').slice(0,100);
export function validateRule(f){
 need(['join','leave','keyword'].includes(f.trigger),'Select a trigger.');
 need(['0','1'].includes(f.enabled)&&id(f.channel),'Choose status and destination.');
 need(typeof f.name==='string'&&f.name.trim()&&f.name.length<=60,'Enter a rule name.');
 need(typeof f.body==='string'&&f.body.trim()&&f.body.length<=900,'Enter a message (up to 900 characters).');
 need(/^\d{1,4}$/.test(f.cooldown||'')&&Number(f.cooldown)>=30&&Number(f.cooldown)<=3600,'Cooldown must be 30–3600 seconds.');
 const keyword=f.trigger==='keyword'?String(f.keyword||'').trim().toLowerCase():'';
 need(f.trigger!=='keyword'||id(f.source)&&keyword.length>=3&&keyword.length<=80,'Choose source channel and 3–80 character phrase.');
 return {name:f.name.trim(),enabled:f.enabled==='1',trigger:f.trigger,channel:f.channel,source:f.trigger==='keyword'?f.source:'',keyword,body:f.body.trim(),cooldown:Number(f.cooldown)};
}
export function ruleMatches(r,t,source='',content=''){return r.enabled===true&&r.trigger===t&&(t!=='keyword'||r.source===source&&String(content).toLowerCase().includes(r.keyword))}
export function renderRule(body,user,server){return body.replace(/\{(user|server)\}/g,(_,k)=>safe(k==='user'?user:server)).slice(0,1900)}
export function readRules(db,guild){try{return db.prepare('SELECT id,value,last_sent,last_error FROM custom_rules WHERE guild=? ORDER BY id').all(guild).map(r=>({id:r.id,...JSON.parse(r.value),lastSent:r.last_sent,lastError:r.last_error}))}catch{return []}}
export function createRules({db,guildId,client,freshAdmin,audit,log,refresh=()=>{}}){
 db.exec("CREATE TABLE IF NOT EXISTS custom_rules(id INTEGER PRIMARY KEY,guild TEXT NOT NULL,value TEXT NOT NULL,last_sent INTEGER NOT NULL DEFAULT 0,last_error TEXT NOT NULL DEFAULT '');");
 const run=(s,...a)=>db.prepare(s).run(...a),list=()=>readRules(db,guildId);
 async function channel(g,id,send=true){const ch=await g.channels.fetch(id,{force:true});need(ch&&ch.guildId===guildId&&[0,5].includes(ch.type)&&ch.permissionsFor(client.user)?.has(send?[P.ViewChannel,P.SendMessages]:[P.ViewChannel]),'Bot permissions missing in selected channel.');return ch}
 const actions={};
 function action(name,fn){actions[name]=async(f,actor)=>{try{await freshAdmin(actor);if(f.quick==='1')need(name==='rule-save'&&['0','1'].includes(f.enabled)&&/^\d{1,12}$/.test(f.rule||'')&&Object.keys(f).every(k=>['quick','enabled','rule'].includes(k)),'Invalid rule switch.');else need(f.confirm==='CONFIRM','Type CONFIRM.');const msg=await fn(f,actor);audit(actor,name,msg);refresh();return msg}catch(e){return 'Not confirmed: '+String(e.message||'Unknown error').slice(0,220)}}}
 action('rule-save',async(f,actor)=>{
  if(f.quick==='1'){
   const n=Number(f.rule),row=db.prepare('SELECT value FROM custom_rules WHERE guild=? AND id=?').get(guildId,n);need(row,'Rule not found.');
   const saved=JSON.parse(row.value),on=f.enabled==='1';
   if(on){const g=await client.guilds.fetch({guild:guildId,force:true});await channel(g,saved.channel);if(saved.trigger==='keyword')await channel(g,saved.source,false);}
   await freshAdmin(actor);
   need(run('UPDATE custom_rules SET value=? WHERE guild=? AND id=? AND value=?',JSON.stringify({...saved,enabled:on}),guildId,n,row.value).changes===1,'Rule changed. Refresh and try again.');
   return 'Automation rule status saved.';
  }
  const r=validateRule(f),g=await client.guilds.fetch({guild:guildId,force:true});await channel(g,r.channel);if(r.trigger==='keyword')await channel(g,r.source,false);await freshAdmin(actor);
  if(f.rule){need(/^\d{1,12}$/.test(f.rule),'Invalid rule.');need(run("UPDATE custom_rules SET value=?,last_error='' WHERE guild=? AND id=?",JSON.stringify(r),guildId,Number(f.rule)).changes===1,'Rule not found.')}
  else{need(list().length<10,'Maximum ten rules.');run('INSERT INTO custom_rules(guild,value) VALUES(?,?)',guildId,JSON.stringify(r))}
  return 'Automation rule saved.';
 });
 action('rule-delete',async(f,actor)=>{need(/^\d{1,12}$/.test(f.rule||''),'Invalid rule.');await freshAdmin(actor);need(run('DELETE FROM custom_rules WHERE guild=? AND id=?',guildId,Number(f.rule)).changes===1,'Rule not found.');return 'Rule removed.'});
 const busy=new Set();let lastGlobal=0;
 async function dispatch(g,trigger,member,source='',content=''){
  if(g.id!==guildId||member.user.bot)return;
  for(const r of list()){
   const now=Date.now();if(!ruleMatches(r,trigger,source,content)||busy.has(r.id)||now-r.lastSent<r.cooldown*1000||now-lastGlobal<3000)continue;
   busy.add(r.id);lastGlobal=now;
   try{
    const ch=await channel(g,r.channel),current=list().find(x=>x.id===r.id);
    if(!current||!ruleMatches(current,trigger,source,content)||current.channel!==r.channel||current.body!==r.body||current.cooldown!==r.cooldown)continue;
    run("UPDATE custom_rules SET last_sent=?,last_error='' WHERE guild=? AND id=?",now,guildId,r.id);
    await ch.send({content:renderRule(r.body,member.displayName||member.user.username,g.name),allowedMentions:{parse:[],repliedUser:false}});
   }catch(e){run('UPDATE custom_rules SET last_sent=?,last_error=? WHERE guild=? AND id=?',now,'Delivery not confirmed. Check Discord permissions.',guildId,r.id);log('Automation rule delivery:',e.code||e.name)}
   finally{busy.delete(r.id)}
  }
 }
 client.on('guildMemberAdd',m=>dispatch(m.guild,'join',m).catch(e=>log('Rule join:',e.name)));
 client.on('guildMemberRemove',m=>dispatch(m.guild,'leave',m).catch(e=>log('Rule leave:',e.name)));
 client.on('messageCreate',m=>{if(m.guildId!==guildId||m.author.bot||m.webhookId||!m.member)return;dispatch(m.guild,'keyword',m.member,m.channelId,m.content).catch(e=>log('Rule message:',e.name))});
 return {actions};
}
