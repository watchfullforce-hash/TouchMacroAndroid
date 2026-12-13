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
 return css+workspace+'<h1>Server controls</h1><p><a href="/discord-hub">Discord tools</a></p><p class="sc-note">Owner only · Live changes to the configured test server. Protected members and roles cannot be edited. Inventory refreshes every five minutes.</p>'+(notice?'<p class="sc-note" role="status">'+esc(notice)+'</p>':'')+'<div class="sc-grid">'+sections+'</div>'+selection.html+'<p class="sc-note">'+(selection.available?'Type a name or ID to choose from the latest inventory. New members, channels and roles may take five minutes to appear. Unban still uses a user ID.':'Inventory unavailable; enter IDs manually.')+'</p><p>For direct editing, ordinary permissions and channel organisation, use the Members, Roles and Channels pages. Staff permissions, channel deletion and channel access overrides remain in Discord.</p>';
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
export function renderBingo({payload,esc,csrf,notice,url,guild,reader=fs.readFileSync}){
 const result=payload?.data;
 const own=result?.owner===true;
 const e=result?.event;
 const h=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
 const opts=(items,selected='')=>items.map(([value,label])=>'<option value="'+esc(value)+'"'+(String(value)===String(selected)?' selected':'')+'>'+esc(label)+'</option>').join('');
 const sel=(name,label,items,current)=>'<label>'+label+'<select name="'+name+'" required>'+opts(items,current)+'</select></label>';
 const input=(name,label,value='',extra='')=>'<label>'+label+'<input name="'+name+'" value="'+esc(value)+'" '+extra+'></label>';
 const confirm=input('confirm','Type CONFIRM to approve','','required pattern="CONFIRM" autocomplete="off"');
 const form=(action,fields,caption,hidden={},cls='')=>'<form method="post" action="/bingo" class="b-form">'+h('csrf',csrf)+h('action',action)+(e?h('event',e.id):'')+Object.entries(hidden).map(([k,v])=>h(k,v)).join('')+fields+'<button class="'+cls+'" type="submit">'+caption+'</button></form>';
 const panel=(title,body)=>'<section class="b-panel"><h2>'+title+'</h2>'+body+'</section>';
 const details=(title,body)=>'<details><summary>'+title+'</summary>'+body+'</details>';
 const note=notice?'<p class="b-feedback" role="status">'+esc(notice)+'</p>':'';
 const nav='<div class="b-bar"><a href="/bingo">Bingo events</a>'+(own?'<a href="/clan-hub">Clan tools</a>':'')+'<form method="post" action="/logout"><button>Sign out</button></form></div>';
 const wrap=body=>bStyle+'<div class="b-wrap">'+nav+note+body+'<p class="b-note">Unofficial clan tool. Item images: OSRS Wiki / Jagex. Created using intellectual property belonging to Jagex Limited under the terms of Jagex’s Fan Content Policy.</p></div>';
 if(!result)return wrap('<h1>Bingo unavailable</h1><p>'+esc(payload?.message||'Could not load this event. Sign in using an assigned Discord account.')+'</p>');
 if(!e){
  const rows=result.events.map(x=>'<section class="b-panel"><h2>'+esc(x.title)+'</h2><p>'+x.size+' × '+x.size+' · '+x.teams+' teams · '+esc(x.status)+'</p><a href="/bingo?event='+esc(x.id)+'">Open board</a></section>').join('');
  const create=own?panel('Create a random board',form('bingo-create',input('title','Event name','','required maxlength="80"')+sel('size','Board size',[['3','3 × 3'],['4','4 × 4'],['5','5 × 5']],'4')+sel('teams','Number of teams',[['2','2'],['3','3'],['4','4']],'2')+input('points','Default points per tile','1','type="number" min="1" max="100" required'),'Generate board',{},'b-primary')):'';
  return wrap('<h1>OSRS Bingo</h1><p>Choose an event to view the board and standings.</p>'+create+(rows||'<p>No bingo events available for your account.</p>'));
 }
 const link='/bingo?event='+e.id;
 let discordChannels=[];
 if(own){try{const inv=JSON.parse(reader('/var/lib/escapers-server-inventory/inventory.json','utf8'));if(inv.guild===guild&&Array.isArray(inv.channels))discordChannels=inv.channels.filter(c=>bSnow(c.id)&&[0,5].includes(c.type)).map(c=>[c.id,'#'+c.name])}catch{}}
 const publishForm=()=>form('bingo-publish-discord',sel('channel','Publish to Discord channel',[['','Choose a channel'],...discordChannels],e.discord?.channel||'')+sel('announcements','Drop announcements',[['1','On — announce drops'],['0','Off — progress only']],e.discord?.announcements===false?'0':'1'),'Publish to Discord',{},'b-primary');
 const teamQuery=url.searchParams.get('team');
 const shown=teamQuery!==null&&/^[0-3]$/.test(teamQuery)&&Number(teamQuery)<e.teams.length?Number(teamQuery):result.myTeam>=0?result.myTeam:0;
 const t=e.teams[shown],claims=e.claims[shown],draft=e.status==='draft',live=e.status==='live';
 const switcher='<div class="b-bar">'+e.teams.map((t,i)=>'<a '+(i===shown?'class="b-primary" aria-current="true" ':'')+'href="'+link+'&amp;team='+i+'">'+esc(t.name)+'</a>').join('')+'<a href="'+link+'&amp;team='+shown+'">Refresh standings</a></div>';
 const itemContent=(tile,claim)=>'<img loading="lazy" src="https://oldschool.runescape.wiki/images/'+encodeURIComponent(tile.name.replace(/ /g,'_')+'.png')+'" alt=""><strong>'+esc(tile.name)+'</strong><small>'+esc(tile.source)+'</small><strong>'+tile.points+' pt'+(tile.points!==1?'s':'')+'</strong>'+(claim?'<small>✓ '+esc(t.members.find(m=>m.id===claim.member)?.name||'Member')+'</small>':'');
 const grid='<div class="b-grid" style="--n:'+e.size+'">'+e.tiles.map((tile,i)=>{
  const c=claims[i],canClaim=live&&result.myTeam===shown&&!c,canUndo=live&&result.myTeam===shown&&c?.member===result.actor;
  const content=itemContent(tile,c);
  const claimForm=canClaim?'<form method="post" action="/bingo">'+h('csrf',csrf)+h('action','bingo-claim')+h('event',e.id)+h('tile',i)+'<button type="submit" class="b-claim" aria-label="Claim '+esc(tile.name)+'">'+content+'<small>Tap to claim</small></button></form>':content;
  const undo=canUndo?form('bingo-undo','','Undo my drop',{tile:i}):'';
  return '<div class="b-tile'+(c?' done':'')+'">'+claimForm+undo+'</div>';
 }).join('')+'</div>';
 const scores='<div class="b-score">'+result.standings.map((x,i)=>'<section class="b-panel" style="border-top:3px solid '+bingoColorsafe(x.color)+'"><h3><span>'+esc(x.name)+'</span><span>'+x.points+' pts</span></h3><p>#'+(i+1)+' · '+x.completed+'/'+e.tiles.length+' tiles</p><table><thead><tr><th>Player</th><th>Drops</th><th>Points</th></tr></thead><tbody>'+x.members.map(m=>'<tr><td>'+esc(m.name)+'</td><td>'+m.drops+'</td><td>'+m.points+'</td></tr>').join('')+'</tbody></table></section>').join('')+'</div><p>Total across all teams: <strong>'+result.standings.reduce((s,t)=>s+t.points,0)+' points</strong></p>';
 let admin='';
 if(own&&(draft||live&&e.shared===true)){
  let members=[];try{const s=JSON.parse(reader('/var/lib/escapers-server-inventory/inventory.json','utf8'));if(s.guild===guild&&Array.isArray(s.members))members=s.members.filter(m=>bSnow(m.id)&&!m.bot)}catch{}
  const q=(url.searchParams.get('q')||'').slice(0,80).trim(),matches=members.filter(m=>[m.display,m.name,m.id].some(x=>String(x||'').toLowerCase().includes(q.toLowerCase()))).sort((a,b)=>String(a.display).localeCompare(String(b.display)));
  const teamOpts=e.teams.map((t,i)=>[String(i),t.name]);
  const eligibleMembers=live?matches.filter(m=>!e.teams.some(t=>t.members.some(x=>x.id===m.id))):matches;
  const assignment='<form method="get" action="/bingo" class="b-form">'+h('event',e.id)+input('q','Search Discord members',q,'maxlength="80" placeholder="Name or username"')+'<button>Search</button></form><p>'+matches.length+' matches'+(matches.length>100?' (first 100 shown; narrow search)':'')+'</p>'+(eligibleMembers.length?form('bingo-assign',sel('member','Discord member',eligibleMembers.slice(0,100).map(m=>[m.id,String(m.display||m.name)+' (@'+m.name+')']))+sel('team','Assign to team',teamOpts),'Assign / move member',{},'b-primary'):'<p>No matching members in the latest inventory.</p>');
  const teams='<div class="b-editor">'+e.teams.map((t,i)=>panel(esc(t.name),form('bingo-team',input('name','Team name',t.name,'required maxlength="32"'),'Save name',{team:i})+t.members.map(m=>'<div class="b-member"><span>'+esc(m.name)+'</span>'+form('bingo-remove','','Remove',{member:m.id})+'</div>').join(''))).join('')+'</div>';
  const tileEditor='<div class="b-editor">'+e.tiles.map((tile,i)=>details('Tile '+(i+1)+' · '+esc(tile.name),form('bingo-tile',sel('item','Item',bingoCatalog.map(([n,s])=>[n,n+' · '+s]),tile.name)+input('points','Points',tile.points,'type="number" min="1" max="100" required'),'Save tile',{tile:i}))).join('')+'</div>';
  if(draft)admin=panel('Board editor',details('Randomise board again',form('bingo-random',input('points','Points per tile','1','type="number" min="1" max="100" required'),'Regenerate random board'))+details('Edit individual tiles and points',tileEditor))+panel('Team setup',assignment+teams)+panel('Publish event','<p>Publish directly to Discord with a clickable board button. Clan members can view the board after signing in. Only assigned players can claim drops. You can add new players later; tiles and points are locked.</p>'+publishForm()+details('Publish privately (all teams must have a member)',form('bingo-publish',confirm,'Publish website only'))+details('Delete draft',form('bingo-delete',confirm,'Delete draft',{},'b-danger')));
  else admin=panel('Add players to a live event','<p>Only new unassigned players can be added. Existing assignments and points are protected.</p>'+assignment);
 }
 if(own&&!draft){
  admin+=panel('Event management',input('share','Share link — copy into Discord','https://escapers-clan.duckdns.org'+link,'readonly')+(live?details('Close event',form('bingo-close',confirm,'Close event',{},'b-danger')):'<p>Event closed; claims are locked.</p>')+details('Correct a claimed drop',e.teams.map((team,i)=>e.claims[i].map((c,j)=>c?form('bingo-correct','<p>'+esc(team.name)+' · '+esc(e.tiles[j].name)+' · '+esc(team.members.find(m=>m.id===c.member)?.name||'Member')+'</p>'+confirm,'Remove claim',{team:i,tile:j},'b-danger'):'').join('')).join('')||'<p>No claims to correct.</p>'));
 }

 if(own){
  let channels=[];
  try{const inv=JSON.parse(reader('/var/lib/escapers-server-inventory/inventory.json','utf8'));if(inv.guild===guild&&Array.isArray(inv.channels))channels=inv.channels.filter(c=>bSnow(c.id)&&[0,5].includes(c.type)).map(c=>[c.id,'#'+c.name])}catch{}
  const d=e.discord||{enabled:false,announcements:false,channel:'',message:'',lastError:''};
  if(d.channel&&!channels.some(([id])=>id===d.channel))channels.push([d.channel,'Unavailable channel — reselect']);
  const settings=form('bingo-discord',sel('enabled','Discord progress message',[['0','Disabled'],['1','Enabled']],d.enabled?'1':'0')+
   sel('channel','Discord channel',[['','Choose a channel'],...channels],d.channel)+sel('announcements','Individual drop announcements',[['0','Off — update progress only'],['1','On — announce each new claim']],d.announcements?'1':'0')+
   confirm,'Save Discord settings',{},'b-primary');
  const current=d.message&&d.channel?'<p><a href="https://discord.com/channels/'+esc(guild)+'/'+esc(d.channel)+'/'+esc(d.message)+'">Open progress message in Discord</a></p>':'<p>No confirmed progress message yet.</p>';
  const issue=d.lastError?'<p class="b-feedback">'+esc(d.lastError)+'</p>':'';
  const sync=!draft&&d.enabled?details('Refresh Discord progress', '<p>Check the destination channel first if a previous message creation was unconfirmed. Refresh edits the saved message, or creates one if none is recorded.</p>'+form('bingo-sync',confirm,'Refresh progress message')):'';
  admin+=panel('Discord updates',(!draft&&!e.shared&&live?'<p>Share this existing event with the clan.</p>'+publishForm():'')+'<p>Optional. Choose a channel suitable for sharing this event, team and player names. A single standings message is edited after claims, undos, corrections and closing. Individual drop announcements are separate and optional. No pings.</p>'+settings+current+issue+sync+'<p class="b-note">Changing channels leaves the previous progress message in its old channel. Drafts post nothing until published.</p>');
 }

 const share=draft?'':panel('Event link',input('share','Copy this link into Discord','https://escapers-clan.duckdns.org'+link,'readonly')+'<p class="b-note">'+(e.shared?'Current Discord server members can view. Only assigned players can claim drops.':'Only assigned Discord members and administrators can access this event.')+'</p>');
 return wrap('<h1>'+esc(e.title)+'</h1><p>'+esc(e.status.toUpperCase())+' · '+e.size+' × '+e.size+' · '+e.teams.length+' teams'+(result.myTeam>=0?' · Your team: '+esc(e.teams[result.myTeam].name):'')+'</p>'+switcher+panel(esc(t.name)+' board',grid+'<p class="b-note">'+(draft?'Preview — publish after configuring teams.':live?(result.myTeam<0?'You are viewing the board. An administrator must assign you to a team before you can claim drops.':'Tap a tile to claim a drop for your own team. Claims are self-reported.'):'Event closed.')+'</p>')+'<h2>Leaderboard</h2>'+scores+(own?admin:share));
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
