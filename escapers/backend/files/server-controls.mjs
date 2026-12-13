import http from 'node:http';
import fs from 'node:fs';
const socket='/run/escapers-server-actions/control.sock';
const definitions=[
 ['Members','/discord-members',[
  ['nickname','Change nickname',[['member','Member ID'],['nickname','New nickname (blank resets it)']]],
  ['role-add','Assign ordinary role',[['member','Member ID'],['role','Role ID']]],
  ['role-remove','Remove ordinary role',[['member','Member ID'],['role','Role ID']]]]],
 ['Roles','/discord-roles',[
  ['role-create','Create role with no permissions',[['name','Role name'],['color','Role colour','color']]],
  ['role-rename','Rename ordinary role',[['role','Role ID'],['name','New name']]]]],
 ['Channels','/discord-channels',[
  ['channel-create','Create channel',[['name','Channel name'],['type','Channel type','type'],['parent','Category ID (optional)']]],
  ['channel-rename','Rename channel',[['channel','Channel ID'],['name','New name']]]]],
 ['Moderation','/discord-moderation',[
  ['timeout','Timeout member',[['member','Member ID'],['minutes','Duration','minutes']],true],
  ['timeout-clear','Remove timeout',[['member','Member ID']]],
  ['kick','Kick member',[['member','Member ID']],true],
  ['ban','Ban member without deleting messages',[['member','Member ID']],true],
  ['unban','Unban by user ID',[['member','User ID']],true]]]
];
const css='<style>.sc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:14px}.sc-grid section{background:#17171a;border:1px solid #39332a;border-radius:14px;padding:16px}.sc-grid details{border-top:1px solid #39332a;padding:12px 0}.sc-grid summary{cursor:pointer;font-weight:650;color:#e1bb75}.sc-grid form{display:grid;gap:10px;padding-top:12px}.sc-grid label{display:grid;gap:5px;color:#c4beb5;font-size:.88rem}.sc-grid input,.sc-grid select{box-sizing:border-box;width:100%;min-width:0;color:#f1eee8;background:#111113;border:1px solid #625038;border-radius:8px;padding:10px}.sc-grid button,.sc-link{background:#e1bb75;color:#241a0c;border-radius:8px;padding:10px 14px}.sc-grid .sc-danger{background:#a84444;color:#fff}.sc-note{padding:12px;background:#231f17;border:1px solid #655032;border-radius:8px;color:#e1bb75}.sc-grid a{background:#30271b;color:#e1bb75;padding:8px 10px}.sc-back{margin-bottom:12px}</style>';
const options=(items)=>items.map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('');
function suggestions({guild,esc,reader=fs.readFileSync}){
 const empty={html:'',available:false};
 let s;try{s=JSON.parse(reader('/var/lib/escapers-server-inventory/inventory.json','utf8'));if(s.guild!==guild||!Array.isArray(s.members)||!Array.isArray(s.roles)||!Array.isArray(s.channels))return empty}catch{return empty}
 const id=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
 const list=(key,items,label)=>'<datalist id="sc-'+key+'">'+items.filter(i=>id(i.id)).slice(0,5000).map(i=>'<option value="'+esc(i.id)+'" label="'+esc(label(i))+'"></option>').join('')+'</datalist>';
 return {available:true,html:list('member',s.members.filter(m=>!m.bot),m=>m.display+' (@'+m.name+')')+list('role',s.roles.filter(r=>!r.managed&&r.id!==guild&&r.position<s.botPosition),r=>r.name)+list('channel',s.channels,c=>c.name)+list('parent',s.channels.filter(c=>c.type===4),c=>c.name)};
}
function field([name,label,type],action,available){
 let input;
 if(type==='type')input='<select name="'+name+'">'+options([['0','Text'],['2','Voice'],['4','Category']])+'</select>';
 else if(type==='minutes')input='<select name="'+name+'">'+options([['5','5 minutes'],['10','10 minutes'],['30','30 minutes'],['60','1 hour'],['1440','1 day'],['10080','7 days']])+'</select>';
 else if(type==='color')input='<input name="'+name+'" type="color" value="#e1bb75" required>';
 else{const optional=name==='parent'||name==='nickname',isId=['member','role','channel','parent'].includes(name);input='<input name="'+name+'" maxlength="'+(isId?20:name==='nickname'?32:100)+'" '+(isId?'inputmode="numeric" pattern="[0-9]{17,20}" '+(available&&action!=='unban'?'list="sc-'+name+'" autocomplete="off" ':''):'')+(optional?'':'required')+'>'}
 return '<label>'+label+input+'</label>';
}
export function controlLink(){return css+'<section class="card"><h2>Server controls</h2><p>Owner-only management for your configured Discord server.</p><a class="sc-link" href="/discord-controls">Open server controls</a></section>'}
export function renderControls({csrf,notice,esc,guild,reader}){
 const selection=suggestions({guild,esc,reader});
 const sections=definitions.map(([title,href,items])=>'<section><h2>'+title+'</h2><p><a href="'+href+'">View inventory</a></p>'+items.map(([action,label,fields,danger])=>'<details><summary>'+label+'</summary><form method="post" action="/discord-controls"><input type="hidden" name="csrf" value="'+esc(csrf)+'"><input type="hidden" name="action" value="'+action+'">'+fields.map(f=>field(f,action,selection.available)).join('')+(danger?'<label>Type CONFIRM to approve<input name="confirm" required pattern="CONFIRM" autocomplete="off"></label>':'')+'<button type="submit"'+(danger?' class="sc-danger"':'')+'>'+label+'</button></form></details>').join('')+'</section>').join('');
 return css+'<a class="sc-back" href="/">Overview</a><h1>Discord server controls</h1><p class="sc-note">Test-server owner only. IDs are checked against the configured server and current bot permissions. Privileged roles and members are protected. All actions are live; check the target carefully. The inventory can take five minutes to refresh.</p>'+(notice?'<p class="sc-note" role="status">'+esc(notice)+'</p>':'')+'<div class="sc-grid">'+sections+'</div>'+selection.html+'<p class="sc-note">'+(selection.available?'Type a name or ID to choose from the latest inventory. New members, channels and roles may take five minutes to appear. Unban still uses a user ID.':'Inventory unavailable; enter IDs manually.')+'</p><p>Role permissions, channel access overwrites and deletions are not supported in this release. Use Discord for those settings.</p>';
}
export function sendControl(token,action,fields){
 return new Promise((resolve,reject)=>{
  const body=JSON.stringify({action,fields});
  const request=http.request({socketPath:socket,path:'/action',method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)},signal:AbortSignal.timeout(65000)},async response=>{
   try{const parts=[];let length=0;for await(const chunk of response){length+=chunk.length;if(length>2048)throw Error();parts.push(chunk)}const {message}=JSON.parse(Buffer.concat(parts).toString('utf8'));if(typeof message!=='string')throw Error();resolve(message)}catch(e){reject(e)}
  });
  request.on('error',reject);request.end(body);
 });
}
