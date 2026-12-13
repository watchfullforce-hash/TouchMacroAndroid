import fs from 'node:fs';
const sections=[['discord-members','Members'],['discord-roles','Roles'],['discord-channels','Channels'],['discord-moderation','Moderation']];
const css='<style>.si-nav{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}.si-nav a,.si-search button{background:#30271b;color:#e1bb75;border:1px solid #655032;padding:10px 14px;border-radius:8px}.si-nav a[aria-current=page]{background:#e1bb75;color:#18120a}.si-table{overflow-x:auto;background:#17171a;border:1px solid #35302b;border-radius:12px;padding:0 12px}.si-table table{width:100%;min-width:420px}.si-table td,.si-table th{padding:12px 6px}.si-table small{display:block;color:#aaa}.si-search{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:16px 0}.si-search input{background:#141414;border:1px solid #655032;color:#eee;padding:10px;border-radius:8px;max-width:100%}.si-note{font-size:.9rem;color:#b7b1a8}.si-yes{color:#80d9a1}.si-no{color:#e6a09a}</style>';
const workspace="<style>.esc-primary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;border:1px solid #302e2b;background:#141416;border-radius:12px;padding:6px;margin:0 0 18px}.esc-primary a{display:block;text-align:center;text-decoration:none;background:transparent;color:#b7b1a8;border:1px solid transparent;border-radius:8px;padding:12px 6px;font:650 .9rem/1.2 system-ui,sans-serif;white-space:normal}.esc-primary a[aria-current=true]{background:#30271b;color:#e1bb75;border-color:#624d2d}.esc-primary a:hover{color:#f4f1eb;background:#242124}.esc-primary a:focus-visible{outline:2px solid #e1bb75;outline-offset:2px}@media(max-width:420px){.esc-primary{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}.esc-primary a{font-size:.82rem;padding:10px 4px}}</style><nav class=\"esc-primary\" aria-label=\"Main navigation\"><a href=\"/\">Overview</a><a href=\"/clan-hub\">Clan</a><a href=\"/discord-hub\" aria-current=\"true\">Discord</a><a href=\"/administration-hub\">Administration</a></nav>";
function nav(active=''){return '<nav class="si-nav"><a href="/discord-hub">Discord tools</a>'+sections.map(([key,title])=>'<a href="/'+key+'"'+(key===active?' aria-current="page"':'')+'>'+title+'</a>').join('')+'</nav>'}
export function inventoryLinks(){return css+'<section class="card"><h2>Discord server management</h2><p>Members, roles, channels and moderation status.</p>'+nav()+'</section>'}
function table(head,rows){return rows.length?'<div class="si-table"><table><thead><tr>'+head.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p>No matching records.</p>'}
const editCss='<style>.si-entries{display:grid;gap:10px}.si-entry{background:#17171a;border:1px solid #37312a;border-radius:12px;padding:14px;min-width:0}.si-entry h3{margin:0 0 5px;font-size:1rem;overflow-wrap:anywhere}.si-entry p{margin:6px 0;font-size:.85rem}.si-entry small{color:#a9a39a;overflow-wrap:anywhere}.si-entry summary{cursor:pointer;color:#e1bb75;font-weight:650;padding:9px 0}.si-entry details{border-top:1px solid #39332b;margin-top:10px}.si-edit{display:grid;gap:8px;padding:8px 0 12px}.si-edit label,.si-search label{display:grid;gap:5px;color:#c4beb5;font-size:.86rem}.si-edit input,.si-edit select,.si-edit textarea,.si-search select{width:100%;min-width:0;background:#101012;color:#eee;border:1px solid #625038;border-radius:8px;padding:10px}.si-edit button{background:#e1bb75;color:#20160b;padding:10px 14px}.si-edit .danger{background:#a13f3f;color:#fff}.si-tag{display:inline-block;background:#2c2720;border-radius:6px;padding:3px 7px;color:#e1bb75;margin:3px 4px 0 0;font-size:.76rem}.si-create{border-color:#695030;margin:14px 0}.si-search{align-items:end}.si-search label{flex:1;min-width:125px}.si-search input{width:100%}.si-feedback{background:#272117;border:1px solid #68502c;padding:12px;border-radius:9px;color:#efcb89}.si-actions{display:grid;gap:8px}@media(min-width:780px){.si-actions{grid-template-columns:repeat(2,minmax(0,1fr))}}.si-role-color{display:inline-block;width:12px;height:12px;border:1px solid #999;border-radius:50%;margin-right:6px}</style>';
const id=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
const ordinaryPermissions=[[6,"Add reactions"],[9,"Stream video"],[10,"View channels"],[11,"Send messages"],[14,"Embed links"],[15,"Attach files"],[16,"Read message history"],[18,"Use external emoji"],[20,"Connect to voice"],[21,"Speak"],[25,"Use voice activity"],[26,"Change own nickname"],[31,"Use application commands"],[35,"Create public threads"],[36,"Create private threads"],[37,"Use external stickers"],[38,"Send in threads"],[42,"Use soundboard"]];
const staffBits=[1,2,3,4,5,7,13,17,19,22,23,24,27,28,29,30,33,34,40,41,43,44,48,51,52];
function privileged(r){try{const b=BigInt(r.permissions);return staffBits.some(n=>(b&(1n<<BigInt(n)))!==0n)}catch{return true}}
export function renderInventory({url,guild,esc,owner=false,ownerId,csrf,notice,reader=fs.readFileSync}){
 const key=url.pathname.slice(1),section=sections.find(([k])=>k===key);if(!section)return null;
 const can=owner===true&&typeof csrf==='string'&&/^[a-f0-9]{64}$/.test(csrf);
 const prefix=css+editCss+'<div class="portal-crumb"><a href="/discord-hub">‹ Discord</a></div><h1>'+section[1]+'</h1>'+(notice?'<p class="si-feedback" role="status">'+esc(notice)+'</p>':'');
 let s;try{s=JSON.parse(reader('/var/lib/escapers-server-inventory/inventory.json','utf8'));if(s.guild!==guild||!Number.isFinite(s.generated)||Math.abs(s.generated)>8.64e15||!Array.isArray(s.members)||!Array.isArray(s.roles)||!Array.isArray(s.channels)||!Array.isArray(s.permissions))throw Error()}catch{return prefix+'<p>Waiting for a valid Discord inventory.</p>'}
 const q=(url.searchParams.get('q')||'').trim().slice(0,80),term=q.toLowerCase(),filter=url.searchParams.get('filter')||'all',match=(...xs)=>!term||xs.some(x=>String(x??'').toLowerCase().includes(term));
 const roles=new Map(s.roles.filter(r=>id(r.id)).map(r=>[r.id,r])),channels=new Map(s.channels.filter(c=>id(c.id)).map(c=>[c.id,c]));
 const members=s.members.filter(m=>id(m.id)&&Array.isArray(m.roles));
 const ordinary=r=>r&&id(r.id)&&!r.managed&&r.id!==guild&&r.position<s.botPosition&&!privileged(r);
 const eligible=m=>m.id!==ownerId&&!m.bot&&m.roles.every(r=>ordinary(roles.get(r)))&&!privileged(roles.get(guild)||{});
 const safeRoles=[...roles.values()].filter(ordinary).sort((a,b)=>a.name.localeCompare(b.name));
 const roleLabel=r=>roles.get(r)?.name||'Unknown role';
 const color=r=>'#'+Math.max(0,Math.min(16777215,Number(r.color)||0)).toString(16).padStart(6,'0');
 const stamp=t=>Number.isFinite(t)&&Math.abs(t)<=8.64e15?esc(new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(t)):'—';
 const opts=(items,selected='')=>items.map(([v,t])=>'<option value="'+esc(v)+'"'+(String(v)===String(selected)?' selected':'')+'>'+esc(t)+'</option>').join('');
 const select=(name,label,items,selected='')=>'<label>'+label+'<select name="'+name+'" required>'+opts(items,selected)+'</select></label>';
 const input=(name,label,value='',type='text',extra='')=>'<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
 const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
 const form=(action,label,fields,values={})=>{
  const danger=['role-delete','role-permission','channel-move','channel-position','kick','ban','timeout','unban'].includes(action);
  return !can?'':'<form method="post" action="/discord-controls" class="si-edit">'+hidden('csrf',csrf)+hidden('action',action)+hidden('returnTo',url.pathname)+Object.entries(values).map(([k,v])=>hidden(k,v)).join('')+fields+(danger?input('confirm','Type CONFIRM to approve','','text','required pattern="CONFIRM" autocomplete="off"'):'')+'<button type="submit"'+(danger?' class="danger"':'')+'>'+label+'</button></form>';
 };
 const detail=(label,body)=>body?'<details><summary>'+label+'</summary><div class="si-actions">'+body+'</div></details>':'';
 const entry=(heading,sub,body,extra='')=>'<article class="si-entry '+extra+'"><h3>'+heading+'</h3>'+sub+body+'</article>';
 const binary=(name,label,val)=>select(name,label,[['0','No'],['1','Yes']],val?'1':'0');
 const duration=select('minutes','Duration',[['5','5 minutes'],['10','10 minutes'],['30','30 minutes'],['60','1 hour'],['1440','1 day'],['10080','7 days']]);
 const moderation=m=>form('timeout','Apply timeout',duration,{member:m.id})+(m.timeout>Date.now()?form('timeout-clear','Remove timeout','',{member:m.id}):'')+form('kick','Kick member','',{member:m.id})+form('ban','Ban member','',{member:m.id});
 const memberCard=(m,mod=false)=>{
  const sub='<small>@'+esc(m.name)+' · '+(m.bot?'Bot':'Member')+' · '+esc(m.id)+'</small><p>'+m.roles.map(r=>'<span class="si-tag">'+esc(roleLabel(r))+'</span>').join('')+(m.roles.length?'':'No additional roles')+'</p>'+(m.timeout>Date.now()?'<p>Timed out until '+stamp(m.timeout)+'</p>':'');
  let actions='';
  if(can&&eligible(m)){
   const add=safeRoles.filter(r=>!m.roles.includes(r.id)),remove=safeRoles.filter(r=>m.roles.includes(r.id));
   if(!mod)actions=detail('Manage member',form('nickname','Save nickname',input('nickname','New nickname (blank resets)','','text','maxlength="32"'),{member:m.id})+(add.length?form('role-add','Assign role',select('role','Role',add.map(r=>[r.id,r.name])),{member:m.id}):'')+(remove.length?form('role-remove','Remove role',select('role','Role',remove.map(r=>[r.id,r.name])),{member:m.id}):''));
   actions+=detail('Moderation actions',moderation(m));
  }else if(can)actions='<p class="si-note">Protected or unavailable for editing.</p>';
  return entry(esc(m.display||m.name),sub,actions);
 };
 const categories=[['','No category'],...[...channels.values()].filter(c=>c.type===4).map(c=>[c.id,c.name])];
 const types={0:'Text',2:'Voice',4:'Category',5:'Announcements',13:'Stage',15:'Forum',16:'Media'};
 let records=[],render,extra='',create='',filters=[['all','All']];
 if(key==='discord-members'||key==='discord-moderation'){
  const mod=key==='discord-moderation';
  filters=mod?[['all','All members'],['timeout','Timed out'],...(owner?[['banned','Banned users'],['audit','Recent audit history']]:[])]:[['all','Everyone'],['human','Members'],['bot','Bots'],['timeout','Timed out']];
  records=members.filter(m=>match(m.name,m.display,m.id,...m.roles.map(roleLabel))&&(filter==='timeout'?m.timeout>Date.now():filter==='human'?!m.bot:filter==='bot'?m.bot:true)).sort((a,b)=>String(a.display).localeCompare(String(b.display)));
  render=m=>memberCard(m,mod);
  extra='<p>'+members.length+' listed members · '+members.filter(m=>m.bot).length+' bots'+(s.complete?'':' · Partial inventory')+'</p>';
  if(mod){
   extra+='<details class="si-entry"><summary>Bot permission status</summary>'+table(['Permission','Status'],s.permissions.map(p=>[esc(p.name),p.allowed?'Granted':'Missing']))+'</details>';
   if(can)create=entry('Unban a member','<p>Use the banned users filter to select an account, or enter its Discord ID.</p>',detail('Unban by ID',form('unban','Unban member',input('member','User ID','','text','required pattern="[0-9]{17,20}"'))),'si-create');
   const auditNames={1:'Server update',10:'Channel created',11:'Channel updated',12:'Channel deleted',13:'Channel permission created',14:'Channel permission updated',15:'Channel permission deleted',20:'Member kicked',21:'Members pruned',22:'Member banned',23:'Member unbanned',24:'Member updated',25:'Member roles updated',26:'Member moved',27:'Member disconnected',28:'Bot added',30:'Role created',31:'Role updated',32:'Role deleted',72:'Message deleted',73:'Messages bulk deleted',74:'Message pinned',75:'Message unpinned'};
   if(owner&&filter==='banned'){
    const b=s.bans;
    records=Array.isArray(b?.entries)?b.entries.filter(x=>id(x.id)&&match(x.name,x.id,x.reason)):[];
    extra+='<p>'+(!b?'Ban list unavailable; verify Ban Members permission.':b.partial?'Showing up to 1,000 bans; this list may be incomplete.':'Banned users in latest snapshot.')+'</p>';
    render=b=>entry(esc(b.name||b.id),'<small>'+esc(b.id)+'</small><p>'+esc(b.reason||'No reason recorded')+'</p>',can?detail('Unban this account',form('unban','Unban member','',{member:b.id})):'');
   }else if(owner&&filter==='audit'){
    records=Array.isArray(s.audit)?s.audit.filter(x=>id(x.id)&&match(x.actorName,x.actor,x.target,x.reason,auditNames[x.action]||x.action)):[];
    extra+='<p>'+(Array.isArray(s.audit)?'Up to 50 recent Discord audit entries.':'Audit history unavailable; verify View Audit Log permission.')+'</p>';
    render=a=>{let t=null;try{t=Number((BigInt(a.id)>>22n)+1420070400000n)}catch{}return entry(esc(auditNames[a.action]||'Discord action '+a.action),'<small>'+stamp(t)+' · '+esc(a.actorName||a.actor||'Unknown actor')+'</small><p>Target: '+esc(a.target||'Unavailable')+'</p><p>'+esc(a.reason||'No reason recorded')+'</p>','')};
   }
  }
 }else if(key==='discord-roles'){
  records=[...roles.values()].filter(r=>match(r.name,r.id)).sort((a,b)=>b.position-a.position);
  const counts=new Map();for(const m of members)for(const rid of m.roles)counts.set(rid,(counts.get(rid)||0)+1);
  extra='<p>'+records.length+' matching roles · Bot hierarchy '+esc(s.botPosition)+'</p>';
  create=can?entry('Create role','<p>New roles start without additional permissions. Use a colour and name to identify the rank; permissions can be configured separately.</p>',detail('New role',form('role-create','Create role',input('name','Role name','','text','required maxlength="100"')+input('color','Colour','#e1bb75','color'))),'si-create'):'';
  render=r=>{
   const protectedRole=!ordinary(r),count=r.id===guild?members.length:counts.get(r.id)||0;
   let action='';
   if(can&&!protectedRole){
    action=detail('Edit role appearance',form('role-edit','Save role',input('name','Name',r.name,'text','required maxlength="100"')+input('color','Colour',color(r),'color')+binary('hoist','Display separately',r.hoist)+binary('mentionable','Mentionable',r.mentionable),{role:r.id}));
    const roleBits=BigInt(r.permissions);
    action+=detail('Edit ordinary permissions','<div><p>Current enabled permissions in this editor: '+ordinaryPermissions.filter(([bit])=>(roleBits&(1n<<BigInt(bit)))!==0n).map(([,label])=>esc(label)).join(', ')+'</p>'+form('role-permission','Apply permission',select('bit','Permission',ordinaryPermissions.map(([bit,label])=>[String(bit),label+((roleBits&(1n<<BigInt(bit)))!==0n?' (enabled)':' (disabled)')]))+binary('enabled','Enable permission',true),{role:r.id})+'</div>');
    if(count===0&&s.complete)action+=detail('Delete empty role',form('role-delete','Delete role','',{role:r.id}));
   }else if(can)action='<p class="si-note">Protected role. Manage advanced permissions directly in Discord.</p>';
   return entry('<span class="si-role-color" style="background:'+color(r)+'"></span>'+esc(r.name),'<small>'+esc(r.id)+' · Position '+esc(r.position)+'</small><p>'+count+' listed members · '+(protectedRole?'Protected':'Editable')+'</p>',action);
  };
 }else{
  filters=[['all','All types'],['0','Text'],['2','Voice'],['4','Categories'],['5','Announcements']];
  records=[...channels.values()].filter(c=>match(c.name,c.id,channels.get(c.parent)?.name)&&(filter==='all'||String(c.type)===filter)).sort((a,b)=>(channels.get(a.parent)?.position??-1)-(channels.get(b.parent)?.position??-1)||a.position-b.position);
  extra='<p>'+channels.size+' channels and categories · Threads excluded</p>';
  const categorySelect='<label>Category<select name="parent">'+opts(categories)+'</select></label>';
  create=can?entry('Create channel','<p>Text is for messages, voice is for calls, and categories group channels together.</p>',detail('New channel',form('channel-create','Create channel',input('name','Name','','text','required maxlength="100"')+select('type','Type',[['0','Text'],['2','Voice'],['4','Category']])+categorySelect)),'si-create'):'';
  render=c=>{
   let action='';
   if(can){
    if(c.type===0&&Object.hasOwn(c,'topic'))action=detail('Edit channel settings',form('channel-edit','Save channel',input('name','Name',c.name,'text','required maxlength="100"')+'<label>Topic<textarea name="topic" maxlength="1024" rows="3">'+esc(c.topic)+'</textarea></label>'+input('slowmode','Slow mode (seconds)',c.slowmode||0,'number','required min="0" max="21600" step="1"')+binary('nsfw','Age restricted',c.nsfw),{channel:c.id}));
    else if(c.type===2&&Object.hasOwn(c,'userLimit'))action=detail('Edit voice channel',form('voice-edit','Save voice channel',input('name','Name',c.name,'text','required maxlength="100"')+input('limit','User limit (0 = unlimited)',c.userLimit,'number','required min="0" max="99" step="1"'),{channel:c.id}));
    else if([0,2,4,5,13,15,16].includes(c.type))action=detail('Rename channel',form('channel-rename','Save name',input('name','Name',c.name,'text','required maxlength="100"'),{channel:c.id}));
    if([0,2].includes(c.type))action+=detail('Move to category',form('channel-move','Move channel','<p>Existing channel access settings are preserved, not synced to the destination.</p><label>Destination<select name="parent">'+opts(categories,c.parent||'')+'</select></label>',{channel:c.id}));
    if([0,2,4].includes(c.type))action+=detail('Change position',form('channel-position','Set position',input('position','Position (0 = top)',c.position,'number','required min="0" max="499" step="1"'),{channel:c.id}));
   }
   return entry(esc(c.name),'<small>'+esc(c.id)+'</small><p>'+esc(types[c.type]||'Other')+' · '+esc(channels.get(c.parent)?.name||'No category')+'</p>',action);
  };
 }
 const limit=30,max=Math.max(1,Math.ceil(records.length/limit)),p=Math.min(max,Math.max(1,parseInt(url.searchParams.get('p')||'1',10)||1));
 const link=n=>esc(url.pathname+'?q='+encodeURIComponent(q)+'&filter='+encodeURIComponent(filter)+'&p='+n);
 const search='<form class="si-search" method="get" action="'+esc(url.pathname)+'"><label>Search<input name="q" maxlength="80" value="'+esc(q)+'" placeholder="Search by name or ID"></label>'+(filters.length>1?'<label>Filter<select name="filter">'+opts(filters,filter)+'</select></label>':'')+'<button type="submit">Search</button><a href="'+esc(url.pathname)+'">Clear</a></form>';
 return prefix+'<p class="si-note">'+(can?'Owner management · Changes are live in Discord.':'Read-only inventory')+' · Refreshed '+stamp(s.generated)+' (UK)'+(Date.now()-s.generated>12*60000?' · Refresh overdue':'')+'. Lists refresh every five minutes.</p>'+extra+create+search+'<div class="si-entries">'+(records.length?records.slice((p-1)*limit,p*limit).map(render).join(''):'<p>No matching records.</p>')+'</div><p>'+(p>1?'<a href="'+link(p-1)+'">Previous</a> ':'')+'Page '+p+' of '+max+' · '+records.length+' matches '+(p<max?'<a href="'+link(p+1)+'">Next</a>':'')+'</p>';
}
