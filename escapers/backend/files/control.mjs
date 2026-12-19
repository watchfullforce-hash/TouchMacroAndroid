import http from 'node:http';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const socket='/run/escapers-server-actions/control.sock';
const api='https://discord.com/api/v10';
const id=x=>typeof x==='string'&&/^\d{17,20}$/.test(x);
export class Refused extends Error {}
const requireIt=(v,msg)=>{if(!v)throw new Refused(msg)};
const permission=(bits,n)=>(bits&8n)!==0n||(bits&(1n<<BigInt(n)))!==0n;
const elevated=[1,2,3,4,5,7,13,17,19,22,23,24,27,28,29,30,33,34,40,41,43,44,48,51,52];
const sensitive=bits=>elevated.some(n=>(bits&(1n<<BigInt(n)))!==0n);
const clean=(v,min,max)=>typeof v==='string'&&v.length>=min&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const ordinaryBits=["6","9","10","11","14","15","16","18","20","21","25","26","31","35","36","37","38","42"];
export const editorTemplates=[{"id":"osrs","name":"OSRS Clan","description":"A full clan home for recruitment, social chat, PvM and competitions.","categories":[["START HERE",[["welcome",0],["rules",0],["clan-information",0],["how-to-join",0]]],["CLAN",[["general",0],["clan-events",0],["announcements",0],["questions",0],["screenshots",0],["Clan chat",2]]],["PVM",[["loot-drops",0],["bossing",2],["raid-finder",0],["loot-splits",0],["Learner raids",2]]],["EVENTS",[["event-calendar",0],["bingo-board",0],["event-results",0]]]],"roles":[["Clan Member","#d6ae64"],["Recruit","#7ea889"],["Guest","#9299a8"],["Event Participant","#b18ae0"]],"tag":"OSRS","topics":{"welcome":"Welcome! Read the rules and introductions to get started.","rules":"Server rules and community expectations. Add your own rules here.","clan-information":"Clan details, requirements and how to get involved.","how-to-join":"Joining instructions and application information.","general":"General discussion and community chat.","announcements":"Important updates and community news.","questions":"Ask questions and help other community members.","loot-drops":"Share your recorded drops and achievements.","raid-finder":"Find a team, share your experience and agree on a time.","loot-splits":"Discuss agreed loot shares and record split calculations.","event-calendar":"Upcoming community events and dates.","bingo-board":"Bingo board links and competition information.","event-results":"Competition results and highlights."}},{"id":"pvm","name":"PvM & Raids","description":"Organised learner and experienced raid groups, resources and splits.","categories":[["PVM HUB",[["raid-finder",0],["loot-splits",0],["boss-guides",0],["raid-schedule",0],["learner-help",0],["loot-drops",0]]],["VOICE",[["Raids 1",2],["Raids 2",2],["Learner raids",2],["Bossing",2]]],["INFORMATION",[["rules",0],["raid-information",0]]]],"roles":[["Raider","#b18ae0"],["Learner","#79b4d0"],["Experienced Raider","#d6ae64"]],"tag":"OSRS","topics":{"raid-finder":"Find a team, share your experience and agree on a time.","loot-splits":"Discuss agreed loot shares and record split calculations.","loot-drops":"Share your recorded drops and achievements.","rules":"Server rules and community expectations. Add your own rules here."}},{"id":"gaming","name":"Gaming Community","description":"A welcoming home for game discussions, finding teammates and voice chat.","categories":[["WELCOME",[["welcome",0],["announcements",0],["rules",0],["introductions",0]]],["GAMING",[["general",0],["looking-for-group",0],["Gaming",2],["game-chat",0],["clips-and-screenshots",0],["Party 2",2]]],["COMMUNITY",[["suggestions",0],["off-topic",0]]]],"roles":[["Gamer","#79aee4"],["Regular","#8cc69b"],["New Member","#9299a8"]],"tag":"Gaming","topics":{"welcome":"Welcome! Read the rules and introductions to get started.","announcements":"Important updates and community news.","rules":"Server rules and community expectations. Add your own rules here.","general":"General discussion and community chat.","suggestions":"Share constructive suggestions for the community."}},{"id":"friends","name":"Friends & Chill","description":"A relaxed space for friends with a few practical channels.","categories":[["HANGOUT",[["general",0],["memes",0],["Chill",2],["photos-and-memories",0],["plans",0]]],["GAMES",[["gaming",0],["Game voice",2],["game-nights",0]]]],"roles":[["Friend","#e0a5b8"]],"tag":"Social","topics":{"general":"General discussion and community chat."},"aliases":{"GAMES":{"Game voice":["Gaming"]}}},{"id":"community","name":"Creator Community","description":"A creator hub with announcements, fan discussion and content ideas.","categories":[["INFORMATION",[["welcome",0],["announcements",0],["rules",0],["social-links",0],["content-updates",0]]],["COMMUNITY",[["general",0],["suggestions",0],["Hangout",2],["introductions",0],["fan-creations",0],["clips",0]]],["EVENTS",[["stream-schedule",0],["community-events",0],["Event Voice",2]]]],"roles":[["Supporter","#d4af66"],["Member","#82b7d6"],["Subscriber","#b18ae0"]],"tag":"Social","topics":{"welcome":"Welcome! Read the rules and introductions to get started.","announcements":"Important updates and community news.","rules":"Server rules and community expectations. Add your own rules here.","general":"General discussion and community chat.","suggestions":"Share constructive suggestions for the community."}},{"id":"recruitment","name":"Clan Recruitment","description":"A clear public joining area with guidance, FAQs and a place to ask questions.","categories":[["JOIN THE CLAN",[["welcome",0],["how-to-join",0],["clan-information",0],["questions",0],["requirements",0],["rules",0],["application-help",0],["faq",0]]]],"roles":[["Guest","#9299a8"],["Verified","#71b8b0"],["Recruit","#7ea889"],["Clan Member","#d6ae64"]],"tag":"OSRS","topics":{"welcome":"Welcome! Read the rules and introductions to get started.","how-to-join":"Joining instructions and application information.","clan-information":"Clan details, requirements and how to get involved.","questions":"Ask questions and help other community members.","rules":"Server rules and community expectations. Add your own rules here.","faq":"Frequently asked questions and useful answers."}},{"id":"events","name":"Events & Bingo","description":"Competitions, event sign-ups, bingo updates and team coordination.","categories":[["EVENTS",[["event-calendar",0],["event-signups",0],["bingo-board",0],["event-results",0],["Event Chat",2],["event-rules",0],["team-finder",0],["event-announcements",0]]],["TEAMS",[["team-chat",0],["Team 1",2],["Team 2",2]]]],"roles":[["Event Participant","#dcac61"],["Team Captain","#79b4d0"]],"tag":"OSRS","topics":{"event-calendar":"Upcoming community events and dates.","event-signups":"Event participation and sign-up information.","bingo-board":"Bingo board links and competition information.","event-results":"Competition results and highlights."}},{"id":"minimal","name":"Minimal Starter","description":"Only the essentials. Ideal for an uncluttered new server.","categories":[["COMMUNITY",[["general",0],["announcements",0],["General Voice",2]]]],"roles":[],"tag":"Social","topics":{"general":"General discussion and community chat.","announcements":"Important updates and community news."}},{"id":"competitive","name":"Competitive Gaming","description":"A tournament-ready structure for teams, practice and results.","categories":[["COMPETITION",[["announcements",0],["team-finder",0],["match-results",0],["Team voice",2],["rules",0],["registration",0],["match-schedule",0],["standings",0]]],["PRACTICE",[["strategy",0],["Practice voice",2],["Team 2 voice",2]]]],"roles":[["Competitor","#79b4d0"],["Captain","#d6ae64"],["Spectator","#9299a8"]],"tag":"Gaming","topics":{"announcements":"Important updates and community news.","rules":"Server rules and community expectations. Add your own rules here."}},{"id":"support","name":"Support Community","description":"A public self-service help centre with issue tracking and feedback.","categories":[["SUPPORT",[["getting-started",0],["questions",0],["feedback",0],["known-issues",0],["faq",0],["troubleshooting",0],["support-guidelines",0]]],["UPDATES",[["announcements",0],["release-notes",0],["feature-requests",0]]]],"roles":[["Community Member","#7ea889"],["Helper","#79b4d0"]],"tag":"Business","topics":{"questions":"Ask questions and help other community members.","faq":"Frequently asked questions and useful answers.","announcements":"Important updates and community news."}},{"id":"marketplace","name":"Community Marketplace","description":"A structured community for listings and discussion, with safety guidance.","categories":[["MARKETPLACE",[["trade-rules",0],["listings",0],["trade-discussion",0],["wanted",0],["price-checks",0],["trade-safety",0]]],["INFORMATION",[["welcome",0],["announcements",0],["faq",0]]]],"roles":[["Trader","#79aee4"],["Community Member","#7ea889"]],"tag":"Business","topics":{"trade-safety":"Safety reminders. Verify offers independently and never share passwords.","welcome":"Welcome! Read the rules and introductions to get started.","announcements":"Important updates and community news.","faq":"Frequently asked questions and useful answers."}},{"id":"iron","name":"OSRS Ironman Community","tag":"OSRS","description":"Includes Iron Progress, Group Iron and a Ironman role.","categories":[["IRON PROGRESS",[["goals",0],["collection-log",0],["supplies",0]]],["GROUP IRON",[["group-finder",0],["shared-bank",0],["Group",1]]]],"roles":[["Ironman","#79aee4"]],"topics":{"goals":"Use this channel for goals.","collection-log":"Use this channel for collection log.","supplies":"Use this channel for supplies.","group-finder":"Use this channel for group finder.","shared-bank":"Use this channel for shared bank."}},{"id":"learn","name":"OSRS Learner Raids","tag":"OSRS","description":"Includes Raid School, Practice and a Raid Mentor role.","categories":[["RAID SCHOOL",[["gear-check",0],["mentors",0],["raid-signups",0]]],["PRACTICE",[["chambers",0],["tob",0],["toa",0],["Learners",1],["Mentors",1]]]],"roles":[["Raid Mentor","#79aee4"]],"topics":{"gear-check":"Use this channel for gear check.","mentors":"Use this channel for mentors.","raid-signups":"Use this channel for raid signups.","chambers":"Use this channel for chambers.","tob":"Use this channel for tob.","toa":"Use this channel for toa."}},{"id":"bingo","name":"OSRS Bingo Event","tag":"OSRS","description":"Includes Bingo, Team Lounge and a Bingo Player role.","categories":[["BINGO",[["event-rules",0],["team-signups",0],["bingo",0],["drops",0]]],["TEAM LOUNGE",[["strategy",0],["Team One",1],["Team Two",1]]]],"roles":[["Bingo Player","#79aee4"]],"topics":{"event-rules":"Use this channel for event rules.","team-signups":"Use this channel for team signups.","bingo":"Use this channel for bingo.","drops":"Use this channel for drops.","strategy":"Use this channel for strategy."}},{"id":"minecraft","name":"Minecraft Community","tag":"Gaming","description":"Includes Survival, Creative and a Builder role.","categories":[["SURVIVAL",[["server-info",0],["builds",0],["trading",0],["Survival",1]]],["CREATIVE",[["projects",0],["redstone",0],["Creative",1]]]],"roles":[["Builder","#79aee4"]],"topics":{"server-info":"Use this channel for server info.","builds":"Use this channel for builds.","trading":"Use this channel for trading.","projects":"Use this channel for projects.","redstone":"Use this channel for redstone."}},{"id":"stream","name":"Streaming Community","tag":"Social","description":"Includes On Air, Community and a Viewer role.","categories":[["ON AIR",[["stream-schedule",0],["live-alerts",0],["clips",0]]],["COMMUNITY",[["chat",0],["suggestions",0],["Watch Party",1]]]],"roles":[["Viewer","#79aee4"]],"topics":{"stream-schedule":"Use this channel for stream schedule.","live-alerts":"Use this channel for live alerts.","clips":"Use this channel for clips.","chat":"Use this channel for chat.","suggestions":"Use this channel for suggestions."}},{"id":"large","name":"Large Community","tag":"Social","description":"Includes Start Here, Hangout, Events, Help and a Regular role.","categories":[["START HERE",[["rules",0],["introductions",0],["updates",0]]],["HANGOUT",[["general",0],["media",0],["creative",0],["Lounge",1]]],["EVENTS",[["schedule",0],["signups",0],["Stage Chat",1]]],["HELP",[["faq",0],["support",0],["suggestions",0]]]],"roles":[["Regular","#79aee4"]],"topics":{"rules":"Use this channel for rules.","introductions":"Use this channel for introductions.","updates":"Use this channel for updates.","general":"Use this channel for general.","media":"Use this channel for media.","creative":"Use this channel for creative.","schedule":"Use this channel for schedule.","signups":"Use this channel for signups.","faq":"Use this channel for faq.","support":"Use this channel for support.","suggestions":"Use this channel for suggestions."}},{"id":"social","name":"OSRS Social Clan","tag":"OSRS","description":"Includes Clan Chat, Group Play and a Clan Member role.","categories":[["CLAN CHAT",[["general",0],["achievements",0],["pets",0],["Clan",1]]],["GROUP PLAY",[["quests",0],["minigames",0],["clan-trips",0],["Group",1]]]],"roles":[["Clan Member","#79aee4"]],"topics":{"general":"Use this channel for general.","achievements":"Use this channel for achievements.","pets":"Use this channel for pets.","quests":"Use this channel for quests.","minigames":"Use this channel for minigames.","clan-trips":"Use this channel for clan trips."}}];
const studioModules=[
 ['Welcome & verification','START HERE','welcome rules verify','Verified'],
 ['Recruitment','RECRUITMENT','how-to-apply applications-info','Recruit'],
 ['OSRS PvM','PVM','pvm-finder drops','PvM'],
 ['Skilling','SKILLING','skilling sotw','Skiller'],
 ['Bingo & competitions','EVENTS','bingo botw','Event Participant'],
 ['Giveaways','GIVEAWAYS','giveaways',''],
 ['Gaming','GAMING','gaming !Squad','Gamer'],
 ['Social','SOCIAL','general !Lounge',''],
 ['Staff · admins only','STAFF','staff-chat',''],
 ['Ticket help','SUPPORT','open-ticket',''],
 ['Moderation · admins only','MODERATION','staff-logs','']
];
function studioMix(id){
 if(!/^mix[a-k]{1,11}$/.test(id))return;
 const picked=studioModules.filter((_,i)=>id.includes(String.fromCharCode(97+i),3));
 if(picked.length!==id.length-3)return;
 return {id,name:'My server',categories:picked.map(([,cat,items])=>[cat,items.split(' ').map(x=>[x.replace('!',''),Number(x.startsWith('!'))])]),roles:picked.filter(x=>x[3]).map(x=>[x[3],'#79aee4']),privateAreas:['STAFF','MODERATION']};
}


export function resolveEditorTemplate(key){
 const parts=String(key||'').split('~'),base=studioMix(parts[0])||editorTemplates.find(t=>t.id===parts[0]);if(!base)return null;
 if(parts.length===1)return base;
 if(parts.length!==4)return null;
 const [,size,palette,style]=parts;
 const schemes={original:null,gold:['#d6ae64','#b79358','#dfc995','#9299a8'],cool:['#79aee4','#71b8b0','#b18ae0','#9299a8'],pastel:['#e0a5b8','#b4b5e8','#a6cdb1','#e3c3a0']};
 if(!['small','standard','full'].includes(size)||!Object.hasOwn(schemes,palette)||!['plain','emoji'].includes(style))return null;
 const limits=size==='small'?[1,1]:size==='standard'?[3,2]:[50,50],topics={},aliases={};
 const icon=n=>/rules|requirements|guidelines|safety/.test(n)?'📜':/welcome|introductions|join/.test(n)?'👋':/loot|trade|listings/.test(n)?'💰':/event|schedule|bingo|results/.test(n)?'📅':/raid|boss|pvm|match/.test(n)?'⚔️':/help|question|faq|support/.test(n)?'❓':'💬';
 const categories=base.categories.map(([name,children])=>{let texts=0,voices=0;return [name,children.filter(([,type])=>type===0?texts++<limits[0]:voices++<limits[1]).map(([n,type])=>{
  const next=style==='emoji'?(type===2?'🔊 '+n:icon(n)+'-'+n):n;
  if(base.topics?.[n])topics[next]=base.topics[n];
  aliases[name]??={};aliases[name][next]=[n,...(base.aliases?.[name]?.[n]||[])];
  return [next,type];
 })]});
 const roles=base.roles.slice(0,size==='small'?1:size==='standard'?2:base.roles.length).map(([n,col],i)=>[n,schemes[palette]?.[i%schemes[palette].length]||col]);
 return {...base,id:key,categories,roles,topics,aliases};
}

const actions={
 'editor-read':{fields:['template']},
 'editor-view-role':{fields:['role']},
 'editor-access-create':{fields:['mode','role','name'],permission:4,confirm:true},
 'editor-private-channel':{fields:['role','name'],permission:4,confirm:true},
 'editor-duplicate':{fields:['channel','name'],permission:4,confirm:true},
 'editor-preview-restore':{fields:['backup']},
 'editor-restore-layout':{fields:['backup','fingerprint'],permission:4,confirm:true},
 'editor-preview-design':{fields:['design']},
 'editor-apply-design':{fields:['design','fingerprint'],confirm:true},
 'editor-apply':{fields:['template','fingerprint'],confirm:true},
 'editor-apply-selection':{fields:['template','fingerprint','selection'],confirm:true},
 'editor-name':{fields:['name'],permission:5},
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
 'editor-channel-move':{fields:['channel','parent'],permission:4,confirm:true},
 'editor-arrange':{fields:['channel','parent','before','fingerprint'],permission:4,confirm:true},
 'editor-publish-layout':{fields:['moves','fingerprint'],permission:4,confirm:true},
 'editor-publish-draft':{fields:['moves','edits','fingerprint'],confirm:true},
 'editor-history':{fields:[]},
 'editor-send-message':{fields:['channel','title','body','color'],confirm:true},
 'channel-position':{fields:['channel','position'],permission:4,confirm:true},
 'voice-edit':{fields:['channel','name','limit'],permission:4},
 'timeout':{fields:['member','minutes'],permission:40,confirm:true},
 'timeout-clear':{fields:['member'],permission:40},
 'kick':{fields:['member'],permission:1,confirm:true},
 'ban':{fields:['member'],permission:2,confirm:true},
 'unban':{fields:['member'],permission:2,confirm:true}
};
// Additive plan only: never rename/delete/re-permission an existing object.
export function editorPlan({template,channels,roles,guild}){
 const steps=[],existing=[],blocked=[],parents=[];
 const same=(a,b)=>String(a).trim().toLowerCase()===String(b).trim().toLowerCase();
 for(const [category,children] of template.categories){
  const found=channels.filter(c=>c.type===4&&same(c.name,category));
  if(found.length>1||found.length===1&&(found[0].permission_overwrites||[]).length){
   blocked.push(category+' — duplicate or custom permission category; left untouched.');continue;
  }
  if(found.length&&template.privateAreas?.includes(category)){blocked.push(category+' already exists. Review private access in Discord.');continue}
  const parent=found[0]?.id;
  if(parent){parents.push([category,parent]);existing.push(category+' (category)')}
  else steps.push({kind:'category',name:category});
  for(const [name,type] of children){
   const normalise=n=>String(n).replace(/^(?:📜|👋|💰|📅|⚔️|❓|💬|🔊)[ -]*/u,'').trim().toLowerCase().replace(/[\s_-]+/g,'-');
   const matches=parent?channels.filter(c=>c.parent_id===parent&&normalise(c.name)===normalise(name)):[];
   const aliases=template.aliases?.[category]?.[name]||[];
   if(!matches.length&&parent&&aliases.length&&channels.some(c=>c.parent_id===parent&&c.type===type&&aliases.some(a=>normalise(a)===normalise(c.name)))){existing.push(category+' / '+name+' (existing legacy name)');continue}
   if(matches.length){if(matches.some(c=>c.type===type))existing.push(category+' / '+name);else blocked.push(category+' / '+name+' — name already used by another channel type.');continue}
   steps.push({kind:'channel',category,name,type,...(type===0&&template.topics?.[name]?{topic:template.topics[name]}:{})});
  }
 }
 for(const [name,color] of template.roles){
  if(roles.some(r=>same(r.name,name)))existing.push(name+' (role)');
  else steps.push({kind:'role',name,color});
 }
 for(const step of steps)if(step.kind!=='role'&&template.privateAreas?.includes(step.category||step.name))step.restricted=true;
 const fingerprint=createHash('sha256').update(JSON.stringify({guild,template:template.id,steps,parents,existing,blocked})).digest('hex');
 return {template:template.id,steps,existing,blocked,parents,fingerprint};
}

// Arrange only known Discord channel sorting buckets; permissions never sync.
export const layoutLane=type=>type===4?'category':[0,5,15,16].includes(type)?'text':[2,13].includes(type)?'voice':'other';
const layoutSort=(a,b)=>a.position-b.position||a.id.length-b.id.length||a.id.localeCompare(b.id);
export function layoutFingerprint(channels,guild){
 const rows=channels.map(c=>[c.id,c.type,c.parent_id||'',c.position,c.name,(c.permission_overwrites||[]).map(o=>[o.id,o.type,String(o.allow),String(o.deny)]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]).sort((a,b)=>a[0].localeCompare(b[0]));
 return createHash('sha256').update(JSON.stringify([guild,rows])).digest('hex');
}
export function arrangePlan(channels,guild,fields){
 requireIt(Array.isArray(channels)&&channels.length<=500&&channels.every(c=>id(c.id)&&c.guild_id===guild&&Number.isInteger(c.position)&&c.position>=0),'Server layout could not be verified.');
 const byId=new Map(channels.map(c=>[c.id,c]));
 requireIt(byId.size===channels.length,'Duplicate channel IDs.');
 requireIt(/^[a-f0-9]{64}$/.test(fields.fingerprint)&&layoutFingerprint(channels,guild)===fields.fingerprint,'Server layout changed since preview. Refresh before moving anything.');
 const source=byId.get(fields.channel),parent=fields.parent?byId.get(fields.parent):null,before=fields.before?byId.get(fields.before):null;
 requireIt(source&&[0,2,4].includes(source.type),'Only ordinary text, voice and category channels can be arranged.');
 const lane=layoutLane(source.type),oldParent=source.parent_id||'',newParent=fields.parent;
 requireIt(newParent===''||parent?.type===4,'Choose a valid destination category.');
 requireIt(source.type!==4||newParent==='','Categories cannot be nested.');
 requireIt(fields.before===''||before&&before.id!==source.id&&layoutLane(before.type)===lane&&(before.parent_id||'')===newParent,'Choose a destination of the same channel kind.');
 if(oldParent!==newParent){
  requireIt(source.type!==4&&!(source.permission_overwrites||[]).length&&!(byId.get(oldParent)?.permission_overwrites||[]).length&&!(parent?.permission_overwrites||[]).length,'Channels or categories with custom access must be moved directly in Discord.');
  requireIt(!parent||channels.filter(c=>c.parent_id===parent.id).length<50,'This category already has 50 channels.');
 }
 const sorted=channels.filter(c=>layoutLane(c.type)===lane).sort(layoutSort);
 const peers=sorted.filter(c=>(c.parent_id||'')===newParent&&c.id!==source.id);
 const expected=peers.map(c=>c.id);
 expected.splice(before?expected.indexOf(before.id):expected.length,0,source.id);
 const oldPeers=sorted.filter(c=>(c.parent_id||'')===oldParent).map(c=>c.id);
 if(oldParent===newParent&&JSON.stringify(oldPeers)===JSON.stringify(expected))return {patch:[],expected,lane,parent:newParent};
 const reordered=sorted.filter(c=>c.id!==source.id),last=peers.at(-1);
 const at=before?reordered.findIndex(c=>c.id===before.id):last?reordered.findIndex(c=>c.id===last.id)+1:reordered.length;
 reordered.splice(at,0,source);
 const distinct=new Set(sorted.map(c=>c.position)).size===sorted.length;
 const slots=distinct?sorted.map(c=>c.position):sorted.map((_,i)=>i);
 const patch=reordered.flatMap((c,i)=>{
  const moved=c.id===source.id&&oldParent!==newParent;
  if(c.position===slots[i]&&!moved)return [];
  return [{id:c.id,position:slots[i],...(moved?{parent_id:newParent||null,lock_permissions:false}:{})}];
 });
 return {patch,expected,lane,parent:newParent};
}
export function arrangementConfirmed(channels,plan,source){
 const current=channels.find(c=>c.id===source);
 return !!current&&(current.parent_id||'')===plan.parent&&JSON.stringify(channels.filter(c=>layoutLane(c.type)===plan.lane&&(c.parent_id||'')===plan.parent).sort(layoutSort).map(c=>c.id))===JSON.stringify(plan.expected);
}


// A bounded sequence of draft moves is simulated before any Discord write.
export function batchArrangePlan(channels,guild,fields){
 requireIt(Array.isArray(channels)&&channels.length<=500&&channels.every(c=>id(c.id)&&c.guild_id===guild),'Server layout unavailable.');
 requireIt(layoutFingerprint(channels,guild)===fields.fingerprint,'Server layout changed since preview. Refresh before publishing.');
 let moves;try{moves=JSON.parse(fields.moves)}catch{throw new Refused('Invalid draft.')}
 requireIt(Array.isArray(moves)&&moves.length>=1&&moves.length<=30,'Preview between 1 and 30 moves.');
 const simulated=channels.map(c=>({...c})),original=new Map(channels.map(c=>[c.id,c]));
 for(const move of moves){
  requireIt(Array.isArray(move)&&move.length===3&&id(move[0])&&move.slice(1).every(x=>x===''||id(x)),'Invalid draft move.');
  const [channel,parent,before]=move,plan=arrangePlan(simulated,guild,{channel,parent,before,fingerprint:layoutFingerprint(simulated,guild)});
  for(const p of plan.patch){const item=simulated.find(c=>c.id===p.id);item.position=p.position;if(Object.hasOwn(p,'parent_id'))item.parent_id=p.parent_id}
 }
 const patch=simulated.flatMap(c=>{const o=original.get(c.id),moved=(o.parent_id||'')!==(c.parent_id||'');return moved||o.position!==c.position?[{id:c.id,position:c.position,...(moved?{parent_id:c.parent_id||null,lock_permissions:false}:{})}]:[]});
 const order=rows=>JSON.stringify(rows.map(c=>[c.id,c.parent_id||'',layoutLane(c.type)]).sort((a,b)=>a[0].localeCompare(b[0])))+'|'+JSON.stringify([...new Set(rows.map(c=>(c.parent_id||'')+'|'+layoutLane(c.type)))].sort().map(key=>rows.filter(c=>(c.parent_id||'')+'|'+layoutLane(c.type)===key).sort(layoutSort).map(c=>c.id)));
 return {patch,verify:after=>Array.isArray(after)&&order(after)===order(simulated)};
}

export function parsePortableDesign(raw){
 requireIt(typeof raw==='string'&&Buffer.byteLength(raw,'utf8')<=3500,'Design exceeds the 3,500-byte limit.');
 let d;try{d=JSON.parse(raw)}catch{throw new Refused('Paste a valid Escapers design JSON.')}
 const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
 requireIt(exact(d,['schema','name','categories','roles'])&&d.schema===1&&clean(d.name,1,100)&&Array.isArray(d.categories)&&Array.isArray(d.roles),'Invalid design format.');
 const validName=n=>clean(n,1,100)&&n===n.trim();
 const unique=names=>new Set(names.map(n=>n.toLowerCase())).size===names.length;
 let total=d.categories.length+d.roles.length;
 for(const cat of d.categories){
  requireIt(Array.isArray(cat)&&cat.length===2&&validName(cat[0])&&Array.isArray(cat[1])&&cat[1].length<=50,'Invalid category.');
  for(const ch of cat[1])requireIt(Array.isArray(ch)&&ch.length===2&&validName(ch[0])&&[0,2].includes(ch[1]),'Only text and voice channels are supported in portable designs.');
  requireIt(unique(cat[1].map(ch=>ch[0])),'Duplicate channel names in a category.');total+=cat[1].length;
 }
 for(const role of d.roles)requireIt(Array.isArray(role)&&role.length===2&&validName(role[0])&&!/^@(?:everyone|here)$/i.test(role[0])&&typeof role[1]==='string'&&/^#[a-f0-9]{6}$/i.test(role[1]),'Invalid role name or colour.');
 requireIt(unique(d.categories.map(c=>c[0]))&&unique(d.roles.map(r=>r[0])),'Duplicate category or role name.');
 requireIt(total>0&&total<=30,'Portable designs support 1–30 categories, channels and roles combined.');
 return {...d,id:'custom',description:'Imported portable design'};
}

export function roleVisibility(channels,roles,guild,roleId){
 const everyone=roles.find(r=>r.id===guild),role=roles.find(r=>r.id===roleId);
 requireIt(everyone&&role,'Role unavailable.');
 const base=BigInt(everyone.permissions)|BigInt(role.permissions);
 return channels.filter(c=>[0,2,4,5,13,15,16].includes(c.type)).map(c=>{
  let bits=base;
  if(!(base&8n))for(const key of [...new Set([guild,roleId])]){
   const o=(c.permission_overwrites||[]).find(o=>o.id===key&&o.type===0);
   if(o)bits=(bits&~BigInt(o.deny))|BigInt(o.allow);
  }
  const visible=permission(bits,10);
  return {id:c.id,visible,send:visible&&permission(bits,11),join:visible&&permission(bits,20),speak:visible&&permission(bits,20)&&permission(bits,21),react:visible&&permission(bits,6)&&permission(bits,16)};
 });
}
export function restoreLayoutPlan(raw,channels,guild){
 requireIt(typeof raw==='string'&&Buffer.byteLength(raw,'utf8')<=3500,'Layout backup exceeds 3,500 bytes.');
 let saved;try{saved=JSON.parse(raw)}catch{throw new Refused('Invalid layout backup JSON.')}
 requireIt(saved&&Object.keys(saved).length===4&&saved.schema===1&&saved.kind==='layout-order'&&saved.guild===guild&&Array.isArray(saved.channels),'Choose a layout-order backup from this exact server.');
 requireIt(Array.isArray(channels)&&channels.length===saved.channels.length&&channels.length<=500&&channels.every(c=>id(c.id)&&c.guild_id===guild),'Channels have been added or deleted. Restore cannot recreate or delete items.');
 const byId=new Map(channels.map(c=>[c.id,c])),next=new Map();
 for(const row of saved.channels){
  requireIt(Array.isArray(row)&&row.length===4&&id(row[0])&&!next.has(row[0])&&Number.isInteger(row[1])&&(row[2]===''||id(row[2]))&&Number.isInteger(row[3])&&row[3]>=0&&row[3]<=499,'Invalid saved channel.');
  const [key,type,parent,position]=row,original=byId.get(key);
  requireIt(original&&original.type===type&&(parent===''||byId.get(parent)?.type===4)&&(type!==4||!parent),'A saved channel or parent is no longer supported.');
  const moved=(original.parent_id||'')!==parent;
  if(moved)requireIt([0,2].includes(type)&&!(original.permission_overwrites||[]).length&&!(byId.get(original.parent_id)?.permission_overwrites||[]).length&&!(byId.get(parent)?.permission_overwrites||[]).length,'A custom-access or unsupported channel cannot be moved.');
  requireIt(layoutLane(type)!=='other'||original.position===position&&!moved,'Unsupported channels cannot be rearranged.');
  next.set(key,{...original,parent_id:parent||null,position});
 }
 requireIt(next.size===byId.size,'Saved channels do not match the server.');
 for(const c of next.values())if(c.type===4)requireIt([...next.values()].filter(x=>x.parent_id===c.id).length<=50,'A saved category exceeds 50 channels.');
 const patch=[...next.values()].flatMap(c=>{const o=byId.get(c.id),moved=(o.parent_id||'')!==(c.parent_id||'');return moved||o.position!==c.position?[{id:c.id,position:c.position,...(moved?{parent_id:c.parent_id,lock_permissions:false}:{})}]:[]});
 const signature=rows=>JSON.stringify([...new Set(rows.map(c=>(c.parent_id||'')+'|'+layoutLane(c.type)))].sort().map(k=>[k,rows.filter(c=>(c.parent_id||'')+'|'+layoutLane(c.type)===k).sort(layoutSort).map(c=>c.id)]));
 return {patch,verify:after=>Array.isArray(after)&&signature(after)===signature([...next.values()]),changes:patch.map(p=>({name:byId.get(p.id).name,position:p.position,parent:Object.hasOwn(p,'parent_id')?(byId.get(p.parent_id)?.name||'Uncategorised'):null}))};
}

export function draftFingerprint(channels,roles,guild){
 const settings=channels.map(c=>[c.id,c.topic||'',c.rate_limit_per_user||0,!!c.nsfw,c.user_limit||0]).sort((a,b)=>a[0].localeCompare(b[0]));
 const roleSettings=roles.map(r=>[r.id,r.name,r.color||0,!!r.hoist,!!r.mentionable,r.position,!!r.managed,String(r.permissions)]).sort((a,b)=>a[0].localeCompare(b[0]));
 return createHash('sha256').update(JSON.stringify([layoutFingerprint(channels,guild),settings,roleSettings])).digest('hex');
}
export function buildEditorDraft({channels,roles,guild,fields,canChannels,canRoles,editRole}){
 requireIt(Array.isArray(channels)&&channels.length<=500&&channels.every(c=>id(c.id)&&c.guild_id===guild),'Server layout unavailable.');
 requireIt(fields.fingerprint===draftFingerprint(channels,roles,guild),'Server settings changed since this draft. Reload the live layout and review your changes.');
 let moves,edits;try{moves=JSON.parse(fields.moves);edits=JSON.parse(fields.edits)}catch{throw new Refused('Invalid draft JSON.')}
 requireIt(Array.isArray(moves)&&moves.length<=30&&Array.isArray(edits)&&edits.length<=12&&moves.length+edits.length>0,'Choose up to 30 moves and 12 appearance edits.');
 requireIt(!moves.length||canChannels,'Bot needs Manage Channels.');
 const layout=moves.length?batchArrangePlan(channels,guild,{moves:fields.moves,fingerprint:layoutFingerprint(channels,guild)}):null;
 const seen=new Set(),writes=[];
 for(const e of edits){
  requireIt(Array.isArray(e)&&e.length===4&&['channel','role'].includes(e[0])&&id(e[1])&&!seen.has(e[1])&&typeof e[2]==='string'&&clean(e[2].trim(),1,100)&&typeof e[3]==='string','Invalid or duplicate draft edit.');
  const [kind,key,name,value]=e;seen.add(key);
  if(kind==='role'){
   requireIt(canRoles&&/^#[a-f0-9]{6}$/i.test(value),'Invalid role colour or missing Manage Roles.');
   editRole(key);writes.push({path:'/guilds/'+guild+'/roles/'+key,body:{name:name.trim(),color:parseInt(value.slice(1),16)},name});
  }else{
   const ch=channels.find(x=>x.id===key);
   requireIt(canChannels&&ch&&[0,2,4].includes(ch.type)&&value.length<=1024&&(ch.type===0||value===''),'Invalid channel settings or missing Manage Channels.');
   const body={name:name.trim(),...(ch.type===0?{topic:value||null}:{})};
   writes.push({path:'/channels/'+key,body,name});
  }
 }
 return {layout,writes};
}
export async function execute({action,fields,actor,owner,guild,call,authorized,now=Date.now()}){
 requireIt(id(actor)&&id(owner)&&id(guild)&&(actor===owner||typeof authorized==='function'&&authorized()===true),'Configured server owner required.');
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
 if(spec.permission!==undefined)requireIt(permission(bits(own),spec.permission),'The bot is missing the required Discord permission.');
 const reason='Escapers website '+(actor===owner?'owner ':'manager ')+actor+' | '+action;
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
 case 'editor-view-role':
 case 'editor-preview-restore':
 case 'editor-preview-design':
 case 'editor-apply-design':
 case 'editor-read':
 case 'editor-apply-selection':
 case 'editor-apply':{
  const custom=action==='editor-preview-design'||action==='editor-apply-design';
  const viewing=action==='editor-view-role',restoring=action==='editor-preview-restore';
  requireIt(custom||viewing||restoring||fields.template===''||!!resolveEditorTemplate(fields.template),'Choose a known template.');
  const channels=await call(g+'/channels');
  requireIt(Array.isArray(channels)&&channels.length<=500&&channels.every(c=>id(c.id)&&c.guild_id===guild),'Server channels could not be verified.');
  const canChannels=permission(bits(own),4),canRoles=permission(bits(own),28);
  const template=custom?parsePortableDesign(fields.design):resolveEditorTemplate(fields.template);
  const plan=template?editorPlan({template,channels,roles,guild}):null;
  if(action==='editor-read'||action==='editor-preview-design'||viewing||restoring){
   return {message:'Live server layout loaded.',data:{
    name:String(server.name).slice(0,100),guild,canChannels,canRoles,canName:permission(bits(own),5),layoutFingerprint:layoutFingerprint(channels,guild),draftFingerprint:draftFingerprint(channels,roles,guild),
    channels:channels.map(c=>({id:c.id,lastMessage:c.type===0&&id(c.last_message_id)?Number(BigInt(c.last_message_id)>>22n)+1420070400000:null,publicView:roleVisibility([c],roles,guild,guild)[0]?.visible,name:String(c.name).slice(0,100),type:c.type,parent:c.parent_id||'',position:c.position,topic:String(c.topic||'').slice(0,1024),slowmode:c.rate_limit_per_user||0,nsfw:!!c.nsfw,limit:c.user_limit||0,overwrites:(c.permission_overwrites||[]).length})),
    roles:roles.map(r=>({id:r.id,managed:!!r.managed,name:String(r.name).slice(0,100),color:'#'+(Number(r.color)||0).toString(16).padStart(6,'0'),hoist:!!r.hoist,mentionable:!!r.mentionable,position:r.position,editable:r.id!==guild&&!r.managed&&r.position<botTop&&!sensitive(BigInt(r.permissions))&&canRoles})),
    plan,botAdmin:!!(bits(own)&8n),...(custom?{design:fields.design}:{}),...(viewing?{roleView:{role:fields.role,rows:roleVisibility(channels,roles,guild,fields.role)}}:{}),...(restoring?{restore:{backup:fields.backup,changes:restoreLayoutPlan(fields.backup,channels,guild).changes}}:{})
   }};
  }
  requireIt(plan&&/^[a-f0-9]{64}$/.test(fields.fingerprint)&&plan.fingerprint===fields.fingerprint,'Server layout changed since preview. Review the template again.');
  if(action==='editor-apply-selection'){
   requireIt(/^\d{1,3}(,\d{1,3})*$/.test(fields.selection)&&fields.selection.length<=1600,'Choose at least one template item.');
   const chosen=fields.selection.split(',').map(Number);
   requireIt(new Set(chosen).size===chosen.length&&chosen.every(i=>i>=0&&i<plan.steps.length),'Invalid template selection.');
   const steps=plan.steps.filter((_,i)=>chosen.includes(i));
   const categories=new Set([...plan.parents.map(([name])=>name),...steps.filter(s=>s.kind==='category').map(s=>s.name)]);
   requireIt(steps.every(s=>s.kind!=='channel'||categories.has(s.category)),'Select the parent category for every new channel.');
   plan.steps=steps;
  }
  requireIt(plan.steps.length>0,'Everything in this template is already present or blocked.');
  requireIt(!plan.steps.some(x=>x.kind!=='role')||canChannels,'Bot needs Manage Channels.');
  requireIt(!plan.steps.some(x=>x.kind==='role')||canRoles,'Bot needs Manage Roles.');
  requireIt(channels.length+plan.steps.filter(x=>x.kind!=='role').length<=500&&roles.length+plan.steps.filter(x=>x.kind==='role').length<=250,'This template would exceed the server limit.');
  for(const [name,parent] of plan.parents)requireIt(channels.filter(c=>c.parent_id===parent).length+plan.steps.filter(s=>s.kind==='channel'&&s.category===name).length<=50,'A destination category would exceed 50 channels.');
  requireIt(!plan.steps.some(s=>s.restricted)||!!(bits(own)&8n),'Private groups require existing bot Administrator access. Deselect them to continue.');
  const parents=new Map(plan.parents);let completed=0;const deadline=Date.now()+38000;
  for(const step of plan.steps){
   if(Date.now()>=deadline)return {message:'Template paused after '+completed+' confirmed additions. Preview again to add the remaining items.',data:{partial:true,completed,total:plan.steps.length}};
   try{
    const protection=step.restricted?{permission_overwrites:[{id:guild,type:0,deny:'1024',allow:'0'}]}:{};
    if(step.kind==='category'){
     const c=await call(g+'/channels','POST',{name:step.name,type:4,...protection},reason);
     requireIt(id(c?.id),'Category creation could not be verified.');parents.set(step.name,c.id);
    }else if(step.kind==='channel'){
     const parent=parents.get(step.category);
     requireIt(id(parent),'Category unavailable.');
     const c=await call(g+'/channels','POST',{name:step.name,type:step.type,parent_id:parent,...protection,...(step.type===0&&step.topic?{topic:step.topic}:{})},reason);
     requireIt(id(c?.id),'Channel creation could not be verified.');
    }else{
     const r=await call(g+'/roles','POST',{name:step.name,color:parseInt(step.color.slice(1),16),permissions:'0',mentionable:false,hoist:false},reason);
     requireIt(id(r?.id),'Role creation could not be verified.');
    }
    completed++;
   }catch(e){return {message:'Template stopped after '+completed+' of '+plan.steps.length+' confirmed additions. '+(e instanceof Refused?e.message:'Discord did not confirm the next change.')+' Review the live layout and preview again before retrying.',data:{partial:true,completed,total:plan.steps.length}}}
  }
  return {message:'Template applied: '+completed+' additions. Existing channels, messages, roles and permissions were not changed.',data:{completed,total:completed}};
 }
 case 'editor-restore-layout':{
  const channels=await call(g+'/channels');
  requireIt(layoutFingerprint(channels,guild)===fields.fingerprint,'Server layout changed since preview. Review the backup again.');
  const plan=restoreLayoutPlan(fields.backup,channels,guild);
  if(!plan.patch.length)return 'Saved layout already matches.';
  await call(g+'/channels','PATCH',plan.patch,reason);
  if(!plan.verify(await call(g+'/channels')))return {message:'Restore request accepted, but the final order could not be verified. Review Discord.',data:{partial:true}};
  return 'Saved channel order restored. No channels were created or removed.';
 }
 case 'editor-access-create':{
  const {mode,role}=fields,name=fields.name.trim(),voice=mode==='voice',announce=mode==='announce';
  requireIt(['public','verified','clan','pvm','staff','voice','announce','custom'].includes(mode)&&clean(name,1,100),'Choose a valid preset and channel name.');
  const body={name,type:voice?2:0};
  if(mode!=='public'){
   requireIt(!!(bits(own)&8n),'Restricted presets require existing bot Administrator access.');
   requireIt(byId.has(role)&&role!==guild&&!byId.get(role).managed,'Select a non-managed role.');
   const posting=(2048n|1n<<35n|1n<<36n|1n<<38n).toString();
   body.permission_overwrites=[{id:guild,type:0,deny:announce?posting:'1024',allow:announce?'1024':'0'},{id:role,type:0,allow:announce?'3072':voice?'3146752':'1024',deny:'0'}];
  }
  const channels=await call(g+'/channels');
  requireIt(!channels.some(c=>c.type===body.type&&c.name.toLowerCase()===name.toLowerCase()),'A channel with this name already exists.');
  const created=await call(g+'/channels','POST',body,reason);
  requireIt(id(created?.id),'Creation unconfirmed. Check Discord before retrying.');
  return 'Channel created. Check member access in Discord before sharing.';
 }
 case 'editor-private-channel':{
  requireIt(!!(bits(own)&8n),'This shortcut requires the bot to already have Administrator; otherwise create private channels directly in Discord.');
  const role=byId.get(fields.role);
  requireIt(role&&role.id!==guild&&!role.managed&&clean(fields.name.trim(),1,100),'Choose a current non-managed role and channel name.');
  await call(g+'/channels','POST',{name:fields.name.trim(),type:0,permission_overwrites:[{id:guild,type:0,deny:'1024',allow:'0'},{id:role.id,type:0,deny:'0',allow:'1024'}]},reason);
  return 'Role-only text channel created. Review access in Discord; administrators bypass restrictions.';
 }
 case 'editor-duplicate':{
  requireIt(id(fields.channel)&&clean(fields.name.trim(),1,100),'Enter a new name.');
  const channels=await call(g+'/channels'),source=channels.find(c=>c.id===fields.channel);
  requireIt(source&&source.guild_id===guild&&[0,2,4].includes(source.type)&&!(source.permission_overwrites||[]).length&&!source.nsfw,'Only ordinary non-restricted channels and categories can be duplicated here.');
  const parent=channels.find(c=>c.id===source.parent_id);
  requireIt(!(parent?.permission_overwrites||[]).length,'Custom-access categories must be duplicated directly in Discord.');
  const children=source.type===4?channels.filter(c=>c.parent_id===source.id):[];
  requireIt(children.length<=15&&children.every(c=>c.guild_id===guild&&[0,2].includes(c.type)&&!(c.permission_overwrites||[]).length&&!c.nsfw),'Category contains restricted or unsupported channels, or exceeds 15 children.');
  requireIt(channels.length+1+children.length<=500&&(!parent||channels.filter(c=>c.parent_id===parent.id).length<50),'Server or category limit reached.');
  const body=(c,name,p)=>({name,type:c.type,...(p?{parent_id:p}:{}),...(c.type===0?{topic:c.topic||null,rate_limit_per_user:c.rate_limit_per_user||0}:c.type===2?{user_limit:c.user_limit||0}:{})});
  const first=await call(g+'/channels','POST',body(source,fields.name.trim(),source.parent_id),reason);
  requireIt(id(first?.id),'Creation could not be confirmed.');
  let completed=1;for(const child of children.sort(layoutSort)){try{const r=await call(g+'/channels','POST',body(child,child.name,first.id),reason);requireIt(id(r?.id),'Creation could not be confirmed.');completed++}catch{return {message:'Duplicate stopped after '+completed+' confirmed creations. Review Discord before retrying.',data:{partial:true}}}}
  return 'Duplicated '+completed+' layout item(s). No messages or access rules copied.';
 }
 case 'editor-send-message':{
  requireIt(id(fields.channel)&&clean(fields.title.trim(),1,256)&&fields.body.trim().length>0&&fields.body.length<=1500&&/^#[0-9a-f]{6}$/i.test(fields.color),'Choose a channel, title, message and colour.');
  const channel=await call('/channels/'+fields.channel);requireIt(channel.guild_id===guild&&channel.type===0,'Choose an ordinary text channel in this server.');
  const msg=await call('/channels/'+fields.channel+'/messages','POST',{embeds:[{title:fields.title.trim(),description:fields.body,color:parseInt(fields.color.slice(1),16)}],allowed_mentions:{parse:[],users:[],roles:[]}},reason);
  requireIt(id(msg?.id),'Discord did not confirm the message.');
  return {message:'Message posted to Discord.',data:{messageId:msg.id,channel:fields.channel}};
 }
 case 'editor-history':{
  requireIt(permission(bits(own),7),'Bot needs View Audit Log to display change history.');
  const log=await call(g+'/audit-logs?limit=100');
  requireIt(Array.isArray(log?.audit_log_entries),'Discord audit log unavailable.');
  const entries=[];
  for(const e of log.audit_log_entries){
   if(!id(e.id)||typeof e.reason!=='string'||(e.user_id&&e.user_id!==me.id))continue;
   const match=/^Escapers website (owner|manager) (\d{17,20}) \| (.+)$/.exec(e.reason);
   if(!match||match[1]==='owner'&&match[2]!==owner)continue;
   entries.push({id:e.id,actor:match[2],action:match[3].slice(0,150),target:id(e.target_id)?e.target_id:'',at:Number((BigInt(e.id)>>22n)+1420070400000n)});
   if(entries.length===50)break;
  }
  return {message:'Recent Escapers actions loaded.',data:{entries}};
 }
 case 'editor-publish-draft':{
  const channels=await call(g+'/channels'),plan=buildEditorDraft({channels,roles,guild,fields,canChannels:permission(bits(own),4),canRoles:permission(bits(own),28),editRole});
  let completed=0;const total=plan.writes.length+(plan.layout?.patch.length?1:0),deadline=Date.now()+36000;
  if(plan.layout?.patch.length){
   try{await call(g+'/channels','PATCH',plan.layout.patch,reason);requireIt(plan.layout.verify(await call(g+'/channels')),'Channel order not confirmed.');completed++}
   catch{return {message:'Could not confirm the layout change. Review the live server before retrying.',data:{partial:true,completed,total}}}
  }
  for(const step of plan.writes){
   if(Date.now()>=deadline)return {message:'Stopped after '+completed+' of '+total+' confirmed operations. Review live settings before retrying.',data:{partial:true,completed,total}};
   try{
    const saved=await call(step.path,'PATCH',step.body,reason);
    requireIt(saved&&Object.entries(step.body).every(([k,val])=>(saved[k]??null)===val),'Discord did not confirm the requested settings.');
    completed++;
   }catch{return {message:'Stopped after '+completed+' of '+total+' confirmed operations. Review live settings before retrying.',data:{partial:true,completed,total}}}
  }
  return {message:'Draft published: '+completed+' confirmed operations. No channels, roles or permissions deleted or changed beyond the reviewed appearance and order.',data:{completed,total}};
 }
 case 'editor-publish-layout':{
  const channels=await call(g+'/channels'),plan=batchArrangePlan(channels,guild,fields);
  if(!plan.patch.length)return 'Layout already matches your draft.';
  await call(g+'/channels','PATCH',plan.patch,reason);
  const after=await call(g+'/channels');
  if(!plan.verify(after))return {message:'Discord accepted the request but the final layout could not be verified. Review the current server before retrying.',data:{partial:true}};
  return 'Layout published. Discord confirmed the final channel order.';
 }
 case 'editor-arrange':{
  const channels=await call(g+'/channels'),plan=arrangePlan(channels,guild,fields);
  if(!plan.patch.length)return 'Layout already matches your preview.';
  await call(g+'/channels','PATCH',plan.patch,reason);
  const after=await call(g+'/channels');
  if(!Array.isArray(after)||!arrangementConfirmed(after,plan,fields.channel))return {message:'Discord accepted the request, but the exact layout could not be confirmed. Review the live layout before trying again.',data:{partial:true}};
  return 'Layout saved. Discord confirmed the new order. Channel permissions were not changed.';
 }
 case 'editor-name':
  requireIt(clean(fields.name.trim(),2,100),'Server name must be 2–100 characters.');
  await call(g,'PATCH',{name:fields.name.trim()},reason);break;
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
 case 'editor-channel-move':
 case 'channel-move':{
  requireIt(id(fields.channel)&&(fields.parent===''||id(fields.parent)),'Invalid channel or category.');
  const c=await call('/channels/'+fields.channel);
  requireIt(c.guild_id===guild&&[0,2].includes(c.type),'Only text and voice channels in this server can be moved.');
  if(action==='editor-channel-move')requireIt(!(c.permission_overwrites||[]).length,'Channels with custom access must be moved directly in Discord.');
  if(fields.parent){const parent=await call('/channels/'+fields.parent);requireIt(parent.guild_id===guild&&parent.type===4,'Destination category must belong to this server.');if(action==='editor-channel-move')requireIt(!(parent.permission_overwrites||[]).length,'Categories with custom access must be managed directly in Discord.');}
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
export function requestFactory(token){
 return async(path,method='GET',body,reason)=>{
  const headers={Authorization:'Bot '+token};
  if(body!==undefined)headers['Content-Type']='application/json';
  if(reason)headers['X-Audit-Log-Reason']=encodeURIComponent(reason);
  const r=await fetch(api+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(9000),redirect:'error'});
  if(!r.ok)throw new Refused('Discord rejected the request (HTTP '+r.status+'). Check permissions and current server state.');
  return r.status===204?null:r.json();
 };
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
   action=Object.hasOwn(actions,request.action)?request.action:'unknown';
   const response=await fetch(api+'/users/@me',{headers:{Authorization:bearer},signal:AbortSignal.timeout(8000),redirect:'error'});
   requireIt(response.ok,'Discord sign-in could not be verified.');
   const user=await response.json();actor=id(user.id)?user.id:'unknown';
   requireIt(actor===cfg.owner,'Configured server owner required.');
   const bot=JSON.parse(fs.readFileSync('/home/ubuntu/escapers/app/local-config.json','utf8').replace(/^\uFEFF/,''));
   requireIt(String(bot.guildId)===cfg.guild&&typeof bot.token==='string'&&bot.token,'Server configuration changed. Reconfigure before continuing.');
   const message=await execute({action:request.action,fields:request.fields,actor,owner:cfg.owner,guild:cfg.guild,call:requestFactory(bot.token)});
   const target=['member','role','channel'].map(k=>request.fields[k]).find(id)||'-';
   console.log('Website server action success: '+action+' actor='+actor+' target='+target);
   return typeof message==='string'?reply(200,message):reply(message.data?.partial?409:200,message.message,message.data);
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
