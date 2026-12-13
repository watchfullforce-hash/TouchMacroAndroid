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
const workspace="<style>.esc-primary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;border:1px solid #302e2b;background:#141416;border-radius:12px;padding:6px;margin:0 0 18px}.esc-primary a{display:block;text-align:center;text-decoration:none;background:transparent;color:#b7b1a8;border:1px solid transparent;border-radius:8px;padding:12px 6px;font:650 .9rem/1.2 system-ui,sans-serif;white-space:normal}.esc-primary a[aria-current=true]{background:#30271b;color:#e1bb75;border-color:#624d2d}.esc-primary a:hover{color:#f4f1eb;background:#242124}.esc-primary a:focus-visible{outline:2px solid #e1bb75;outline-offset:2px}@media(max-width:420px){.esc-primary{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}.esc-primary a{font-size:.82rem;padding:10px 4px}}</style><nav class=\"esc-primary\" aria-label=\"Main navigation\"><a href=\"/\">Overview</a><a href=\"/clan-hub\">Clan</a><a href=\"/discord-hub\" aria-current=\"true\">Discord</a><a href=\"/administration-hub\">Administration</a></nav>";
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
 return css+'<div class="portal-crumb"><a href="/discord-hub">‹ Discord</a></div><h1>Server controls</h1><p class="sc-note">Owner only · Live changes to the configured test server. Protected members and roles cannot be edited. Inventory refreshes every five minutes.</p>'+(notice?'<p class="sc-note" role="status">'+esc(notice)+'</p>':'')+'<div class="sc-grid">'+sections+'</div>'+selection.html+'<p class="sc-note">'+(selection.available?'Type a name or ID to choose from the latest inventory. New members, channels and roles may take five minutes to appear. Unban still uses a user ID.':'Inventory unavailable; enter IDs manually.')+'</p><p>For direct editing, ordinary permissions and channel organisation, use the Members, Roles and Channels pages. Staff permissions, channel deletion and channel access overrides remain in Discord.</p>';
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


const bingoCatalog=[["Bandos chestplate","General Graardor"],["Bandos tassets","General Graardor"],["Bandos boots","General Graardor"],["Bandos hilt","General Graardor"],["Zamorakian spear","K'ril Tsutsaroth"],["Zamorak hilt","K'ril Tsutsaroth"],["Armadyl helmet","Kree'arra"],["Armadyl chestplate","Kree'arra"],["Armadyl chainskirt","Kree'arra"],["Saradomin hilt","Commander Zilyana"],["Armadyl crossbow","Commander Zilyana"],["Berserker ring","Dagannoth Rex"],["Warrior ring","Dagannoth Rex"],["Archers ring","Dagannoth Supreme"],["Seers ring","Dagannoth Prime"],["Ring of the gods","Calvar'ion / Vet'ion"],["Treasonous ring","Spindel / Venenatis"],["Tyrannical ring","Artio / Callisto"],["Voidwaker blade","Calvar'ion / Vet'ion"],["Voidwaker gem","Spindel / Venenatis"],["Voidwaker hilt","Artio / Callisto"],["Dragon pickaxe","Wilderness bosses / KQ"],["Tanzanite fang","Zulrah"],["Magic fang","Zulrah"],["Serpentine visage","Zulrah"],["Uncut onyx","Zulrah"],["Dragonbone necklace","Vorkath"],["Draconic visage","Dragon bosses"],["Skeletal visage","Vorkath"],["Primordial crystal","Cerberus"],["Pegasian crystal","Cerberus"],["Eternal crystal","Cerberus"],["Smouldering stone","Cerberus"],["Abyssal whip","Abyssal demons"],["Abyssal dagger","Abyssal Sire / demons"],["Occult necklace","Smoke devils"],["Kraken tentacle","Kraken"],["Dragon harpoon","Tempoross / Wyrms"],["Dragon axe","Dagannoth Kings / Wintertodt"],["Tome of fire (empty)","Wintertodt"],["Tome of water (empty)","Tempoross"],["Black tourmaline core","Grotesque Guardians"],["Granite hammer","Grotesque Guardians"],["Dharok's greataxe","Barrows"],["Guthan's warspear","Barrows"],["Ahrim's robetop","Barrows"],["Karil's leathertop","Barrows"],["Verac's flail","Barrows"],["Torag's platebody","Barrows"],["Lightbearer","Tombs of Amascut"],["Osmumten's fang","Tombs of Amascut"],["Dragon warhammer","Lizardman shamans"],["Dragon boots","Spiritual mages"],["Zenyte shard","Demonic gorillas"],["Basilisk jaw","Basilisk knights"],["Crystal armour seed","Gauntlet"]];
const bValid=v=>typeof v==='string'&&/^[a-f0-9]{24}$/.test(v);
const bSnow=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
const bStyle='<style>.b-wrap{--gold:#e1bb75;--surface:#17171a;--line:#39332a;color:#f4f1eb}.b-wrap h1{margin:10px 0}.b-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:14px 0}.b-wrap a,.b-wrap button{background:#30271b;border:1px solid #6c5431;color:var(--gold);padding:10px 13px;border-radius:8px;font-size:.9rem}.b-wrap .b-primary{background:var(--gold);color:#241a0c}.b-wrap .b-danger{background:#873d3d;color:#fff;border-color:#ad5656}.b-panel{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:15px;margin:12px 0;min-width:0}.b-wrap label{display:grid;gap:4px;font-size:.83rem;color:#bbb3a5}.b-wrap input,.b-wrap select{width:100%;min-width:0;border:1px solid #665032;background:#101012;color:#eee;padding:9px;border-radius:8px;font:inherit}.b-form{display:grid;gap:9px;margin:12px 0}.b-grid{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:6px}.b-tile{min-width:0;border:1px solid #69563c;background:#282216;border-radius:8px;padding:6px;text-align:center;display:flex;flex-direction:column;justify-content:center;align-items:center;gap:4px;min-height:115px;color:#eee;font-size:.75rem;overflow-wrap:anywhere}.b-tile img{width:40px;height:40px;object-fit:contain;image-rendering:pixelated}.b-tile strong{font-size:clamp(.65rem,1.5vw,.9rem);line-height:1.2}.b-tile small{color:#d7c3a1;font-size:.68rem}.b-tile.done{border-color:#548b60;background:#203a28}.b-tile form{width:100%;margin:0}.b-tile button{padding:5px 3px;font-size:.7rem;width:100%}.b-tile .b-claim{background:transparent;border:0;padding:0;color:inherit;display:flex;flex-direction:column;align-items:center;gap:4px;width:100%}.b-tile .b-claim:hover{outline:2px solid var(--gold)}.b-score{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:10px}.b-score h3{margin:0;color:var(--gold);display:flex;justify-content:space-between;gap:8px}.b-score table td:last-child,.b-score table th:last-child{text-align:right}.b-wrap summary{cursor:pointer;color:var(--gold);font-weight:650;padding:8px 0}.b-wrap details{margin:8px 0}.b-wrap .b-note{font-size:.82rem;color:#b7b1a8}.b-wrap .b-feedback{border:1px solid #8a6b3d;background:#2a241a;padding:12px;border-radius:8px;color:#f0d49d}.b-editor{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,235px),1fr));gap:10px}.b-member{display:flex;gap:8px;align-items:center;justify-content:space-between;border-top:1px solid var(--line);padding:7px 0}.b-member form{margin:0}.b-member button{font-size:.75rem;padding:5px 8px}@media(max-width:440px){.b-grid{gap:4px}.b-tile{min-height:95px;padding:4px;font-size:.65rem}.b-tile img{width:29px;height:29px}.b-tile small{font-size:.61rem}.b-tile button{font-size:.63rem}.b-wrap .b-bar a{padding:8px}.b-wrap .b-panel{padding:10px}}</style>';
const wizardStyle='<style>.b-wizard{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin:15px 0}.b-wizard a{padding:10px 4px;text-align:center;font-size:.79rem;white-space:normal}.b-wizard a[aria-current="step"]{background:#e1bb75;color:#241a0c;font-weight:700}.b-wizard small{display:block;font-size:.67rem;opacity:.75}.b-next{display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;margin:15px 0}.b-next a{flex:1;text-align:center}.b-counts{display:flex;flex-wrap:wrap;gap:10px;color:#b7b1a8;font-size:.85rem}.b-event-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.b-event-row>div{flex:1;min-width:130px}.b-event-row h2{font-size:1.1rem;margin:0 0 5px}.b-event-row p{margin:0;font-size:.8rem}.b-tile a.b-select-tile{background:transparent;border:0;color:inherit;display:flex;flex-direction:column;gap:4px;align-items:center;padding:0;width:100%;text-decoration:none}.b-tile.selected{outline:2px solid #e1bb75}.b-wrap .b-panel h2{font-size:1.12rem;margin:0 0 12px}.b-wrap .b-section{font-size:1.05rem;margin:20px 0 8px}.b-wrap .b-heading{font-size:1.8rem;overflow-wrap:anywhere}.b-tile small{line-height:1.15}.b-tile strong{overflow-wrap:anywhere}.b-wrap .b-form input[type=color]{height:42px;padding:4px}.b-summary-row{display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid #39332a;padding:8px 0;font-size:.9rem}.b-wrap .b-muted{color:#b7b1a8;font-size:.82rem}.b-wrap a.b-block{display:block;text-align:center}.b-wrap .b-primary{font-weight:650}.b-tile .b-locked{color:#d5d1ca}.b-wrap .b-score{margin-top:8px}.b-wrap .b-tile img{max-width:100%}</style>';
export function renderBingo({payload,esc,csrf,notice,url,guild,reader=fs.readFileSync}){
 const result=payload?.data,own=result?.owner===true,e=result?.event;
 const get=k=>url.searchParams.get(k);
 const h=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
 const opts=(items,selected='')=>items.map(([v,t])=>'<option value="'+esc(v)+'"'+(String(v)===String(selected)?' selected':'')+'>'+esc(t)+'</option>').join('');
 const sel=(name,label,items,current)=>'<label>'+label+'<select name="'+name+'" required>'+opts(items,current)+'</select></label>';
 const input=(name,label,value='',extra='')=>'<label>'+label+'<input name="'+name+'" value="'+esc(value)+'" '+extra+'></label>';
 const confirm=input('confirm','Type CONFIRM to approve','','required pattern="CONFIRM" autocomplete="off"');
 const draft=e?.status==='draft',live=e?.status==='live';
 const step=own&&e?(['teams','board','send','manage','delete'].includes(get('step'))?get('step'):draft?'teams':''):'';
 const selected=step==='board'&&/^\d{1,2}$/.test(get('tile')||'')&&Number(get('tile'))<e.tiles.length?Number(get('tile')):-1;
 const form=(action,fields,caption,hidden={},cls='')=>'<form method="post" action="/bingo" class="b-form">'+h('csrf',csrf)+h('action',action)+(e?h('event',e.id):'')+(step?h('returnStep',step):'')+(selected>=0?h('returnTile',selected):'')+Object.entries(hidden).map(([k,v])=>h(k,v)).join('')+fields+'<button class="'+cls+'" type="submit">'+caption+'</button></form>';
 const panel=(title,body)=>'<section class="b-panel"><h2>'+title+'</h2>'+body+'</section>';
 const details=(title,body)=>'<details><summary>'+title+'</summary>'+body+'</details>';
 const a=(href,label,cls='')=>'<a class="'+cls+'" href="'+esc(href)+'">'+label+'</a>';
 const note=notice?'<p class="b-feedback" role="status">'+esc(notice)+'</p>':'';
 const nav=e||get('new')==='1'?'<div class="portal-crumb">'+a('/bingo','‹ Bingo events')+'</div>':'';
 const wrap=body=>bStyle+wizardStyle+'<style>body.portal .b-wrap .b-delete-link,.b-wrap .b-delete-link{background:transparent;border-color:#805054;color:#e5a3a7;font-weight:600;font-size:.8rem;padding:8px 10px}body.portal .b-wrap .b-delete-link:hover{background:#382125}.b-event-row .b-delete-link{margin-left:auto}</style>'+'<div class="b-wrap">'+nav+note+body+'<p class="b-note">Unofficial clan tool. Item images: OSRS Wiki / Jagex. Created using intellectual property belonging to Jagex Limited under the terms of Jagex’s Fan Content Policy.</p></div>';
 if(!result)return wrap('<h1>Bingo unavailable</h1><p>'+esc(payload?.message||'Could not load this event. Sign in using your Discord account.')+'</p>');
 if(!e){
  if(own&&get('new')==='1')return wrap('<p class="b-muted">Step 1 of 4 · Create</p><h1 class="b-heading">Create a board</h1>'+panel('Event name',form('bingo-create',input('title','Name of your bingo event','','required maxlength="80" placeholder="Weekend clan bingo"')+h('size','4')+h('teams','2')+h('points','1'),'Continue to teams',{},'b-primary'))+a('/bingo','Cancel'));
  const rows=result.events.map(x=>'<section class="b-panel b-event-row"><div><h2>'+esc(x.title)+'</h2><p>'+esc(x.status.toUpperCase())+' · '+x.size+' × '+x.size+' · '+x.teams+' teams</p></div>'+a('/bingo?event='+x.id,x.status==='draft'?'Continue setup':'Open board','b-primary')+(own&&x.status!=='draft'?a('/bingo?event='+x.id+'&step=manage','Manage'):'')+(own?a('/bingo?event='+x.id+'&step=delete','Delete Board','b-delete-link'):'')+'</section>').join('');
  return wrap('<h1 class="b-heading">OSRS Bingo</h1>'+(own?a('/bingo?new=1','+ Create Board','b-primary b-block'):'')+'<h2 class="b-section">Your events</h2>'+(rows||'<p>No bingo events yet.</p>'));
 }
 const link='/bingo?event='+e.id,stepLink=s=>link+'&step='+s;
 if(own&&step==='delete'){
  if(live)return wrap('<h1 class="b-heading">Delete Board</h1>'+panel(esc(e.title),'<p>This competition is live. Close it first to prevent accidental loss of active scores.</p>'+a(stepLink('manage'),'Manage / close event','b-primary b-block'))+a('/bingo','Cancel'));
  if(!draft&&e.status!=='closed')return wrap('<h1>Delete Board</h1><p>This board cannot be deleted.</p>'+a('/bingo','Back to events'));
  return wrap('<h1 class="b-heading">Delete Board</h1>'+panel(esc(e.title),'<p class="b-feedback">This permanently removes the board, teams, claims and scores from the website. It cannot be undone here.</p>'+(e.status==='closed'?'<p class="b-note">Existing Discord announcements are not removed. Their board links will no longer work.</p>':'')+form('bingo-delete',confirm,'Permanently delete board',{},'b-danger')+a('/bingo','Cancel','b-block')));
 }
 const title='<h1 class="b-heading">'+esc(e.title)+'</h1><p class="b-counts">'+esc(e.status.toUpperCase())+' · '+e.size+' × '+e.size+' · '+e.teams.length+' teams'+(result.myTeam>=0?' · Your team: '+esc(e.teams[result.myTeam].name):'')+'</p>';
 let inv={members:[],channels:[]};if(own){try{const s=JSON.parse(reader('/var/lib/escapers-server-inventory/inventory.json','utf8'));if(s.guild===guild)inv={members:Array.isArray(s.members)?s.members:[],channels:Array.isArray(s.channels)?s.channels:[]}}catch{}}
 const channels=inv.channels.filter(c=>bSnow(c.id)&&[0,5].includes(c.type)).map(c=>[c.id,'#'+c.name]);
 const d=e.discord||{enabled:false,announcements:false,channel:'',message:'',lastError:''};
 if(d.channel&&!channels.some(([id])=>id===d.channel))channels.push([d.channel,'Unavailable channel — reselect']);
 const channelOptions=[['','Choose a channel'],...channels];
 const announceOptions=[['1','On — announce drops'],['0','Off — progress only']];
 const publishForm=()=>form('bingo-publish-discord',sel('channel','Discord channel',channelOptions,d.channel)+sel('announcements','Drop announcements',announceOptions,e.discord?.announcements===false?'0':'1'),'Publish to Discord',{},'b-primary');
 const wizard='<nav class="b-wizard" aria-label="Board setup">'+[['teams','2 · Teams'],['board','3 · Board'],['send','4 · Send']].map(([s,t])=>'<a href="'+esc(stepLink(s))+'"'+(step===s?' aria-current="step"':'')+'>'+t+'</a>').join('')+'</nav>';
 const managementNav='<div class="portal-crumb">'+a(link,'‹ View board')+a(stepLink('manage'),'Manage event')+'</div>';
 const tileImg=tile=>'<img loading="lazy" src="https://oldschool.runescape.wiki/images/'+encodeURIComponent(tile.name.replace(/ /g,'_')+'.png')+'" alt="">';
 const tileContent=tile=>tileImg(tile)+'<strong>'+esc(tile.name)+'</strong><small>'+esc(tile.source)+'</small><strong>'+tile.points+' pt'+(tile.points!==1?'s':'')+'</strong>';
 const scored=i=>e.claims.some(row=>!!row[i]);
 const teamOpts=e.teams.map((t,i)=>[String(i),t.name]);
 const editOpen=draft||live;
 if(own&&step==='teams'){
  const q=(get('q')||'').slice(0,80).trim();
  const members=inv.members.filter(m=>bSnow(m.id)&&!m.bot&&[m.display,m.name,m.id].some(x=>String(x||'').toLowerCase().includes(q.toLowerCase()))).sort((a,b)=>String(a.display||a.name).localeCompare(String(b.display||b.name)));
  const eligible=live?members.filter(m=>!e.teams.some(t=>t.members.some(x=>x.id===m.id))):members;
  const assign=editOpen&&(draft||e.shared===true)?'<form method="get" action="/bingo" class="b-form">'+h('event',e.id)+h('step','teams')+input('q','Search Discord members',q,'maxlength="80" placeholder="Name or username"')+'<button>Search</button></form><p class="b-muted">'+eligible.length+' available'+(eligible.length>100?' · Narrow the search to see more':'')+'</p>'+(eligible.length?form('bingo-assign',sel('member','Discord member',eligible.slice(0,100).map(m=>[m.id,String(m.display||m.name)+' (@'+m.name+')']))+sel('team','Team',teamOpts),draft?'Assign / move member':'Add member',{},'b-primary'):'<p>No available matching members.</p>'):'<p>New player assignment is unavailable for this event.</p>';
  const count=draft?panel('How many teams?',form('bingo-teams',sel('teams','Number of teams',[['2','2 teams'],['3','3 teams'],['4','4 teams']],e.teams.length),'Save team count',{},'b-primary')):'';
  const teamRows=e.teams.map((t,i)=>'<section class="b-panel" style="border-left:4px solid '+bingoColorsafe(t.color)+'"><h2>'+esc(t.name)+' · '+t.members.length+' players</h2>'+(editOpen?details('Edit name and colour',form('bingo-team',input('name','Name',t.name,'required maxlength="32"')+input('color','Team colour',bingoColorsafe(t.color),'type="color"'),'Save team',{team:i})):'')+(t.members.map(m=>'<div class="b-member"><span>'+esc(m.name)+'</span>'+(draft?form('bingo-remove','','Remove',{member:m.id}):'')+'</div>').join('')||'<p class="b-muted">No members assigned.</p>')+'</section>').join('');
  return wrap(title+(draft?wizard:managementNav)+count+panel('Assign players', '<p class="b-note">'+(draft?'Optional now — you can add players after publishing.':'Add unassigned players without changing existing scores.')+'</p>'+assign)+teamRows+'<div class="b-next">'+a('/bingo','Back to events')+a(stepLink('board'),draft?'Continue to board':'Edit board','b-primary')+'</div>');
 }
 if(own&&step==='board'){
  const setup=draft?panel('Board configuration',form('bingo-configure',sel('size','Size',[['3','3 × 3'],['4','4 × 4'],['5','5 × 5']],e.size)+input('points','Points per random tile',e.tiles[0]?.points||1,'type="number" min="1" max="100" required')+'<p class="b-note">Generate replaces all draft tiles. Individual points can be edited below.</p>','Generate random board',{},'b-primary')):'<p class="b-note">Board size is locked after publishing. You may edit a tile only if no team has claimed it.</p>';
  const board='<div class="b-grid" style="--n:'+e.size+'">'+e.tiles.map((tile,i)=>'<div class="b-tile'+(i===selected?' selected':'')+(scored(i)?' done':'')+'">'+(editOpen&&!scored(i)?a(stepLink('board')+'&tile='+i+'#tile-editor',tileContent(tile),'b-select-tile'):tileContent(tile)+'<small class="b-locked">Locked</small>')+'</div>').join('')+'</div>';
  const editor=selected>=0&&editOpen&&!scored(selected)?'<div id="tile-editor">'+panel('Edit tile '+(selected+1),form('bingo-tile',sel('item','OSRS item',bingoCatalog.map(([n,s])=>[n,n+' · '+s]),e.tiles[selected].name)+input('points','Points',e.tiles[selected].points,'type="number" min="1" max="100" required'),'Save tile',{tile:selected},'b-primary'))+'</div>':'';
  return wrap(title+(draft?wizard:managementNav)+setup+panel('Board preview','<p class="b-note">Tap any editable tile to change its item and points.</p>'+board)+editor+'<div class="b-next">'+a(stepLink('teams'),'Back to teams')+a(stepLink('send'),draft?'Continue to send':'Discord settings','b-primary')+'</div>');
 }
 if(own&&step==='send'){
  const current=d.message&&d.channel?a('https://discord.com/channels/'+guild+'/'+d.channel+'/'+d.message,'Open Discord post','b-block'):'<p class="b-note">No confirmed Discord post yet.</p>';
  const status=d.lastError?'<p class="b-feedback">'+esc(d.lastError)+'</p>':'';
  const settings=form('bingo-discord',sel('enabled','Progress updates',[['0','Disabled'],['1','Enabled']],d.enabled?'1':'0')+sel('channel','Discord channel',channelOptions,d.channel)+sel('announcements','Drop announcements',announceOptions,d.announcements?'1':'0')+confirm,'Save Discord settings',{},'b-primary');
  const sync=!draft&&d.enabled?form('bingo-sync',confirm,'Refresh Discord post'):'';
  const summary='<div class="b-summary-row"><span>Teams</span><strong>'+e.teams.length+'</strong></div><div class="b-summary-row"><span>Assigned players</span><strong>'+e.teams.reduce((n,t)=>n+t.members.length,0)+'</strong></div><div class="b-summary-row"><span>Board</span><strong>'+e.size+' × '+e.size+'</strong></div><div class="b-summary-row"><span>Maximum points per team</span><strong>'+e.tiles.reduce((n,t)=>n+t.points,0)+'</strong></div>';
  return wrap(title+(draft?wizard:managementNav)+panel('Ready to send',summary)+(draft||live?panel(draft?'Publish to Discord':'Send / update Discord post','<p>Posts a styled Discord standings card with an Open Bingo Board button. Clan members can view; assigned players can claim drops. The bot needs Embed Links permission in this channel.</p>'+publishForm()):'')+(!draft?panel('Discord settings',current+status+details('Change notification settings',settings)+details('Refresh progress',sync)):'')+(draft?details('Website only / advanced',form('bingo-publish',confirm,'Publish website only')+a(stepLink('delete'),'Delete Board','b-delete-link')):'')+'<div class="b-next">'+a(stepLink('board'),'Back to board')+a(draft?'/bingo':link,draft?'Save and exit':'View board')+'</div>');
 }
 if(own&&step==='manage'){
  const rename=editOpen?form('bingo-title',input('title','Event name',e.title,'required maxlength="80"'),'Save name'):'';
  const correct=e.teams.map((team,i)=>e.claims[i].map((c,j)=>c?form('bingo-correct','<p>'+esc(team.name)+' · '+esc(e.tiles[j].name)+' · '+esc(team.members.find(m=>m.id===c.member)?.name||'Member')+'</p>'+confirm,'Remove claim',{team:i,tile:j},'b-danger'):'').join('')).join('');
  return wrap(title+a(link,'View board','b-block')+panel('Manage board',rename+'<div class="b-next">'+a(stepLink('teams'),'Teams & players')+a(stepLink('board'),'Tiles & points')+a(stepLink('send'),'Discord & sharing')+'</div>')+panel('Event link',input('share','Copy event link','https://escapers-clan.duckdns.org'+link,'readonly'))+panel('Advanced',details('Correct a drop',correct||'<p>No claims to correct.</p>')+(live?details('Close event',form('bingo-close',confirm,'Close event',{},'b-danger')):'')+((draft||e.status==='closed')?a(stepLink('delete'),'Delete Board','b-delete-link'):'')));
 }
 // Player-facing board: no setup forms mixed into the competition.
 const teamQuery=get('team'),shown=teamQuery!==null&&/^[0-3]$/.test(teamQuery)&&Number(teamQuery)<e.teams.length?Number(teamQuery):result.myTeam>=0?result.myTeam:0;
 const t=e.teams[shown],claims=e.claims[shown];
 const switcher='<div class="b-bar">'+e.teams.map((t,i)=>a(link+'&team='+i,esc(t.name),i===shown?'b-primary':'')).join('')+a(link+'&team='+shown,'Refresh')+'</div>';
 const grid='<div class="b-grid" style="--n:'+e.size+'">'+e.tiles.map((tile,i)=>{
  const c=claims[i],canClaim=live&&result.myTeam===shown&&!c,canUndo=live&&result.myTeam===shown&&c?.member===result.actor;
  const content=tileContent(tile)+(c?'<small>✓ '+esc(t.members.find(m=>m.id===c.member)?.name||'Member')+'</small>':'');
  const claimForm=canClaim?'<form method="post" action="/bingo">'+h('csrf',csrf)+h('action','bingo-claim')+h('event',e.id)+h('tile',i)+h('revision',tile.revision||0)+'<button type="submit" class="b-claim" aria-label="Claim '+esc(tile.name)+'">'+content+'<small>Tap to claim</small></button></form>':content;
  return '<div class="b-tile'+(c?' done':'')+'">'+claimForm+(canUndo?form('bingo-undo','','Undo my drop',{tile:i}):'')+'</div>';
 }).join('')+'</div>';
 const scores='<div class="b-score">'+result.standings.map((x,i)=>'<section class="b-panel" style="border-top:3px solid '+bingoColorsafe(x.color)+'"><h3><span>'+esc(x.name)+'</span><span>'+x.points+' pts</span></h3><p>#'+(i+1)+' · '+x.completed+'/'+e.tiles.length+' tiles</p><table><thead><tr><th>Player</th><th>Drops</th><th>Points</th></tr></thead><tbody>'+x.members.map(m=>'<tr><td>'+esc(m.name)+'</td><td>'+m.drops+'</td><td>'+m.points+'</td></tr>').join('')+'</tbody></table></section>').join('')+'</div><p>Total across all teams: <strong>'+result.standings.reduce((s,t)=>s+t.points,0)+' points</strong></p>';
 return wrap(title+(own?a(stepLink('manage'),'Manage Board','b-primary b-block'):'')+switcher+panel(esc(t.name)+' board',grid+'<p class="b-note">'+(live?result.myTeam<0?'You are viewing the board. An administrator must assign you to a team before you can claim drops.':'Tap a tile to claim a drop for your own team. Claims are self-reported.':'Event closed.')+'</p>')+'<h2 class="b-section">Leaderboard</h2>'+scores);
}
function bingoColorsafe(c){return typeof c==='string'&&/^#[a-fA-F0-9]{6}$/.test(c)?c:'#e1bb75'}
export function sendBingo(token,action,fields){
 return new Promise((resolve,reject)=>{
  const body=JSON.stringify({action,fields});
  const request=http.request({socketPath:'/var/lib/escapers-clan-events/manage.sock',path:'/action',method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)},signal:AbortSignal.timeout(45000)},async response=>{
   try{let size=0;const parts=[];for await(const chunk of response){size+=chunk.length;if(size>524288)throw Error('Oversized bingo response');parts.push(chunk)}const payload=JSON.parse(Buffer.concat(parts).toString('utf8'));if(typeof payload.message!=='string')throw Error('Invalid bingo response');resolve({ok:response.statusCode===200,message:payload.message,data:payload.data});}catch(e){reject(e)}
  });request.on('error',reject);request.end(body);
 });
}
