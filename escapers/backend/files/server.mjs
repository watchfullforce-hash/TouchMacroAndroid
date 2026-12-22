import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { inventoryLinks, renderInventory } from './server-inventory.mjs';
import { controlLink, renderControls, sendControl, renderBingo, sendBingo, renderDiscordEditor } from './server-controls.mjs';

const oauth = JSON.parse(fs.readFileSync('/etc/escapers-web/oauth.json','utf8'));
const {ownerId, guildId} = JSON.parse(fs.readFileSync('/etc/escapers-web/site.json','utf8'));
const stateDir = '/var/lib/escapers-updater';
const stages = ['Check GitHub', 'Download release', 'Verify checksum', 'Install dependencies',
  'Run tests and audit', 'Back up bot data', 'Switch releases', 'Confirm Discord connection'];
const panelScript = fs.readFileSync(new URL('./update.js', import.meta.url));
const websiteScript = fs.readFileSync(new URL('./combined-update.js', import.meta.url));
const combinedDir = '/var/lib/escapers-update-all';
const websiteDir = '/var/lib/escapers-web-release';
async function websiteFeature() {
  const release = fs.readFileSync(websiteDir + '/releases/current','utf8').trim();
  if (!/^[a-f0-9]{64}$/.test(release)) throw Error('Invalid website release');
  return import(websiteDir + '/releases/' + release + '.mjs');
}
const origin = 'https://escapers-clan.duckdns.org';
const api = 'https://discord.com/api/v10';

const pending = new Map();
const sessions = new Map();
const idleMs=60*60*1000;
const maxSessionSeconds=8*60*60;
function trackPageVisit(req,res,url,sid,session){
  // Only successful, interactive visits count. Polling must not keep an unattended admin session alive.
  if(url.pathname.startsWith('/api/')||req.headers['sec-fetch-site']==='cross-site')return;
  const navigation=req.method==='GET'&&(req.headers['sec-fetch-mode']==='navigate'||
    (!req.headers['sec-fetch-mode']&&req.headers.accept?.includes('text/html')));
  const action=req.method==='POST'&&req.headers.origin===origin;
  if(!navigation&&!action)return;
  res.once('finish',()=>{
    const now=Date.now();
    if(res.statusCode>=400||sessions.get(sid)!==session||session.expires<=now)return;
    session.expires=Math.min(now+idleMs,session.deadline);
  });
}
const random = () => crypto.randomBytes(32).toString('hex');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

setInterval(() => {
  for (const map of [pending, sessions])
    for (const [key, value] of map)
      if (value.expires <= Date.now()) map.delete(key);
}, 60000).unref();

function cookie(res, name, value, age) {
  res.appendHeader('Set-Cookie',
    `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`);
}

function getCookie(req, name) {
  return (req.headers.cookie || '').split(';')
    .map(x => x.trim()).find(x => x.startsWith(name+'='))?.slice(name.length+1);
}

function redirect(res, url) {
  res.writeHead(303, {Location:url});
  res.end();
}


const portalGroups=[
  {
    "label": "Clan Members",
    "icon": "clan",
    "items": [
      [
        "/clan-hub",
        "Clan Members overview"
      ],
      [
        "/member-profiles",
        "Member profiles & promotions"
      ],
      [
        "/osrs-activity",
        "OSRS player activity (WOM)"
      ],
      [
        "/recruitment",
        "Recruitment & verification"
      ],
      [
        "/clan-analytics",
        "Clan analytics"
      ],
      [
        "/hall-of-fame",
        "Clan hall of fame"
      ],
      [
        "/member-dashboard",
        "Clan member dashboard"
      ],
      [
        "/clan-achievements",
        "Clan achievements"
      ]
    ]
  },
  {
    "label": "OSRS PvM",
    "icon": "clan",
    "items": [
      [
        "/pvm-hub",
        "OSRS PvM overview"
      ],
      [
        "/pvm-planner",
        "PvM planner"
      ],
      [
        "/raid-teams",
        "Raid teams"
      ],
      [
        "/pvm-mentors",
        "PvM mentors"
      ],
      [
        "/boss-records",
        "Boss records"
      ],
      [
        "/kill-counts",
        "Kill counts"
      ],
      [
        "/collection-race",
        "Collection log races"
      ]
    ]
  },
  {
    "label": "OSRS Skilling",
    "icon": "automation",
    "items": [
      [
        "/skilling-hub",
        "OSRS Skilling overview"
      ],
      [
        "/player-hub",
        "OSRS Player Hub"
      ],
      [
        "/skill-planner",
        "Skilling calculator"
      ],
      [
        "/skill-races",
        "Skill races"
      ],
      [
        "/personal-goals",
        "Personal goals"
      ]
    ]
  },
  {
    "label": "Events & Bingo",
    "icon": "bingo",
    "items": [
      [
        "/events-hub",
        "Events & Bingo overview"
      ],
      [
        "/bingo",
        "Bingo boards"
      ],
      [
        "/event-calendar",
        "Event calendar"
      ],
      [
        "/clan-events",
        "SOTW / BOTW"
      ],
      [
        "/giveaways",
        "Giveaways"
      ],
      [
        "/loot-tracker",
        "Loot tracker"
      ],
      [
        "/member-insights",
        "Loot rankings"
      ],
      [
        "/weekly-reports",
        "Weekly reports"
      ],
      [
        "/bossing-groups",
        "Bossing group finder"
      ],
      [
        "/event-signups",
        "Clan event sign-ups"
      ],
      [
        "/loot-split",
        "Loot split calculator"
      ],
      [
        "/clan-goals",
        "Clan goals"
      ],
      [
        "/clan-challenges",
        "Clan challenges"
      ],
      [
        "/monthly-recap",
        "Monthly clan recap"
      ]
    ]
  },
  {
    "label": "Gaming",
    "icon": "community",
    "items": [
      [
        "/gaming-hub",
        "Gaming overview"
      ],
      [
        "/gaming-groups",
        "Looking for group"
      ],
      [
        "/game-nights",
        "Game nights"
      ],
      [
        "/game-votes",
        "Game voting"
      ],
      [
        "/gaming-profiles",
        "Gaming profiles"
      ],
      [
        "/tournaments",
        "Tournament builder"
      ],
      [
        "/gaming-challenges",
        "Gaming challenges"
      ],
      [
        "/game-releases",
        "Release calendar"
      ],
      [
        "/game-news",
        "Game news"
      ]
    ]
  },
  {
    "label": "Discord Server",
    "icon": "discord",
    "items": [
      [
        "/discord-hub",
        "Discord Server overview"
      ],
      [
        "/discord-members",
        "Discord members"
      ],
      [
        "/discord-roles",
        "Roles"
      ],
      [
        "/discord-channels",
        "Channels"
      ],
      [
        "/discord-editor",
        "Discord editor",
        true
      ],
      [
        "/discord-controls",
        "Advanced server controls",
        true
      ]
    ]
  },
  {
    "label": "Community",
    "icon": "community",
    "items": [
      [
        "/community-hub",
        "Community overview"
      ],
      [
        "/announcements",
        "Messages & polls"
      ],
      [
        "/support-tickets",
        "Support tickets"
      ],
      [
        "/community-tools",
        "Levels, coins & birthdays"
      ],
      [
        "/voice-tools",
        "Voice rooms"
      ],
      [
        "/server-statistics",
        "Server statistics & invites"
      ],
      [
        "/suggestions",
        "Suggestions board"
      ],
      [
        "/personal-reminders",
        "Personal reminders"
      ],
      [
        "/reward-shop",
        "Reward shop"
      ],
      [
        "/reputation",
        "Reputation"
      ],
      [
        "/daily-trivia",
        "Daily trivia"
      ]
    ]
  },
  {
    "label": "Automation & Safety",
    "icon": "automation",
    "items": [
      [
        "/automation-hub",
        "Automation & Safety overview"
      ],
      [
        "/automation",
        "Welcome, roles & commands",
        true
      ],
      [
        "/automation-rules",
        "Automation rules"
      ],
      [
        "/moderation-tools",
        "Moderation & safety"
      ],
      [
        "/discord-moderation",
        "Timeouts & permissions"
      ]
    ]
  },
  {
    "label": "Settings & Access",
    "icon": "settings",
    "items": [
      [
        "/administration-hub",
        "Settings & Access overview"
      ],
      [
        "/feature-status",
        "Feature library"
      ],
      [
        "/feature-presets",
        "Feature setup presets"
      ],
      [
        "/setup-assistant",
        "Setup assistant"
      ],
      [
        "/settings",
        "Bot settings"
      ],
      [
        "/bot-managers", "Bot Managers", true
      ],
      [
        "/staff-permissions",
        "Staff permissions",
        true
      ]
    ]
  },
  {
    "label": "System & Maintenance",
    "icon": "maintenance",
    "items": [
      [
        "/maintenance-hub",
        "System & Maintenance overview"
      ],
      [
        "/notifications",
        "Notifications"
      ],
      [
        "/system-health",
        "System health"
      ],
      [
        "/diagnostics",
        "Error centre"
      ],
      [
        "/feature-tests",
        "Feature tests"
      ],
      [
        "/backups",
        "Backups & recovery",
        true
      ],
      [
        "/audit-log",
        "Audit log"
      ],
      [
        "/website-updates",
        "Software updates",
        true
      ]
    ]
  }
];
const portalIcons={
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 community:'<circle cx="9" cy="7" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2"/>',
 automation:'<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',
 home:'<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-6h6v6"/>',
 clan:'<path d="M8 3h8v6a4 4 0 0 1-8 0zM8 5H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-5 3h10"/>',
 discord:'<path d="M4 4h16v13H9l-5 4z"/><path d="M8 10h.01M12 10h.01M16 10h.01" stroke-width="3"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="7"/>',
 maintenance:'<path d="M4 12h4l3-7 3 14 3-7h3"/><rect x="2" y="3" width="20" height="18" rx="3"/>',
 bingo:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18m6-18v18M3 9h18M3 15h18"/>'
};
function portalIcon(key){return '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+portalIcons[key]+'</svg>'}
const portalSearchAliases={"/":"home overview dashboard online offline member count","/member-profiles":"rsn username promotion inactive inactivity approval profile","/osrs-activity":"wise old man wom osrs game xp boss kills inactivity active absence progression","/recruitment":"join application applicant accept decline recruit guest verified verification onboarding","/member-insights":"loot drops gp rankings treasure","/clan-analytics":"growth activity statistics rankings recruitment xp","/bingo":"board tile team drop claim points competition","/event-calendar":"schedule dates upcoming calendar","/clan-events":"wise old man wom skill boss week sotw botw standings","/giveaways":"prize draw winners","/loot-tracker":"drop gp value loot","/weekly-reports":"recap summary report schedule","/discord-members":"users nickname member search","/discord-roles":"rank permissions role","/discord-channels":"channel category text voice","/discord-controls":"edit discord roles channels permissions","/announcements":"embed message poll publish schedule","/support-tickets":"help support close ticket","/community-tools":"xp levels rewards coins economy birthdays","/voice-tools":"voice rooms lobby join create","/server-statistics":"growth invite activity statistics","/automation":"welcome goodbye autorole automatic role reaction roles commands antispam anti spam","/automation-rules":"when then trigger keyword automation","/moderation-tools":"filter blocked words warnings raid surge spam safety","/discord-moderation":"timeouts moderation permissions","/feature-status":"enable disable toggle on off features","/setup-assistant":"setup wizard checklist missing permissions configure","/settings":"bot configuration loot mode","/bot-managers":"admin owner access delegate updates","/staff-permissions":"staff access delegated moderator admin role","/notifications":"alerts problems missing errors","/system-health":"online offline cpu ram uptime latency ping connection","/diagnostics":"error logs troubleshooting copy diagnostics","/feature-tests":"test preview sample","/backups":"backup restore recovery database download","/audit-log":"history actions audit","/website-updates":"update everything version install upgrade"};
function portalSidebar(ctx){
 if(!ctx?.admin)return '';
 const link=([href,label],top=false)=>'<a class="portal-side-link'+(top?' portal-side-home':'')+'" href="'+href+'"'+(ctx.path===href?' aria-current="page"':'')+' data-menu-link data-search-terms="'+esc(portalSearchAliases[href]||'')+'">'+ (top?portalIcon(top):'')+'<span>'+esc(label)+'</span></a>';
 const groups=portalGroups.map(g=>{
  const visible=g.items.filter(x=>!x[2]||ctx.owner===true&&!(ctx.manager&&['/bot-managers','/staff-permissions'].includes(x[0])));
  const active=visible.some(x=>x[0]===ctx.path);
  const items=visible.filter(([href])=>!['/feature-status','/settings'].includes(href));
  return '<details class="portal-side-group" data-menu-group'+(active?' open':'')+'><summary'+(active?' class="portal-group-active"':'')+'>'+portalIcon(g.icon)+'<span>'+esc(g.label)+'</span><svg class="portal-chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg></summary><div class="portal-side-items">'+items.map(x=>link(x)).join('')+'</div></details>';
 }).join('');
 return '<aside id="portal-sidebar" class="portal-sidebar" aria-label="Website menu"><div class="portal-side-inner"><div class="portal-side-heading"><span>WORKSPACE</span><small>'+esc(ctx.manager?'Bot Manager':ctx.owner?'Owner':'Administrator')+'</small></div><div class="portal-menu-search" hidden><label for="portal-menu-search">Find a tool</label><input id="portal-menu-search" type="search" placeholder="Search tools…" autocomplete="off" maxlength="80"><p id="portal-menu-count" class="portal-menu-count" role="status"></p></div><nav aria-label="Main navigation">'+'<div class="portal-primary-nav">'+link(['/','Dashboard'],'home')+link(['/feature-status','Feature library'],'bingo')+link(['/settings','Settings'],'settings')+'</div>'+groups+'<p class="portal-menu-empty" hidden>No matching tools.</p></nav><div class="portal-side-footer">Escapers · Clan management</div></div></aside><button type="button" tabindex="-1" aria-hidden="true" class="portal-backdrop" aria-label="Close menu"></button>';
}
function portalMobileNav(ctx){
 if(!ctx?.admin)return '';
 const group=portalGroups.find(g=>g.items.some(x=>x[0]===ctx.path)),current=ctx.path==='/'?'home':ctx.path==='/feature-status'?'features':group?.label==='Clan Members'?'members':group?.label==='Events & Bingo'?'events':group?.label==='Settings & Access'?'settings':'more';
 const tabs=[['/','Home','home','home'],['/clan-hub','Members','community','members'],['/feature-status','Features','bingo','features'],['/administration-hub','Settings','settings','settings']];
 return '<nav class="portal-bottom-nav" aria-label="Mobile navigation">'+tabs.map(([href,label,icon,key])=>'<a href="'+href+'"'+(current===key?' aria-current="'+(ctx.path===href?'page':'location')+'"':'')+'>'+portalIcon(icon)+'<span>'+label+'</span></a>').join('')+'<button type="button" class="portal-bottom-more" aria-controls="portal-sidebar" aria-expanded="false"'+(current==='more'?' data-current="true"':'')+'>'+portalIcon('menu')+'<span>More</span></button></nav>';
}
function portalModeBar(ctx,status){
 if(!ctx?.admin||status!==200||ctx.path==='/')return '';
 return '<div class="portal-mode-bar" hidden><span>View</span><div role="group" aria-label="Interface mode"><button type="button" data-portal-mode="simple" aria-pressed="true">Simple</button><button type="button" data-portal-mode="advanced" aria-pressed="false">Advanced</button></div></div>';
}
function portalHeader(ctx){
 const brand='<a class="portal-brand" href="'+(ctx?.admin?'/':ctx?'/bingo':'/')+'"><span class="portal-mark">E</span><span>Escapers</span></a>';
 if(!ctx)return '<header class="portal-top"><div class="portal-top-inner">'+brand+'</div></header>';
 const menu=ctx.admin?'<button class="portal-menu-toggle" type="button" aria-label="Toggle navigation menu" aria-controls="portal-sidebar" aria-expanded="true">'+portalIcon('menu')+'<span>Menu</span></button>':'';
 return '<header class="portal-top"><div class="portal-top-inner">'+menu+brand+(ctx.admin?'<button type="button" class="portal-find-tool" aria-label="Find a tool" title="Find a tool (Ctrl+K)"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><span>Find a tool</span></button>':'')+'<span class="portal-server">'+esc(ctx.server||(ctx.admin?'Clan portal':'Bingo'))+'</span><details class="portal-account"><summary aria-label="Account menu">'+esc(ctx.name||'Account')+'</summary><div><small>'+esc(ctx.owner?'Server owner':ctx.admin?'Administrator':'Clan member')+'</small><a href="/my-profile">My clan profile</a><button type="button" data-appearance>Appearance</button><form method="post" action="/logout"><button type="submit">Sign out</button></form></div></details></div></header>';
}
const portalMenuScript=String.raw`(()=>{
 const root=document.body,sidebar=document.getElementById('portal-sidebar'),toggle=document.querySelector('.portal-menu-toggle');
 if(!sidebar||!toggle)return;
 const media=window.matchMedia('(max-width: 860px)'),main=document.getElementById('portal-main'),account=document.querySelector('.portal-account'),brand=document.querySelector('.portal-brand'),backdrop=document.querySelector('.portal-backdrop');
 const groups=[...sidebar.querySelectorAll('[data-menu-group]')],links=[...sidebar.querySelectorAll('[data-menu-link]')],search=sidebar.querySelector('#portal-menu-search'),searchBox=sidebar.querySelector('.portal-menu-search'),empty=sidebar.querySelector('.portal-menu-empty');
 const finder=document.querySelector('.portal-find-tool'),countLabel=document.getElementById('portal-menu-count'),bottom=document.querySelector('.portal-bottom-nav'),more=bottom?.querySelector('.portal-bottom-more');
 let savedOpen=null,returnFocus=toggle;
 root.classList.add('portal-menu-ready');
 if(document.querySelector('.focus-editor')&&!media.matches)root.classList.add('portal-menu-collapsed');
 searchBox.hidden=false;
 function clearFilter(){
  search.value='';links.forEach(x=>x.hidden=false);groups.forEach((g,i)=>{g.hidden=false;if(savedOpen)g.open=savedOpen[i]});savedOpen=null;empty.hidden=true;if(countLabel)countLabel.textContent='';
 }
 function sync(){
  const mobile=media.matches,open=mobile?root.classList.contains('portal-menu-open'):!root.classList.contains('portal-menu-collapsed');
  toggle.setAttribute('aria-expanded',String(open));toggle.setAttribute('aria-label',open?'Close navigation menu':'Open navigation menu');
  sidebar.inert=!open;
  if(main)main.inert=mobile&&open;
  if(account)account.inert=mobile&&open;
  if(brand)brand.inert=mobile&&open;
  if(finder)finder.inert=mobile&&open;
  if(bottom)bottom.inert=mobile&&open;if(more)more.setAttribute('aria-expanded',String(mobile&&open));
 }
 function closeMobile(restore=true){
  if(!root.classList.contains('portal-menu-open'))return;
  root.classList.remove('portal-menu-open');sync();clearFilter();if(restore)returnFocus.focus();
 }
 function openSearch(){returnFocus=finder||toggle;if(media.matches)root.classList.add('portal-menu-open');else root.classList.remove('portal-menu-collapsed');sync();search.focus();search.select();}
 finder?.addEventListener('click',openSearch);
 toggle.addEventListener('click',()=>{
  returnFocus=toggle;
  if(media.matches){
   if(root.classList.contains('portal-menu-open'))closeMobile();
   else{root.classList.add('portal-menu-open');sync();links.find(l=>l.getAttribute('aria-current')==='page')?.focus();if(!sidebar.contains(document.activeElement))links[0]?.focus()}
  }else{root.classList.toggle('portal-menu-collapsed');sync();if(!sidebar.inert)links[0]?.focus()}
 });
 more?.addEventListener('click',()=>{if(!media.matches)return;returnFocus=more;root.classList.add('portal-menu-open');sync();links.find(l=>l.getAttribute('aria-current')==='page')?.focus();if(!sidebar.contains(document.activeElement))links[0]?.focus()});
 backdrop?.addEventListener('click',()=>closeMobile());
 function resize(){root.classList.remove('portal-menu-open');sync();clearFilter()}
 if(media.addEventListener)media.addEventListener('change',resize);else media.addListener(resize);
 document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openSearch();return}
  if(e.key==='Escape'&&media.matches&&root.classList.contains('portal-menu-open')){e.preventDefault();closeMobile()}
  else if(e.key==='Escape'&&search.value&&sidebar.contains(document.activeElement)){clearFilter();search.focus()}
  if(e.key==='Tab'&&media.matches&&root.classList.contains('portal-menu-open')){
   const controls=[toggle,...sidebar.querySelectorAll('input,summary,a[href]')].filter(x=>!x.hidden&&x.getClientRects().length>0);
   if(e.shiftKey&&document.activeElement===controls[0]){e.preventDefault();controls.at(-1)?.focus()}
   else if(!e.shiftKey&&document.activeElement===controls.at(-1)){e.preventDefault();toggle.focus()}
  }
 });
 search.addEventListener('input',()=>{
  const q=search.value.trim().toLowerCase();
  if(!q){clearFilter();return}
  if(!savedOpen)savedOpen=groups.map(g=>g.open);
  let count=0;
  for(const g of groups){const label=g.querySelector('summary').textContent.toLowerCase(),children=[...g.querySelectorAll('[data-menu-link]')];for(const l of children){l.hidden=!q.split(/\s+/).every(word=>(l.textContent+' '+label+' '+(l.dataset.searchTerms||'')).toLowerCase().includes(word));if(!l.hidden)count++}g.hidden=children.every(l=>l.hidden);g.open=!g.hidden}
  for(const link of links.filter(l=>l.classList.contains('portal-side-home'))){link.hidden=!q.split(/\s+/).every(word=>(link.textContent+' '+(link.dataset.searchTerms||'')).toLowerCase().includes(word));if(!link.hidden)count++}empty.hidden=count!==0;if(countLabel)countLabel.textContent=count+' matching '+(count===1?'tool':'tools');
 });
 search.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();const matches=links.filter(l=>!l.hidden&&!l.closest('[data-menu-group]')?.hidden);if(search.value.trim()&&matches.length===1)matches[0].click();}});
 sync();
})();`;
const portalControlsScript="(()=>{\n const routine=new Set(['community-xp','community-birthday','community-tickets','expansion-economy','expansion-voice','expansion-invites','rule-save','profile-config','profile-claim','profile-osrs-config','profile-osrs-absence']);\n const numberNames=new Set(['threshold','raidCount','rewardLevel','daily','cooldown','points','inactiveDays','approvalDays','warning','inactive','days','slowmode','limit','position']);\n const discreteNames=new Set(['threshold','window','minutes']);\n const choiceNames=new Set(['size','teams','repeat','weekday']);\n const optionalFields={'community-xp':['channel','role','rewardLevel'],'community-birthday':['channel'],'community-tickets':['channel','category'],'expansion-economy':['daily'],'expansion-voice':['lobby'],'events-schedule':['minutes'],'report-schedule':['weekday','time'],'staff-events-schedule':['minutes'],'staff-report-schedule':['weekday','time'],'automation-welcome':['channel','message'],'automation-goodbye':['channel','message'],'automation-role':['role'],'automation-commands':['channel'],'automation-spam':['channel','threshold','window','mode']};\n const draftActions=new Set(['community-embed','community-schedule','community-poll','community-warn','automation-command-save','automation-reaction-save','profile-claim','staff-events-schedule','staff-report-schedule','bingo-create','bingo-tile','bingo-team','bingo-title','bingo-configure','profile-osrs-absence']);\n const configActions=new Set(['events-schedule','report-schedule','loot-mode','automation-welcome','automation-goodbye','automation-role','automation-commands','automation-reaction-toggle','automation-spam','onboarding-save','community-moderation','community-xp','community-birthday','community-tickets','expansion-economy','expansion-voice','expansion-invites','rule-save','bingo-discord','profile-config','profile-osrs-config']);\n let controlId=0;const dirtyForms=new Set();\n const all=(root,q)=>[...root.querySelectorAll(q)];\n const make=(tag,cls)=>{const el=document.createElement(tag);if(cls)el.className=cls;return el};\n const openAncestors=el=>{for(let node=el;node;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true};\n let dirtyBar=null;\n function showDirty(){\n  if(!dirtyBar&&dirtyForms.size){const main=document.querySelector('main');if(!main)return;dirtyBar=make('div','portal-unsaved-summary');dirtyBar.setAttribute('role','status');const label=make('span'),button=make('button');label.setAttribute('data-dirty-count','');button.type='button';button.textContent='Review changes';button.addEventListener('click',()=>{const f=dirtyForms.values().next().value;if(!f)return;openAncestors(f);const note=f.querySelector('.portal-save-note')||f;note.tabIndex=-1;note.scrollIntoView?.({block:'center',behavior:'auto'});note.focus({preventScroll:true});});dirtyBar.append(label,button);const heading=main.querySelector('h1');if(heading)heading.after(dirtyBar);else main.prepend(dirtyBar);}\n  if(dirtyBar){dirtyBar.hidden=!dirtyForms.size;dirtyBar.querySelector('[data-dirty-count]').textContent=dirtyForms.size+' '+(dirtyForms.size===1?'form has':'forms have')+' unsaved changes';}\n }\n const modeBar=document.querySelector('.portal-mode-bar');\n let mode='simple';\n if(modeBar){try{if(localStorage.getItem('escapers-interface-mode')==='advanced')mode='advanced'}catch{}modeBar.hidden=false;}\n const modePanels=new Set();\n function applyMode(next,save=false){\n  mode=next==='advanced'?'advanced':'simple';\n  if(modeBar){document.body.dataset.portalMode=mode;for(const b of all(modeBar,'[data-portal-mode]'))b.setAttribute('aria-pressed',String(b.dataset.portalMode===mode));if(save)try{localStorage.setItem('escapers-interface-mode',mode)}catch{}}\n  for(const update of modePanels)update();\n }\n if(modeBar){for(const b of all(modeBar,'[data-portal-mode]'))b.addEventListener('click',()=>applyMode(b.dataset.portalMode,true));for(const panel of all(document,'details[data-advanced-panel]'))modePanels.add(()=>{panel.open=mode==='advanced'});applyMode(mode);}\n const guideSteps={\n  'automation-welcome':[['enabled','Enable or disable welcome messages'],['channel','Choose the destination channel'],['message','Write your welcome message']],\n  'automation-goodbye':[['enabled','Enable or disable goodbye messages'],['channel','Choose the destination channel'],['message','Write your goodbye message']],\n  'automation-role':[['enabled','Enable or disable automatic roles'],['role','Choose the role for new members']],\n  'community-birthday':[['enabled','Enable or disable birthdays'],['channel','Choose the announcement channel']],\n  'events-schedule':[['enabled','Enable or pause event updates'],['minutes','Choose the refresh interval']],\n  'report-schedule':[['enabled','Enable or pause reports'],['weekday','Choose a posting day'],['time','Choose the UK posting time']],\n  'profile-osrs-config':[['enabled','Enable or disable OSRS tracking'],['warning','Choose the low activity threshold'],['inactive','Choose the inactivity review threshold']]\n };\n function addGuide(form,action){\n  if(!modeBar||!guideSteps[action])return;\n  const steps=guideSteps[action].map(([name,title])=>({title,field:form.querySelector('[name=\"'+name+'\"]')})).filter(x=>x.field);\n  const submit=form.querySelector('button[type=\"submit\"]');if(!steps.length||!submit)return;\n  const launch=make('button','portal-guide-launch'),panel=make('div','portal-guide-panel'),heading=make('strong'),progress=make('progress'),text=make('p'),buttons=make('div','portal-guide-buttons'),back=make('button'),next=make('button'),exit=make('button');\n  launch.type=back.type=next.type=exit.type='button';launch.textContent='Guide me through setup';back.textContent='Back';exit.textContent='Close guide';progress.max=steps.length+1;progress.setAttribute('aria-label','Setup guide progress');panel.hidden=true;panel.setAttribute('aria-label','Guided setup');buttons.append(back,next,exit);panel.append(heading,progress,text,buttons);form.prepend(launch,panel);\n  let index=0,target=null;\n  function clear(){target?.classList.remove('portal-guided-target');target=null;}\n  function show(focus=false){clear();const final=index===steps.length;heading.textContent='Step '+(index+1)+' of '+(steps.length+1);progress.value=index+1;text.textContent=final?'Review your choices. Use the original Save button to apply them. Nothing has been saved yet.':steps[index].title;back.disabled=index===0;next.textContent=final?'Finish guide':'Next';const field=final?submit:steps[index].field;target=field.closest('label')||field;openAncestors(target);for(let p=target;p&&p!==form;p=p.parentElement)if(p.hidden&&p.matches('[data-profile-options],[data-osrs-thresholds]'))p.hidden=false;target.classList.add('portal-guided-target');if(focus){target.scrollIntoView?.({block:'center',behavior:'auto'});}}\n  function close(){clear();panel.hidden=true;launch.hidden=false;launch.focus();}\n  launch.addEventListener('click',()=>{index=0;launch.hidden=true;panel.hidden=false;show(true)});back.addEventListener('click',()=>{if(index>0){index--;show(true)}});next.addEventListener('click',()=>{if(index===steps.length){close();submit.focus();return}index++;show(true)});exit.addEventListener('click',close);form.addEventListener('reset',()=>{if(!panel.hidden)close()});\n }\n const errors=new WeakMap();\n function clearError(form){const msg=errors.get(form);if(msg){msg.hidden=true;msg.textContent='';} }\n function validationError(field){\n  const form=field.form;if(!form||!form.matches(formSelector))return;\n  openAncestors(field);const wrapper=field.closest('[hidden]');if(wrapper&&wrapper.matches('[data-osrs-thresholds],[data-profile-options]'))wrapper.hidden=false;\n  let msg=errors.get(form);if(!msg){msg=make('p','portal-validation-note');msg.setAttribute('role','alert');const submit=form.querySelector('button[type=\"submit\"]');if(submit)submit.before(msg);else form.append(msg);errors.set(form,msg);}\n  if(msg.hidden||!msg.textContent){const label=fieldLabel(field,field.name==='confirm'?'Confirmation':field.name||'Required setting');msg.textContent='Check '+label.replace(/:$/,'')+': '+(field.validationMessage||'Enter a valid value.');msg.hidden=false;}\n }\n\n const labelText=(el,fallback)=>{const l=el.closest('label');return l?[...l.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).filter(Boolean).join(' ')||fallback:fallback};\n const fieldLabel=(el,fallback)=>el.getAttribute('aria-label')||labelText(el,fallback);\n const searchNames=new Set(['channel','role','user','member','category','source','lobby','guest','verified','clanmember','recruit','verifyChannel','applyChannel','review','staff','rewardRole','target','parent','targetRole','item','bit']);\n function addSelectSearch(select){\n  if(!searchNames.has(select.name)||select.disabled||select.multiple||select.options.length<9)return;\n  const wrap=make('div','portal-choice-search'),head=make('button','portal-choice-open'),panel=make('div','portal-choice-panel'),input=make('input'),results=make('div','portal-choice-results'),status=make('p','portal-choice-status');\n  head.type='button';head.textContent='Find '+fieldLabel(select,'an option').toLowerCase();head.setAttribute('aria-expanded','false');panel.hidden=true;\n  input.type='search';input.placeholder='Type a name…';input.setAttribute('aria-label','Search '+fieldLabel(select,'options'));input.autocomplete='off';input.maxLength=80;\n  status.setAttribute('role','status');panel.append(input,status,results);wrap.append(head,panel);\n  const label=select.closest('label');(label||select).after(wrap);\n  const render=()=>{results.replaceChildren();const q=input.value.trim().toLowerCase(),matches=[...select.options].filter(o=>o.value&&!o.disabled&&!o.parentElement?.disabled&&(!q||o.textContent.toLowerCase().includes(q)));status.textContent=matches.length?matches.length+' matching options'+(matches.length>8?' · showing first 8':''):'No matching options';for(const o of matches.slice(0,8)){const b=make('button');b.type='button';b.textContent=o.textContent;b.setAttribute('aria-pressed',String(o.selected));b.addEventListener('click',()=>{select.value=o.value;select.dispatchEvent(new Event('change',{bubbles:true}));panel.hidden=true;head.setAttribute('aria-expanded','false');head.focus();});results.append(b)}};\n  head.addEventListener('click',()=>{panel.hidden=!panel.hidden;head.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden){input.value='';render();input.focus()}});\n  input.addEventListener('input',render);input.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();if(e.key==='Escape'){panel.hidden=true;head.setAttribute('aria-expanded','false');head.focus()}});\n  select.addEventListener('change',()=>{if(!panel.hidden)render()});\n  select.form?.addEventListener('reset',()=>{panel.hidden=true;head.setAttribute('aria-expanded','false');input.value=''});\n }\n const enhanced=new WeakSet(),formSelector='main form[action=\"/manage\"],main form[action=\"/bingo\"],main form[action=\"/my-profile\"],main form[action=\"/staff-workspace\"],main form[action=\"/discord-controls\"]';\n function enhanceForm(form){\n  if(enhanced.has(form)||form.classList.contains('feature-switch-form'))return;enhanced.add(form);\n  const action=form.querySelector('input[name=\"action\"]')?.value;\n  const syncs=[];\n  for(const select of all(form,'select')){\n   if(select.disabled||select.multiple)continue;\n   addSelectSearch(select);\n   if(select.options.length>8)continue;\n   const options=[...select.options],values=options.map(o=>o.value);\n   if(['enabled','raid','track','announcements','activity','promotion','hoist','mentionable','nsfw'].includes(select.name)&&values.length===2&&values.includes('0')&&values.includes('1')&&['0','1'].includes(select.value)){\n    const wrap=make('span','portal-toggle-wrap'),check=make('input','portal-toggle-input'),track=make('span','portal-toggle-track'),state=make('span','portal-toggle-state');\n    check.type='checkbox';check.setAttribute('aria-label',fieldLabel(select,select.name));\n    const isSwitch=['enabled','activity','promotion'].includes(select.name);\n    if(isSwitch)check.setAttribute('role','switch');else wrap.classList.add('portal-checkbox-wrap');\n    track.setAttribute('aria-hidden','true');state.setAttribute('aria-hidden','true');\n    wrap.append(check,track,state);\n    select.after(wrap);select.hidden=true;\n    const label=select.closest('label');\n    if(label){do{check.id='portal-switch-'+(++controlId)}while(document.getElementById(check.id)!==check);label.htmlFor=check.id;}\n    else{track.addEventListener('click',()=>check.click());state.addEventListener('click',()=>check.click());}\n    const sync=()=>{check.checked=select.value==='1';state.textContent=check.checked?'On':'Off';wrap.classList.toggle('is-on',check.checked)};\n    check.addEventListener('change',()=>{select.value=check.checked?'1':'0';sync();select.dispatchEvent(new Event('change',{bubbles:true}))});\n    select.addEventListener('change',sync);sync();syncs.push(sync);\n   }else if(choiceNames.has(select.name)&&values.length>=2&&values.length<=7&&values.every(v=>v!=='' )&&options.every(o=>!o.disabled&&!o.parentElement?.disabled)&&!select.required&&select.selectedIndex>=0){\n    const choices=make('span','portal-choice-chips');choices.setAttribute('role','group');choices.setAttribute('aria-label',fieldLabel(select,select.name));\n    const buttons=options.map((o,i)=>{const b=make('button');b.type='button';b.textContent=o.textContent;b.addEventListener('click',()=>{select.selectedIndex=i;select.dispatchEvent(new Event('change',{bubbles:true}))});choices.append(b);return b;});\n    select.after(choices);select.hidden=true;\n    const sync=()=>buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===select.selectedIndex)));\n    select.addEventListener('change',sync);sync();syncs.push(sync);\n   }else if(discreteNames.has(select.name)&&values.length>=2&&values.length<=8&&values.every(v=>/^\\d+$/.test(v))&&select.selectedIndex>=0){\n    const wrap=make('span','portal-range-wrap'),range=make('input','portal-range'),out=make('output','portal-range-value');\n    range.type='range';range.min='0';range.max=String(values.length-1);range.step='1';range.setAttribute('aria-label',fieldLabel(select,select.name));\n    wrap.append(range,out);select.after(wrap);select.hidden=true;\n    const sync=()=>{range.value=String(select.selectedIndex);const label=select.options[select.selectedIndex]?.textContent||'';out.textContent=label;range.setAttribute('aria-valuetext',label)};\n    range.addEventListener('input',()=>{select.selectedIndex=Number(range.value);sync();select.dispatchEvent(new Event('change',{bubbles:true}))});\n    select.addEventListener('change',sync);sync();syncs.push(sync);\n   }\n  }\n  for(const input of all(form,'input[type=\"number\"]')){\n   if(input.disabled||!numberNames.has(input.name)||!input.hasAttribute('min')||!input.hasAttribute('max'))continue;\n   const min=Number(input.min),max=Number(input.max),v=Number(input.value);\n   if(!input.value||!Number.isSafeInteger(v)||!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||max<=min||v<min||v>max||input.step==='any')continue;\n   const wrap=make('span','portal-range-wrap portal-compact-range'),range=make('input','portal-range');\n   range.type='range';range.min=input.min;range.max=input.max;range.step=input.step||'1';range.setAttribute('aria-label',fieldLabel(input,input.name)+' slider');\n   input.before(wrap);wrap.append(range,input);\n   const sync=()=>{if(input.value&&input.validity.valid&&Number(input.value)>=min&&Number(input.value)<=max)range.value=input.value;range.setAttribute('aria-valuetext',range.value)};\n   range.addEventListener('input',()=>{input.value=range.value;sync();input.dispatchEvent(new Event('input',{bubbles:true}))});\n   input.addEventListener('input',sync);input.addEventListener('change',sync);sync();syncs.push(sync);\n  }\n  for(const input of all(form,'input[list]')){\n   const list=document.getElementById(input.getAttribute('list'));if(!list||!list.options.length)continue;\n   const box=make('div','portal-choice-search'),head=make('button','portal-choice-open'),panel=make('div','portal-choice-panel'),q=make('input'),results=make('div','portal-choice-results'),status=make('p','portal-choice-status'),picked=make('small','portal-field-help');\n   head.type='button';head.textContent='Choose by name';head.setAttribute('aria-expanded','false');panel.hidden=true;q.type='search';q.placeholder='Search names…';q.setAttribute('aria-label','Search '+fieldLabel(input,'options'));q.maxLength=80;status.setAttribute('role','status');panel.append(q,status,results);box.append(head,picked,panel);(input.closest('label')||input).after(box);\n   const lookup=()=>{const selected=[...list.options].find(o=>o.value===input.value);picked.textContent=selected?(selected.label||selected.value):input.value?'ID entered manually':'No selection';};\n   const render=()=>{results.replaceChildren();const term=q.value.trim().toLowerCase(),matches=[...list.options].filter(o=>(o.label+' '+o.value).toLowerCase().includes(term));status.textContent=matches.length+' matches'+(matches.length>8?' · first 8 shown':'');for(const o of matches.slice(0,8)){const btn=make('button');btn.type='button';btn.textContent=o.label||o.value;btn.addEventListener('click',()=>{input.value=o.value;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));panel.hidden=true;head.setAttribute('aria-expanded','false');head.focus()});results.append(btn)}};\n   head.addEventListener('click',()=>{panel.hidden=!panel.hidden;head.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden){q.value='';render();q.focus()}});q.addEventListener('input',render);q.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();if(e.key==='Escape'){panel.hidden=true;head.setAttribute('aria-expanded','false');head.focus()}});input.addEventListener('input',lookup);form.addEventListener('reset',()=>queueMicrotask(lookup));lookup();\n  }\n  if(action==='bingo-create'){\n   const out=form.querySelector('[data-bingo-estimate]'),size=form.querySelector('[name=\"size\"]'),points=form.querySelector('[name=\"points\"]');\n   if(out&&size&&points){const update=()=>{const n=Number(size.value),p=Number(points.value);out.textContent=Number.isInteger(n)&&n>=3&&n<=5&&points.value&&points.validity.valid?n*n+' tiles · '+n*n*p+' possible points per team':'Enter valid board options.'};form.addEventListener('input',update);form.addEventListener('change',update);form.addEventListener('reset',()=>queueMicrotask(update));update();}\n  }\n  const helps={guest:'Given to new members when they join.',verified:'Granted after verification.',clanmember:'Main membership role given after acceptance.',recruit:'Additional recruit role given after acceptance.',verifyChannel:'Where the Verify button is published.',applyChannel:'Where members apply to join.',category:'Choose the category for private tickets or channels.',hoist:'Show this role separately in the Discord member list.',mentionable:'Allow members to mention the role; Discord permissions still apply.',nsfw:'Mark this channel as age restricted.',slowmode:'Delay between messages; zero disables it.',points:'Points awarded for a completed Bingo tile.',role:'Choose an existing Discord role. Protected roles are checked on the server.'};\n  for(const field of all(form,'select[name],input[name]')){if(field.type==='hidden'||!helps[field.name])continue;const label=field.closest('label');if(!label||label.querySelector('.portal-field-help'))continue;const note=make('small','portal-field-help');note.textContent=helps[field.name];label.append(note);}\n  // Collapse only known, independent optional settings. Native fields keep their\n  // names, validation and values, including when a feature is switched off.\n  if(optionalFields[action]){\n   const enabled=form.querySelector('select[name=\"enabled\"]'),labels=[...new Set(optionalFields[action].map(name=>form.querySelector('[name=\"'+name+'\"]')?.closest('label')).filter(Boolean))];\n   if(enabled&&labels.length&&labels.every(l=>l.parentElement===labels[0].parentElement&&!l.querySelector('[name=\"enabled\"]'))){\n    const panel=make('details','portal-optional-settings'),summary=make('summary');summary.textContent='Optional settings';panel.append(summary);labels[0].before(panel);\n    for(const label of labels){const picker=label.nextElementSibling?.classList.contains('portal-choice-search')?label.nextElementSibling:null;panel.append(label);if(picker)panel.append(picker);}\n    const sync=()=>{panel.open=mode==='advanced'||enabled.value==='1'||labels.some(l=>all(l,'input,select,textarea').some(el=>el.willValidate&&!el.validity.valid));summary.textContent=panel.open?'Feature settings':'Optional settings (saved values retained)'};\n    enabled.addEventListener('change',sync);form.addEventListener('reset',()=>queueMicrotask(sync));modePanels.add(sync);sync();\n   }\n  }\n  if(action==='profile-osrs-config'){\n   const enabled=form.querySelector('select[name=\"enabled\"]'),group=form.querySelector('[data-osrs-thresholds]'),warning=form.querySelector('[name=\"warning\"]'),inactive=form.querySelector('[name=\"inactive\"]'),message=form.querySelector('[data-osrs-threshold-message]');\n   if(enabled&&group&&warning&&inactive&&message){const update=()=>{group.hidden=mode!=='advanced'&&enabled.value!=='1';const bad=Number(warning.value)>=Number(inactive.value);inactive.setCustomValidity(bad?'Choose an inactivity threshold greater than the warning threshold.':'');message.textContent=bad?'Inactivity must be longer than the low activity threshold.':'Low activity after '+warning.value+' days · review after '+inactive.value+' days.';if(bad)group.hidden=false;};form.addEventListener('input',update);form.addEventListener('change',update);form.addEventListener('reset',()=>queueMicrotask(update));modePanels.add(update);update();}\n  }\n  if(action==='profile-osrs-absence'){\n   const presets=form.querySelector('[data-osrs-presets]'),days=form.querySelector('input[name=\"days\"][type=\"number\"]');\n   if(presets&&days){const buttons=all(presets,'button[data-days]'),update=()=>buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.days===days.value)));presets.hidden=false;for(const b of buttons)b.addEventListener('click',()=>{days.value=b.dataset.days;days.dispatchEvent(new Event('input',{bubbles:true}));days.dispatchEvent(new Event('change',{bubbles:true}));});days.addEventListener('input',update);days.addEventListener('change',update);form.addEventListener('reset',()=>queueMicrotask(update));update();}\n  }\n  if(action==='profile-config'){\n   const syncProfileOptions=()=>{for(const group of all(form,'[data-profile-options]')){const select=form.querySelector('select[name=\"'+group.dataset.profileOptions+'\"]');group.hidden=select?.value!=='1';}};\n   form.addEventListener('change',syncProfileOptions);form.addEventListener('reset',()=>queueMicrotask(syncProfileOptions));syncProfileOptions();\n  }\n  if(routine.has(action)){\n   const original=form.querySelector('input[name=\"confirm\"][pattern=\"CONFIRM\"]');\n   if(original&&!original.disabled){\n    const label=original.closest('label');\n    if(label){\n     const replacement=make('label','portal-acknowledge'),check=make('input'),text=make('span');\n     check.type='checkbox';check.required=true;text.textContent='I have checked these settings and want to save them.';\n     replacement.append(check,text);label.after(replacement);label.hidden=true;original.required=false;\n     const sync=()=>{original.value=check.checked?'CONFIRM':''};\n     check.addEventListener('change',sync);sync();syncs.push(sync);\n    }\n   }\n  }\n  if(configActions.has(action)||draftActions.has(action)){\n   const note=make('p','portal-save-note');note.textContent=draftActions.has(action)?'Nothing is sent or applied until you submit.':'Changes take effect only when you save.';note.setAttribute('role','status');\n   const button=form.querySelector('button[type=\"submit\"]');if(button)button.before(note);else form.append(note);\n   const originalValues=()=>JSON.stringify([...new FormData(form)].filter(([key])=>!['csrf','action','confirm'].includes(key)));\n   const baseline=originalValues(),undo=make('button','portal-undo');\n   const enabled=form.querySelector('select[name=\"enabled\"]'),panel=form.closest('details'),summary=panel?.querySelector(':scope > summary');\n   let draftStatus=null;\n   if(enabled&&summary&&configActions.has(action)&&['0','1'].includes(enabled.value)){draftStatus=make('small','portal-draft-state');draftStatus.hidden=true;summary.append(draftStatus);}\nundo.type='button';undo.textContent='Discard changes';undo.hidden=true;note.after(undo);\n   const changed=()=>{const dirty=originalValues()!==baseline;dirty?dirtyForms.add(form):dirtyForms.delete(form);note.textContent=dirty?(draftActions.has(action)?'Unsaved draft — review before submitting.':'Unsaved changes — save to apply.'):(draftActions.has(action)?'Nothing is sent or applied until you submit.':'Changes take effect only when you save.');note.classList.toggle('unsaved',dirty);undo.hidden=!dirty;form.classList.toggle('portal-form-dirty',dirty);if(draftStatus){draftStatus.hidden=!dirty;draftStatus.textContent='Unsaved · '+(enabled.value==='1'?'On':'Off')}showDirty()};\n   undo.addEventListener('click',()=>form.reset());\n   form.addEventListener('input',changed);form.addEventListener('change',changed);\n   form.addEventListener('submit',e=>{if(e.defaultPrevented)return;dirtyForms.delete(form);showDirty();note.textContent=draftActions.has(action)?'Submitting…':'Submitting settings…';note.classList.remove('unsaved');undo.hidden=true;form.classList.remove('portal-form-dirty');if(draftStatus){draftStatus.hidden=false;draftStatus.textContent='Saving…'}queueMicrotask(()=>{if(e.defaultPrevented)changed()})});\n   window.addEventListener('pageshow',changed);\n   form.addEventListener('reset',()=>queueMicrotask(()=>{syncs.forEach(fn=>fn());changed();for(const el of form.querySelectorAll('select,textarea'))el.dispatchEvent(new Event('change',{bubbles:true}));}));\n  }else if(syncs.length)form.addEventListener('reset',()=>queueMicrotask(()=>syncs.forEach(fn=>fn())));\n  addGuide(form,action);\n  if(action){form.addEventListener('input',()=>clearError(form));form.addEventListener('change',()=>clearError(form));form.addEventListener('reset',()=>clearError(form));}\n  if(action&&form.method==='post'){\n   let submitting=false;\n   form.addEventListener('submit',e=>{if(e.defaultPrevented)return;if(submitting){e.preventDefault();return;}submitting=true;form.classList.add('portal-submitting');const button=e.submitter||form.querySelector('button[type=\"submit\"]');if(button)button.setAttribute('aria-busy','true');queueMicrotask(()=>{if(e.defaultPrevented){submitting=false;form.classList.remove('portal-submitting');button?.removeAttribute('aria-busy')}});});\n   window.addEventListener('pageshow',()=>{submitting=false;form.classList.remove('portal-submitting');for(const b of all(form,'[aria-busy=\"true\"]'))b.removeAttribute('aria-busy')});\n  }\n  if(action){for(const input of all(form,'textarea[maxlength],input[type=\"text\"][maxlength],input:not([type])[maxlength]')){if(input.hidden||input.maxLength<1||input.maxLength>5000||!input.closest('label'))continue;const counter=make('small','portal-field-count');input.after(counter);const sync=()=>{counter.textContent=input.value.length+' / '+input.maxLength+' characters';counter.classList.toggle('at-limit',input.value.length>=input.maxLength);};input.addEventListener('input',sync);form.addEventListener('reset',()=>queueMicrotask(sync));sync();}}\n }\n\n const pendingForms=new Set(all(document,formSelector));\n const visible=form=>{let d=form.closest('details');while(d){if(!d.open)return false;d=d.parentElement?.closest('details')}return true;};\n function activate(form){if(pendingForms.delete(form))enhanceForm(form)}\n function activateVisible(){for(const form of pendingForms)if(visible(form))activate(form)}\n // Keep native controls usable without JS; enhance only when the containing panel is opened.\n activateVisible();\n document.addEventListener('toggle',e=>{if(e.target.tagName==='DETAILS'&&e.target.open)activateVisible()},true);\n document.addEventListener('focusin',e=>{const f=e.target.closest?.('form');if(f&&visible(f))activate(f)},true);\n window.addEventListener('beforeunload',e=>{if(dirtyForms.size){e.preventDefault();e.returnValue='';}});\n document.addEventListener('invalid',e=>{validationError(e.target)},true);\n // Long pages expose jump buttons without moving forms or changing submission data.\n const content=document.querySelector('main .esc-content');\n if(content){\n  const candidates=[...content.querySelectorAll('details.cm-card,details.auto-card,details.rq-card,details.setup-card,section.cm-card,section.setup-card')].filter(el=>!el.parentElement.closest('details,form')&&el.querySelector(':scope > summary,:scope > h2'));\n  if(candidates.length>=4){const bar=make('details','portal-section-index'),summary=make('summary'),links=make('div','portal-section-buttons');summary.textContent='Jump to a section';bar.append(summary,links);for(const el of candidates.slice(0,24)){const label=el.querySelector(':scope > summary,:scope > h2');const button=make('button');button.type='button';button.textContent=(label.firstElementChild?.textContent||label.textContent).trim().slice(0,85);button.addEventListener('click',()=>{if(el.tagName==='DETAILS')el.open=true;el.scrollIntoView?.({block:'start',behavior:'auto'});label.tabIndex=-1;label.focus({preventScroll:true});});links.append(button)}const title=content.querySelector('h1');if(title)title.after(bar);else content.prepend(bar);}\n }\n for(const [selector,rowSelector,statusKey] of [['[data-bingo-filter]','[data-bingo-event]','bingoStatus'],['[data-application-filter]','[data-application-card]','applicationStatus']]){\n  const toolbar=document.querySelector(selector);if(!toolbar)continue;\n  const rows=all(document,rowSelector),q=toolbar.querySelector('input'),filter=toolbar.querySelector('select'),count=toolbar.querySelector('[data-filter-count]');\n  const apply=()=>{const term=q.value.trim().toLowerCase();for(const row of rows)row.hidden=!(filter.value==='all'||row.dataset[statusKey]===filter.value)||!row.querySelector('summary,h2')?.textContent.toLowerCase().includes(term);count.textContent=rows.filter(row=>!row.hidden).length+' of '+rows.length+' shown in this saved list';if(selector==='[data-application-filter]'&&(term||filter.value!=='all'))for(const row of rows.filter(row=>!row.hidden)){const outer=row.parentElement.closest('details');if(outer)outer.open=true;}};\n  toolbar.hidden=false;q.addEventListener('input',apply);filter.addEventListener('change',apply);apply();\n }\n const rosterSearch=document.getElementById('oa-player-search'),rosterSelect=document.getElementById('oa-player-select'),rosterCount=document.getElementById('oa-picker-count');\n if(rosterSearch&&rosterSelect&&rosterCount){\n  const options=all(rosterSelect,'option').filter(o=>o.value).map(o=>({id:o.value,name:o.textContent}));\n  rosterSearch.hidden=false;const apply=()=>{const previous=rosterSelect.value,q=rosterSearch.value.trim().toLowerCase(),matches=options.filter(o=>o.name.toLowerCase().includes(q));const placeholder=make('option');placeholder.value='';placeholder.textContent=matches.length?'Select a player…':'No matches';rosterSelect.replaceChildren(placeholder);for(const o of matches){const el=make('option');el.value=o.id;el.textContent=o.name;rosterSelect.append(el)}if(matches.some(o=>o.id===previous))rosterSelect.value=previous;else if(matches.length===1)rosterSelect.value=matches[0].id;rosterCount.textContent=matches.length+' of '+options.length+' players available';};rosterSearch.addEventListener('input',apply);rosterSearch.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(rosterSelect.value)rosterSelect.form?.requestSubmit()}});\n }\n const live=document.getElementById('dashboard-live');\n if(live){\n  const card=live.querySelector('.dash-live'),label=document.getElementById('dashboard-bot-label'),note=document.getElementById('dashboard-bot-note'),countNote=document.getElementById('dashboard-count-note');\n  let busy=false;\n  function show(h){\n   const state=['live','down'].includes(h?.state)?h.state:'unknown';\n   card.dataset.state=state;\n   label.textContent=state==='live'?'Bot online':state==='down'?'Bot down':'Bot status unknown';\n   note.textContent=state==='live'?'Discord gateway connected':state==='down'?(h.reason==='Discord gateway disconnected'?'Discord gateway disconnected':'Bot service unavailable'):'Could not verify the bot connection';\n   for(const el of live.querySelectorAll('[data-count]')){const value=h?.[el.dataset.count];el.textContent=Number.isSafeInteger(value)&&value>=0?value.toLocaleString('en-GB'):'—'}\n   countNote.textContent=Number.isSafeInteger(h?.countsAt)?'Presence estimate updated '+new Date(h.countsAt).toLocaleTimeString('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',second:'2-digit'})+' UK · invisible members appear offline.':'Online/offline estimates unavailable until Discord returns presence counts. Updates automatically.';\n  }\n  async function refresh(){\n   if(busy||document.hidden)return;busy=true;\n   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);\n   try{const response=await fetch('/api/dashboard-status',{signal:controller.signal,cache:'no-store'});if(!response.ok)throw Error();show(await response.json())}catch{show({state:'unknown'})}finally{clearTimeout(timeout);busy=false}\n  }\n  setInterval(refresh,30000);document.addEventListener('visibilitychange',refresh);\n }\n\n\n for(const form of all(document,'main form[action=\"/manage\"]')){\n  const action=form.querySelector('[name=\"action\"]')?.value;\n  if(['community-embed','community-schedule'].includes(action)){\n   const title=form.querySelector('[name=\"title\"]'),body=form.querySelector('[name=\"body\"]'),color=form.querySelector('[name=\"color\"]'),channel=form.querySelector('[name=\"channel\"]');if(!title||!body||!color||!channel)continue;\n   const preview=make('div','builder-preview'),heading=make('strong'),message=make('p'),meta=make('small');\n   preview.setAttribute('aria-label','Discord message preview');preview.append(heading,message,meta);form.querySelector('button[type=\"submit\"]')?.before(preview);\n   const update=()=>{heading.textContent=title.value.trim()||'Announcement title';message.textContent=body.value||'Your message appears here';preview.style.borderLeftColor=/^#[0-9a-f]{6}$/i.test(color.value)?color.value:'#d5aa51';meta.textContent='Preview only · '+(channel.value?channel.selectedOptions[0]?.textContent:'No channel selected')+' · '+title.value.length+'/100 title · '+body.value.length+'/1800 message';};\n   form.addEventListener('input',update);form.addEventListener('change',update);update();\n  }\n  if(action==='rule-save'){\n   const trigger=form.querySelector('[name=\"trigger\"]'),source=form.querySelector('[name=\"source\"]'),keyword=form.querySelector('[name=\"keyword\"]'),channel=form.querySelector('[name=\"channel\"]'),body=form.querySelector('[name=\"body\"]');if(!trigger||!source||!keyword||!channel||!body)continue;\n   const preview=make('div','rule-preview');preview.setAttribute('aria-label','Automation rule preview');form.querySelector('button[type=\"submit\"]')?.before(preview);\n   const update=()=>{const phrase=trigger.value==='keyword';for(const el of [source,keyword]){const label=el.closest('label');if(label)label.hidden=!phrase;el.required=phrase}preview.textContent='WHEN: '+(trigger.selectedOptions[0]?.textContent||'Choose a trigger')+(phrase?' · '+(keyword.value||'Enter phrase'):'')+'\\nTHEN: Send to '+(channel.value?channel.selectedOptions[0]?.textContent:'choose a channel')+'\\n'+(body.value.replace(/\\{user\\}/g,'Example Member').replace(/\\{server\\}/g,'Example Server')||'Enter a message');};\n   form.addEventListener('input',update);form.addEventListener('change',update);update();\n  }\n }\n const pf=document.getElementById('profile-list-filter');\n if(pf){const rows=all(document,'[data-profile-row]'),toolbar=document.getElementById('profile-filter-toolbar'),empty=document.getElementById('profile-filter-empty');toolbar.hidden=false;const apply=()=>{for(const row of rows){const v=pf.value;row.hidden=!(v==='all'||v===row.dataset.profileState||v==='review'&&row.dataset.profileReview==='yes'||v==='ready'&&row.dataset.profileReady==='yes');}empty.hidden=!rows.length||rows.some(row=>!row.hidden);};pf.addEventListener('change',apply);apply();}\n const copy=document.getElementById('copy-production-diagnostics');if(copy){copy.addEventListener('click',async()=>{const field=document.getElementById('production-diagnostics'),result=document.getElementById('copy-production-result');try{await navigator.clipboard.writeText(field.value);result.textContent='Diagnostics copied.'}catch{field.focus();field.select();result.textContent='Select and copy the diagnostics manually.'}});}\n const filter=document.getElementById('feature-status-filter');\n if(filter){\n  let rows=all(document,'[data-feature-state]');const groups=all(document,'[data-feature-group]'),empty=document.getElementById('feature-status-empty');\n  const search=document.getElementById('feature-status-search'),count=document.getElementById('feature-status-count'),categories=all(document,'[data-feature-category-pick]');\n  let activeCategory='all';\n  for(const button of categories){button.hidden=false;button.addEventListener('click',()=>{activeCategory=button.dataset.featureCategoryPick;categories.forEach(item=>item.setAttribute('aria-pressed',String(item===button)));apply()})}\n  const pref='escapers.favourites.'+(document.documentElement.dataset.preference||'local');\n  let stars=new Set();\n  try{const ids=JSON.parse(localStorage.getItem(pref));if(Array.isArray(ids))stars=new Set(ids.filter(x=>typeof x==='string'))}catch{}\n  function apply(){\n   const v=filter.value,q=search?.value.trim().toLowerCase()||'';\n   for(const r of rows){\n    const selected=stars.has(r.dataset.featureKey),star=r.querySelector('[data-star]');\n    if(star){star.hidden=false;star.setAttribute('aria-pressed',String(selected));star.textContent=selected?'★':'☆'}\n    const matches=v==='all'||v===r.dataset.featureState||(v==='setup'&&r.hasAttribute('data-setup-required'))||(v==='favourites'&&selected);\n    r.hidden=(activeCategory!=='all'&&r.dataset.featureCategory!==activeCategory)||!matches||!!(q&&!r.textContent.toLowerCase().includes(q));\n   }\n   for(const g of groups)g.hidden=all(g,'[data-feature-state]').every(r=>r.hidden);\n   const visible=rows.filter(r=>!r.hidden).length;\n   if(empty)empty.hidden=visible>0;\n   if(count)count.textContent=visible+' of '+rows.length+' features';\n  }\n  document.addEventListener('click',e=>{\n   const star=e.target.closest('[data-star]');\n   if(star){\n    const key=star.closest('[data-feature-key]').dataset.featureKey;\n    if(stars.has(key))stars.delete(key);else stars.add(key);\n    try{localStorage.setItem(pref,JSON.stringify([...stars]))}catch{if(stars.has(key))stars.delete(key);else stars.add(key);if(count)count.textContent='Favourites unavailable in this browser.';return}\n    apply();if(star.closest('[hidden]'))filter.focus();\n   }\n  });\n  const clear=document.querySelector('[data-clear-features]');\n  if(clear){clear.hidden=false;clear.onclick=()=>{\n   filter.value='all';if(search)search.value='';activeCategory='all';\n   categories.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.featureCategoryPick==='all')));\n   apply();search?.focus();\n  }}\n  filter.hidden=false;filter.addEventListener('change',apply);if(search){search.hidden=false;search.addEventListener('input',apply)}apply();\n\n  const saveStatus=document.getElementById('feature-save-status');\n  if(saveStatus&&typeof window.fetch==='function'&&typeof window.DOMParser==='function'){\n   let saving=false,needsRefresh=false;\n   const announce=(message,tone='')=>{saveStatus.hidden=false;saveStatus.dataset.tone=tone;saveStatus.textContent=message};\n   const lock=on=>{for(const b of all(document,'.feature-switch-form button[role=\"switch\"]')){if(on)b.setAttribute('aria-disabled','true');else b.removeAttribute('aria-disabled')}};\n   const feedback=(key,message)=>{const card=rows.find(r=>r.dataset.featureKey===key);if(!card)return;card.querySelector('.feature-switch-feedback')?.remove();const p=make('p','feature-switch-feedback');p.textContent=message;card.append(p)};\n   function reconcile(cards,key){\n    if(!cards||typeof cards.html!=='string'||cards.html.length>750000||!Number.isFinite(cards.generated))return null;\n    const parsed=new DOMParser().parseFromString(cards.html,'text/html'),incoming=all(parsed,'[data-feature-key]'),nextByKey=new Map(incoming.map(r=>[r.dataset.featureKey,r]));\n    const keys=new Set(rows.map(r=>r.dataset.featureKey));\n    if(keys.has(undefined)||keys.size!==rows.length||nextByKey.size!==incoming.length||keys.size!==nextByKey.size||[...keys].some(k=>!nextByKey.has(k)))return null;\n    const focused=document.activeElement?.closest?.('[data-feature-key]')?.dataset.featureKey;\n    let focusTarget=null;\n    for(const old of rows){\n     const next=nextByKey.get(old.dataset.featureKey),oldCopy=old.cloneNode(true),newCopy=next.cloneNode(true);\n     for(const node of [oldCopy,newCopy]){\n      node.removeAttribute('hidden');node.removeAttribute('data-feature-saving');node.removeAttribute('aria-busy');\n      node.querySelector('.feature-switch-feedback')?.remove();\n      for(const d of all(node,'details'))d.removeAttribute('open');\n      for(const b of all(node,'[aria-disabled]'))b.removeAttribute('aria-disabled');\n     }\n     if(oldCopy.outerHTML===newCopy.outerHTML)continue;\n     const opens=all(old,'details').map(d=>d.open);\n     all(next,'details').forEach((d,i)=>{d.open=opens[i]===true});next.hidden=old.hidden;\n     const oldButton=old.querySelector('.feature-switch-form button'),newButton=next.querySelector('.feature-switch-form button');\n     oldCopy.removeAttribute('data-feature-state');newCopy.removeAttribute('data-feature-state');\n     oldCopy.querySelector('.fs-actions')?.remove();newCopy.querySelector('.fs-actions')?.remove();\n     if(oldButton&&newButton&&oldCopy.outerHTML===newCopy.outerHTML&&old.querySelector('.fs-actions>a')?.outerHTML===next.querySelector('.fs-actions>a')?.outerHTML){\n      oldButton.setAttribute('aria-checked',newButton.getAttribute('aria-checked'));oldButton.title=newButton.title;\n      oldButton.form.querySelector('[name=enabled]').value=newButton.form.querySelector('[name=enabled]').value;\n      old.querySelector('.fs-state').replaceWith(next.querySelector('.fs-state'));old.dataset.featureState=next.dataset.featureState;\n     }else{\n      old.replaceWith(next);\n      if(focused===next.dataset.featureKey)focusTarget=next.querySelector('.feature-switch-form button')||next.querySelector('.fs-actions>a');\n     }\n    }\n    rows=all(document,'[data-feature-state]');apply();\n    if(focusTarget&&!focusTarget.closest('[hidden]'))focusTarget.focus({preventScroll:true});\n    return rows.find(r=>r.dataset.featureKey===key)||null;\n   }\n   document.addEventListener('submit',async e=>{\n    const form=e.target;if(!form.matches?.('form.feature-switch-form[action=\"/manage\"]'))return;\n    e.preventDefault();if(saving||needsRefresh)return;\n    const card=form.closest('[data-feature-key]'),button=form.querySelector('button[role=\"switch\"]'),state=card?.querySelector('.fs-state');\n    if(!card||!button||!state)return;\n    const body=new URLSearchParams(new FormData(form)),desired=body.get('enabled'),key=card.dataset.featureKey;\n    if(desired!=='0'&&desired!=='1')return;\n    const label=button.getAttribute('aria-label')||'Feature',oldLabel=state.textContent;\n    saving=true;lock(true);card.setAttribute('data-feature-saving','');card.setAttribute('aria-busy','true');card.querySelector('.feature-switch-feedback')?.remove();\n    state.textContent='Saving…';announce(label+' · Saving…');\n    let reply=null,problem='';\n    try{\n     const response=await fetch('/manage',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body,credentials:'same-origin',redirect:'error',cache:'no-store'});\n     if(!response.headers?.get('content-type')?.includes('application/json'))throw Error('Unexpected response');\n     const data=await response.json();\n     if(typeof data.message!=='string'||(!response.ok&&data.ok===true))throw Error('Invalid response');\n     reply=data;\n    }catch{problem='Could not confirm the change. Refresh to check the saved state before retrying.';needsRefresh=true}\n    finally{\n     state.textContent=oldLabel;card.removeAttribute('data-feature-saving');card.removeAttribute('aria-busy');lock(false);\n     if(reply){\n      let current=null;try{current=reconcile(reply.cards,key)}catch{}\n      const fresh=current&&Number.isFinite(reply.started)&&reply.cards.generated>=reply.started;\n      const actual=current?.dataset.featureState,matches=desired==='1'?actual==='on':actual==='off'||actual==='setup';\n      if(reply.ok&&fresh&&matches){announce(label+' · '+(desired==='1'?'Enabled':'Disabled')+' · Saved','success')}\n      else{\n       problem=reply.message;\n       if(reply.uncertain||reply.ok&&(!current||!fresh)||reply.cards&&!current){needsRefresh=true;problem+=' Refresh to verify the saved state before retrying.'}\n       else if(reply.ok&&!matches)problem+=' Requested state not confirmed.';\n      }\n     }\n     if(problem){announce(label+' · '+problem,'error');feedback(key,problem)}\n     saving=false;lock(needsRefresh);\n    }\n   });\n  }\n\n }\n for(const panel of all(document,'[data-portal-template]')){\n  const input=panel.querySelector('textarea[name=message]'),output=panel.querySelector('[data-portal-template-preview]');\n  if(!input||!output)continue;\n  const render=()=>{output.textContent=input.value.replace(/\\{user\\}|\\{server\\}/g,key=>key==='{user}'?'Example Member':'Escapers')};\n  input.addEventListener('input',render);input.form?.addEventListener('reset',()=>setTimeout(render,0));\n }\n\n // Editor enhancements are progressive: forms work normally without JavaScript.\n const deToolbar=document.querySelector('[data-de-toolbar]');\n if(deToolbar){\n  deToolbar.hidden=false;\n  const input=deToolbar.querySelector('input'),items=all(document,'[data-de-item]'),cats=all(document,'.de-category'),count=deToolbar.querySelector('[data-de-count]');\n  let tag='All';const tags=document.querySelector('[data-de-template-filter]');\n  if(tags){tags.hidden=false;for(const btn of all(tags,'[data-de-tag-pick]'))btn.addEventListener('click',()=>{tag=btn.dataset.deTagPick;for(const other of all(tags,'[data-de-tag-pick]'))other.setAttribute('aria-pressed',String(other===btn));apply()})}\n  const apply=()=>{\n   const q=input.value.trim().toLowerCase();\n   for(const row of items){const group=row.closest('.de-category'),name=group?.querySelector(':scope > summary')?.textContent.toLowerCase()||'';row.hidden=(tag!=='All'&&row.dataset.deTag!==tag)||!!q&&!row.dataset.deSearch.toLowerCase().includes(q)&&!name.includes(q)}\n   for(const cat of cats){cat.hidden=!!q&&all(cat,'[data-de-item]').every(r=>r.hidden);if(q&&!cat.hidden)cat.open=true}\n   count.textContent=items.filter(r=>!r.hidden).length+' of '+items.length+' items shown';\n  };\n  input.addEventListener('input',apply);apply();\n  for(const button of all(deToolbar,'[data-de-expand]'))button.addEventListener('click',()=>{for(const cat of cats)if(!cat.hidden)cat.open=button.dataset.deExpand==='1'});\n }\n\n function initTemplateSelection(root=document){\n  for(const panel of all(root,'[data-de-selection]')){\n   if(panel.dataset.deInitialised)continue;panel.dataset.deInitialised='1';\n   const form=panel.closest('form'),choices=all(panel,'[data-de-choice]'),count=panel.querySelector('[data-de-plan-count]'),action=form.querySelector('[name=action]'),submit=form.querySelector('button[type=submit]');\n   if(!action||!submit||!choices.length)continue;\n   const field=make('input');field.type='hidden';field.name='selection';form.append(field);\n   action.value='editor-apply-selection';panel.hidden=false;\n   const normalise=()=>{for(const c of choices)if(c.disabled)c.checked=false;for(const c of choices)if(c.checked&&c.dataset.kind==='channel'){const parent=choices.find(p=>p.dataset.kind==='category'&&p.dataset.category===c.dataset.category);if(parent){if(parent.disabled)c.checked=false;else parent.checked=true}}};\n   const update=()=>{\n    normalise();const picked=choices.filter(c=>c.checked&&!c.disabled);\n    field.value=picked.map(c=>c.dataset.deChoice).join(',');\n    count.textContent=picked.length+' of '+choices.length+' additions selected';\n    submit.disabled=!picked.length;submit.textContent=picked.length?'Apply '+picked.length+' additions':'Select items to apply';\n   };\n   for(const box of choices)box.addEventListener('change',()=>{\n    if(box.dataset.kind==='category'&&!box.checked)for(const child of choices)if(child.dataset.kind==='channel'&&child.dataset.category===box.dataset.category)child.checked=false;\n    update();\n   });\n   for(const button of all(panel,'[data-de-pick]'))button.addEventListener('click',()=>{const mode=button.dataset.dePick;for(const box of choices)box.checked=!box.disabled&&(mode==='all'||mode==='roles'&&box.dataset.kind==='role'||mode==='channels'&&box.dataset.kind!=='role');update()});\n   for(const button of all(panel,'[data-de-group-pick]'))button.addEventListener('click',()=>{for(const box of all(button.closest('[data-de-group]'),'[data-de-choice]'))box.checked=!box.disabled&&button.dataset.deGroupPick==='1';update()});\n   update();\n  }\n }\n initTemplateSelection();\n const lastOrder=document.querySelector('[data-last-order]');\n if(lastOrder)try{\n  const saved=sessionStorage.getItem('escapers-builder-backup:'+lastOrder.dataset.lastOrder);\n  if(saved&&new Blob([saved]).size<=3500){\n   lastOrder.hidden=false;lastOrder.onclick=()=>{const field=document.querySelector('textarea[name=backup]');field.value=saved;field.focus();lastOrder.textContent='Loaded · choose Preview restore to check the order'};\n  }\n }catch{}\n const wizard=document.querySelector('[data-mix]');\n if(wizard){\n  const boxes=all(wizard,'input'),go=wizard.querySelector('button'),mix=()=>boxes.filter(x=>x.checked).map(x=>x.value).join('');\n  go.disabled=!mix();\n  wizard.onchange=()=>{\n   go.disabled=!mix();\n   const review=document.getElementById('template-review');\n   if(review?.querySelector('form')){\n    review.replaceChildren();const msg=make('p');msg.textContent='Your choices changed. Preview your server again before applying.';review.append(msg);\n   }\n  };\n  go.onclick=()=>{if(mix())location.assign('/discord-editor?tab=templates&template=mix'+mix()+'~'+all(document,'[data-de-variants] select').map(x=>x.value).join('~')+'#template-review')};\n }\n const accessForm=document.querySelector('.st-access');\n if(accessForm){\n  const mode=accessForm.elements.mode,role=accessForm.elements.role,confirm=accessForm.elements.confirm;\n  if(location.hash==='#new-access'&&Array.from(mode.options).some(o=>o.value==='custom')){\n   mode.value='custom';role.value='';\n  }\n  function explain(){\n   const publicOnly=mode.value==='public';\n   if(role.closest('label'))role.closest('label').hidden=publicOnly;\n   role.required=!publicOnly;confirm.checked=false;\n   const who=role.selectedOptions?.[0]?.textContent||'Selected role';\n   accessForm.querySelector('[data-access-note]').textContent=publicOnly?'Uses normal server permissions. No extra access granted.':!role.value?'Choose the exact role. Presets never assign a role to members.':mode.value==='announce'?'Everyone can read. '+who+' can post. Other members cannot send messages or create threads.':who+(mode.value==='voice'?' can view, join and speak.':' can see the channel. Posting follows server permissions.')+' Hidden from other non-admin members.';\n  }\n  mode.onchange=()=>{role.value='';explain()};role.onchange=explain;accessForm.elements.namedItem('name').oninput=()=>{confirm.checked=false};explain();\n }\n\n // Server-rendered previews stay authoritative. No client-side guesses about\n // existing channels, permissions or successful mutations.\n const reviewMessage=document.getElementById('de-review-message');\n if(reviewMessage&&typeof window.fetch==='function'&&typeof window.DOMParser==='function'){\n  let busy=false,uncertain=false;\n  const variantPanel=document.querySelector('[data-de-variants]');\n  const variants=variantPanel?all(variantPanel,'select'):[];\n  const updateVariantLinks=()=>{if(!variants.length)return;for(const a of all(document,'[data-de-preview-template]')){const base=a.dataset.dePreviewTemplate.split('~')[0],id=base+'~'+variants.map(s=>s.value).join('~');a.dataset.dePreviewTemplate=id;a.href='/discord-editor?tab=templates&template='+encodeURIComponent(id)+'#template-review'}};\n  if(variantPanel){variantPanel.hidden=false;updateVariantLinks();for(const s of variants)s.addEventListener('change',()=>{updateVariantLinks();uncertain=true;const review=document.getElementById('template-review');if(review){for(const f of all(review,'form'))f.remove();const p=make('p');p.textContent='Template options changed. Preview again to review the exact additions.';review.append(p)}announce('Choose a template to preview your new options.')})}\n  const announce=(message,tone='')=>{reviewMessage.hidden=false;reviewMessage.dataset.tone=tone;reviewMessage.textContent=message};\n  const setBusy=on=>{busy=on;const progress=document.querySelector('[data-adding]');if(progress)progress.hidden=!on;for(const s of variants)s.disabled=on;const review=document.getElementById('template-review');if(review){review.toggleAttribute('data-busy',on);review.setAttribute('aria-busy',String(on))}for(const a of all(document,'[data-de-preview-template]')){if(on)a.setAttribute('aria-disabled','true');else a.removeAttribute('aria-disabled')}};\n  async function refreshPreview(id){\n   const url='/discord-editor?tab=templates&template='+encodeURIComponent(id);\n   const response=await fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'error'});\n   if(!response.ok)throw Error('Preview unavailable');\n   const html=await response.text(),doc=new DOMParser().parseFromString(html,'text/html'),next=doc.getElementById('template-review');\n   if(!next||next.dataset.deReviewTemplate!==id)throw Error('Preview unavailable');\n   document.getElementById('template-review').replaceWith(next);\n   initTemplateSelection(next);\n   for(const card of all(document,'[data-de-template]'))card.toggleAttribute('data-selected',card.dataset.deTemplate===id.split('~')[0]);\n   history.replaceState(null,'',url);\n   uncertain=false;\n   return next;\n  }\n  document.addEventListener('click',async e=>{\n   const a=e.target.closest?.('[data-de-preview-template]');\n   if(!a||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;\n   e.preventDefault();if(busy)return;setBusy(true);announce('Checking your current Discord layout…');\n   try{const next=await refreshPreview(a.dataset.dePreviewTemplate);announce('Preview ready. Choose what you want to add.','success');next.scrollIntoView?.({block:'start',behavior:'auto'})}\n   catch{announce('Could not load the live preview. Click the template again or refresh this page.','error')}\n   finally{setBusy(false)}\n  });\n  document.addEventListener('submit',async e=>{\n   const form=e.target;if(!form.closest?.('#template-review')||!['editor-apply','editor-apply-selection'].includes(form.querySelector('[name=action]')?.value))return;\n   e.preventDefault();if(busy)return;if(uncertain){announce('Refresh the template preview before applying again.','error');return}\n   const data=new URLSearchParams(new FormData(form)),id=data.get('template');\n   if(!id)return;setBusy(true);announce('Applying selected items to Discord… Keep this page open. Existing channels are not being deleted.');\n   try{\n    const r=await fetch('/discord-editor',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body:data,credentials:'same-origin',redirect:'error',cache:'no-store'});\n    if(!r.headers?.get('content-type')?.includes('application/json'))throw Error('Unconfirmed response');\n    const result=await r.json();if(typeof result.message!=='string'||!r.ok&&result.ok)throw Error('Unconfirmed response');\n    uncertain=true;\n    try{await refreshPreview(id);announce(result.message,result.ok?'success':'error')}\n    catch{announce(result.message+' Refresh the template preview to check the remaining items before retrying.',result.ok?'':'error')}\n   }catch{uncertain=true;announce('Could not confirm the Discord changes. Preview the live layout before retrying.','error')}\n   finally{setBusy(false)}\n  });\n }\n function initArrange(root=document){\n const arBoard=root.querySelector('[data-ar-board]'),arControls=root.querySelector('[data-ar-controls]');\n if(arBoard&&arControls){\n  const items=all(arBoard,'[data-ar-item]'),targets=all(arBoard,'[data-ar-target]'),src=root.querySelector('[data-ar-source-select]'),dest=root.querySelector('[data-ar-target-select]'),preview=root.querySelector('[data-ar-preview]'),undo=arControls.querySelector('[data-ar-undo]'),redo=arControls.querySelector('[data-ar-redo]'),reset=arControls.querySelector('[data-ar-reset]'),status=arControls.querySelector('[data-ar-status]'),form=arControls.querySelector('form'),save=form.querySelector('button[type=submit]');\n  let drag=null,history=[],future=[],submitting=false,locked=false;\n  const workspace=arBoard.closest('.ar-workspace'),builder=!!workspace.querySelector('[data-ar-model]');\n  let model=null;try{if(builder)model=JSON.parse(workspace.querySelector('[data-ar-model]').value)}catch{}\n  const currentEdits=()=>[...new Map(history.filter(h=>h.edit).map(h=>[h.edit[1],h.edit])).values()];\n  const currentMoves=()=>history.filter(h=>h.move).map(h=>h.move);\n  const draftKey=model?'escapers-builder-draft:'+model.guild:null;\n  let hasInput=()=>false,restoring=false,onUpdate=()=>{},onSelection=()=>{};\n  const itemIndex=new Map(items.map(x=>[x.dataset.arItem,x]));const item=id=>itemIndex.get(id);\n  const groupIndex=new Map(all(arBoard,'[data-ar-category]').map(x=>[x.dataset.arCategory,x]));const group=id=>groupIndex.get(id);\n  const parentOf=s=>s.dataset.arKind==='category'?'':s.closest('[data-ar-category]').dataset.arCategory;\n  const option=(value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;return o};\n  const valid=(s,t)=>{\n   if(!s||!t||s.dataset.arMovable!=='1'||s.dataset.arKind!==t.dataset.arLane||s.dataset.arItem===t.dataset.arBefore)return false;\n   const p=t.dataset.arParent,old=parentOf(s);\n   if(old!==p&&(s.dataset.arAccess==='1'||group(old)?.dataset.arAccess==='1'||group(p)?.dataset.arAccess==='1'))return false;\n   return !(old!==p&&p&&group(p)?.querySelectorAll('.ar-row').length>=50);\n  };\n  function refreshTargets(){\n   for(const t of targets)if(t.dataset.arBefore&&t.dataset.arLane!=='category'){\n    const s=item(t.dataset.arBefore),p=parentOf(s);\n    t.dataset.arParent=p;t.dataset.arLabel='Before '+s.dataset.arName+' · '+(item(p)?.dataset.arName||'Uncategorised');\n   }\n  }\n  function choose(){\n   refreshTargets();dest.replaceChildren(option('','Choose a destination'));const s=item(src.value);\n   targets.forEach((t,i)=>{if(valid(s,t))dest.append(option(String(i),t.dataset.arLabel))});\n   dest.disabled=!s||submitting;preview.disabled=true;\n   for(const x of items)x.classList.toggle('ar-selected',x===s);\n  }\n  function update(){\n   const moves=currentMoves(),edits=currentEdits();\n   form.elements.moves.value=JSON.stringify(moves);if(builder)form.elements.edits.value=JSON.stringify(edits);\n   save.disabled=!history.length||submitting||locked;undo.disabled=!history.length||submitting||locked;redo.disabled=!future.length||submitting||locked;reset.disabled=(!history.length&&!future.length)||submitting||locked;\n   save.textContent=history.length?'Publish '+(builder?moves.length+edits.length:history.length)+' change'+(moves.length+edits.length===1?'':'s'):'Publish changes';\n   status.textContent=history.length?builder?'Draft saved in this tab · Discord is unchanged':moves.length+' moves · Review before publishing.':builder?'':'No unsaved changes.';\n   if(builder&&model){\n    const review=workspace.querySelector('[data-ar-review]');review.replaceChildren();\n    const title=make('strong');title.textContent=(moves.length+edits.length)+' change'+(moves.length+edits.length===1?'':'s')+' to review';review.append(title);\n    for(const ch of model.channels){const row=item(ch.id),edit=edits.find(e=>e[1]===ch.id);if(!row)continue;row.dataset.arName=edit?.[2]||ch.name;row.toggleAttribute('data-ar-edited',!!edit);const label=ch.type===4?row.querySelector('h3 [data-ar-display]'):row.querySelector('[data-ar-display]');if(label)label.textContent=(ch.type===4?'':ch.type===2?'◉ ':'# ')+row.dataset.arName+(ch.overwrites&&ch.type!==4?' · Custom access':'')}\n    if(!restoring&&!locked)try{if(history.length)sessionStorage.setItem(draftKey,JSON.stringify({fingerprint:model.fingerprint,operations:history.map(h=>h.move?{move:h.move}:{edit:h.edit})}));else sessionStorage.removeItem(draftKey)}catch{}\n   }\n   onUpdate();choose();\n  }\n  function clearHighlight(){for(const t of targets)t.classList.remove('ar-over','ar-valid');arBoard.removeAttribute('data-dragging');onUpdate()}\n  function highlight(s){for(const g of all(arBoard,'[data-ar-category]'))g.hidden=false;arBoard.setAttribute('data-dragging','');for(const t of targets)t.classList.toggle('ar-valid',valid(s,t))}\n  function stage(s,t,fromRedo=false){\n   if(submitting||locked||currentMoves().length>=30||!valid(s,t)){status.textContent='Choose a compatible destination, or publish the current draft (30 move limit).';return false}\n   const originalParent=s.parentNode,originalNext=s.nextSibling,anchor=t.dataset.arBefore?item(t.dataset.arBefore):t;\n   if(!anchor||anchor===s||s.contains(anchor))return false;\n   const move=[s.dataset.arItem,t.dataset.arParent,t.dataset.arBefore];\n   if(s.parentNode===anchor.parentNode&&s.nextSibling===anchor)return false;\n   anchor.parentNode.insertBefore(s,anchor);\n   if(!restoring&&s.animate&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)s.animate([{opacity:.55,transform:'translateY(-4px)'},{opacity:1,transform:'translateY(0)'}],{duration:150,easing:'ease-out'});\n   history.push({s,t,originalParent,originalNext,move});if(!fromRedo)future=[];\n   clearHighlight();update();return true;\n  }\n  function unstage(batch=false){const h=history.pop();if(!h)return;if(h.move)h.originalParent.insertBefore(h.s,h.originalNext);future.push(h);if(!batch)update()}\n  for(const x of items)if(x.dataset.arMovable==='1')src.append(option(x.dataset.arItem,x.dataset.arName+' · '+x.dataset.arKind));\n  src.addEventListener('change',choose);\n  dest.addEventListener('change',()=>{preview.disabled=dest.value===''||!valid(item(src.value),targets[Number(dest.value)])});\n  preview.addEventListener('click',()=>{if(dest.value!=='')stage(item(src.value),targets[Number(dest.value)])});\n  undo.addEventListener('click',()=>{if(!submitting)unstage()});\n  redo.addEventListener('click',()=>{if(submitting||locked||!future.length)return;const h=future.pop();if(h.edit)history.push(h);else if(!stage(h.s,h.t,true))future.push(h);update()});\n  reset.addEventListener('click',()=>{if(submitting)return;if(builder&&history.length){future=[];while(history.length)unstage(true);update();status.textContent='Draft cleared. Redo restores each change.';return}while(history.length)unstage(true);future=[];update()});\n  arBoard.addEventListener('dragstart',e=>{\n   tapSource=null;const h=e.target.closest?.('[data-ar-source]');if(!h||submitting||locked||currentMoves().length>=30){e.preventDefault();return}\n   drag=item(h.dataset.arSource);if(!drag){e.preventDefault();return}\n   e.dataTransfer?.setData('text/plain',h.dataset.arSource);if(e.dataTransfer)e.dataTransfer.effectAllowed='move';\n   highlight(drag);src.value=drag.dataset.arItem;choose();\n  });\n  arBoard.addEventListener('dragover',e=>{\n   if(drag&&Number.isFinite(e.clientY)){if(e.clientY<90)window.scrollBy?.(0,-15);else if(e.clientY>window.innerHeight-90)window.scrollBy?.(0,15)}\n   const t=e.target.closest?.('[data-ar-target]');if(!drag||!valid(drag,t))return;\n   e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move';\n   for(const x of targets)x.classList.toggle('ar-over',x===t);\n  });\n  arBoard.addEventListener('drop',e=>{\n   if(!drag)return;e.preventDefault();const t=e.target.closest?.('[data-ar-target]');if(valid(drag,t))stage(drag,t);drag=null;clearHighlight();\n  });\n  arBoard.addEventListener('dragend',()=>{drag=null;clearHighlight()});\n  let tapSource=null;\n  arBoard.addEventListener('click',e=>{\n   const h=e.target.closest?.('[data-ar-source]');\n   if(h){e.preventDefault();if(submitting)return;const s=item(h.dataset.arSource);tapSource=tapSource===s?null:s;clearHighlight();if(tapSource){src.value=s.dataset.arItem;choose();highlight(s);status.textContent='Choose a highlighted destination for '+s.dataset.arName+'.'}else{src.value='';choose();update()}return}\n   const target=e.target.closest?.('[data-ar-target]');\n   if(tapSource&&target&&valid(tapSource,target)){e.preventDefault();stage(tapSource,target);tapSource=null;clearHighlight()}\n  });\n  if(builder&&model){\n   const inspector=workspace.querySelector('[data-ar-inspector]'),pick=inspector.querySelector('[data-ar-inspect]'),fields=inspector.querySelector('[data-ar-fields]'),name=inspector.querySelector('[data-ar-name-input]'),topic=inspector.querySelector('[data-ar-topic]'),color=inspector.querySelector('[data-ar-color]'),note=inspector.querySelector('[data-ar-inspector-note]'),feedback=inspector.querySelector('[data-ar-inspector-status]'),stageButton=inspector.querySelector('[data-ar-stage-edit]');\n   const allItems=[...model.channels.filter(c=>model.canChannels&&[0,2,4].includes(c.type)).map(c=>({...c,kind:'channel'})),...model.roles.filter(r=>r.editable&&model.canRoles).map(r=>({...r,kind:'role'}))];\n   for(const c of allItems)pick.append(option(c.id,(c.kind==='role'?'Role · ':c.type===4?'Category · ':'Channel · ')+c.name));\n   const show=()=>{const c=allItems.find(x=>x.id===pick.value);fields.hidden=!c;if(!c){onSelection();return}const e=currentEdits().find(x=>x[1]===c.id);name.value=e?.[2]||c.name;topic.value=c.kind==='channel'&&c.type===0?(e?.[3]??c.topic??''):'';color.value=c.kind==='role'?(e?.[3]||c.color):'#d6ac65';inspector.querySelector('[data-ar-topic-label]').hidden=c.kind!=='channel'||c.type!==0;inspector.querySelector('[data-ar-color-label]').hidden=c.kind!=='role';inspector.querySelector('[data-ar-colors]').hidden=c.kind!=='role';note.textContent='Only you can see this draft until you publish.';feedback.textContent='';onSelection()};\n   pick.addEventListener('change',show);\n   for(const [label,val] of [['Gold','#d6ae64'],['Green','#7ea889'],['Blue','#79aee4'],['Purple','#b18ae0'],['Pink','#e0a5b8']]){const btn=make('button');btn.type='button';btn.textContent=label;btn.addEventListener('click',()=>{color.value=val});inspector.querySelector('[data-ar-colors]').append(btn)}\n   stageButton.addEventListener('click',()=>{if(submitting||locked)return;const c=allItems.find(x=>x.id===pick.value),n=name.value.trim();if(!c||!n||n.length>100||/[\\x00-\\x1f\\x7f]/.test(n)||topic.value.length>1024){feedback.textContent='Enter a valid name and topic.';return}const e=[c.kind,c.id,n,c.kind==='role'?color.value:c.type===0?topic.value:''];const old=currentEdits().find(x=>x[1]===c.id);if(n===(old?.[2]||c.name)&&e[3]===(old?.[3]??(c.kind==='role'?c.color:c.type===0?c.topic||'':''))){feedback.textContent='No changes to save.';return}if(history.length>=60||(!currentEdits().some(x=>x[1]===c.id)&&currentEdits().length>=12)){feedback.textContent='Publish or undo the current draft first (12 appearance items).';return}history.push({edit:e});future=[];update();feedback.textContent='Saved to draft. Choose Review changes to publish.'});\n   const inspect=e=>{const label=e.target.closest?.('[data-ar-display]');if(!label||e.defaultPrevented&&e.type==='click'||tapSource||drag||submitting||locked)return;const row=label.closest('[data-ar-item]');if(!allItems.some(c=>c.id===row?.dataset.arItem))return;pick.value=row.dataset.arItem;show();if(window.innerWidth<=1050)sideScroll()};\n   arBoard.addEventListener('click',inspect);arBoard.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('[data-ar-display]'))inspect(e)});\n   function sideScroll(){workspace.querySelector('.st-side')?.scrollIntoView?.({block:'start'})}\n   if(workspace.classList.contains('studio')){\n    const one=s=>workspace.querySelector(s),search=one('[data-st-search]'),filter=one('[data-st-type]'),fold=one('[data-st-fold]'),roles=one('[data-st-roles]'),list=one('[data-role-list]');\n    const mobileReview=one('[data-mobile-review]'),reviewButton=one('[data-st-review]'),dialog=one('[data-review-dialog]'),create=one('[data-st-create]'),add=one('[data-st-add]'),type=one('[data-create-kind]');\n    const motion=one('.st-motion'),up=one('[data-up]'),down=one('[data-down]'),category=one('[data-category]'),relocate=one('[data-move]'),side=one('.st-side');\n    const groups=all(arBoard,'[data-ar-category]'),isSmall=()=>window.innerWidth<=1050;\n    const close=d=>d.close?d.close():d.removeAttribute('open'),open=d=>d.showModal?d.showModal():d.setAttribute('open','');\n    for(const b of all(workspace,'[data-st-close]'))b.onclick=()=>close(b.closest('dialog'));\n    function button(label){const b=make('button');b.type='button';b.textContent=label;return b}\n    function collapse(g,state){\n     g.toggleAttribute('data-folded',state);const b=g.querySelector('[data-fold]');b.textContent=state?'›':'⌄';b.setAttribute('aria-expanded',String(!state));\n    }\n    for(const g of groups){\n     const head=g.querySelector('h3'),b=button('⌄');b.dataset.fold='';b.setAttribute('aria-label','Toggle '+(g.dataset.arName||'Uncategorised'));head.prepend(b);\n     b.onclick=e=>{e.stopPropagation();collapse(g,!g.hasAttribute('data-folded'));syncFold()};\n     collapse(g,false);\n    }\n    function syncFold(){fold.textContent=groups.every(g=>g.hasAttribute('data-folded'))?'Expand all':'Collapse all'}\n    fold.onclick=()=>{const state=groups.some(g=>!g.hasAttribute('data-folded'));groups.forEach(g=>collapse(g,state));syncFold()};\n    for(const r of model.roles){\n     const b=button(r.name);b.dataset.roleId=r.id;b.disabled=!r.editable||!model.canRoles;\n     b.onclick=()=>{pick.value=r.id;show();if(isSmall())side.scrollIntoView?.({block:'start'})};list.append(b);\n    }\n    const labelFor=id=>item(id)?.dataset.arName||'Uncategorised';\n    const menu=one('[data-menu]'),copy=one('[data-st-copy]'),panel=one('[data-connect-panel]'),connect=one('.st-connect');\n    function canSwitch(){\n     if(hasInput()){feedback.textContent='Save or cancel your edits first.';name.focus();return false}\n     return !locked&&!submitting&&!tapSource&&!drag;\n    }\n    function direct(){\n     if(!canSwitch())return false;\n     if(history.length){status.textContent='Review or discard your draft first.';status.scrollIntoView?.({block:'center'});return false}\n     return true;\n    }\n    function linkPreview(){\n     const feature=connect.elements.feature.value,old=model.links?.[feature];\n     one('[data-link-preview]').textContent=(old?(old.enabled?'On':'Off')+' · '+(item(old.channel)?'#'+labelFor(old.channel):old.channel?'Missing channel':'No channel'):'Check current settings in Automation')+' → #'+labelFor(pick.value);\n     connect.elements.confirm.checked=false;\n    }\n    connect.elements.feature.onchange=linkPreview;\n    connect.addEventListener('submit',e=>{if(!direct()||connect.elements.channel.value!==pick.value)e.preventDefault()});\n    copy.querySelector('form').addEventListener('submit',e=>{if(!direct())e.preventDefault()});\n    function selectRow(id){if(!canSwitch()||!allItems.some(x=>x.id===id))return false;pick.value=id;show();return true}\n    function inlineRename(row){\n     if(!row||!selectRow(row.dataset.arItem))return;\n     if(window.matchMedia?.(\"(max-width:1050px)\").matches){sideScroll();name.focus();name.select();return}\n     const label=row.querySelector('[data-ar-display]'),input=make('input');\n     if(!label||label.hidden)return;\n     input.value=name.value;input.maxLength=100;input.setAttribute('aria-label','Rename in draft');\n     label.hidden=true;label.after(input);input.focus();input.select();\n     const finish=()=>{input.onblur=null;label.hidden=false;input.remove()};\n     input.onblur=finish;\n     input.onkeydown=e=>{\n      if(e.isComposing||!['Enter','Escape'].includes(e.key))return;\n      e.preventDefault();e.stopPropagation();\n      if(e.key==='Enter'){name.value=input.value;stageButton.click()}\n      finish();label.focus();\n     };\n    }\n    function actionsFor(id){\n     if(!selectRow(id))return;\n     const row=item(id),c=allItems.find(v=>v.id===id),box=menu.querySelector('div');\n     menu.querySelector('h2').textContent=c.name;box.replaceChildren();\n     function action(text,fn){const b=button(text);b.onclick=()=>{close(menu);fn()};box.append(b)}\n     action('Edit settings',()=>{sideScroll();name.focus()});\n     if(row){\n      action('Rename in draft',()=>inlineRename(row));\n      if(c.type===4)action('Add channel here',()=>add.click());\n      if(!c.overwrites&&!c.nsfw)action('Duplicate…',()=>{\n       if(!direct())return;\n       const f=copy.querySelector('form');f.reset();f.elements.channel.value=id;f.elements.namedItem('name').value=(c.name.slice(0,95)+'-copy');open(copy);\n      });\n      if(c.type!==4){\n       action('Move to category…',()=>{motion.closest('details').open=true;sideScroll();category.focus()});\n       const archive=groups.filter(g=>/^archives?$/i.test(g.dataset.arName||''));\n       if(!archive.length&&!c.overwrites)action('Set up Archive category…',()=>{\n         if(!direct())return;\n         add.click();type.value='4';createType();cf.elements.namedItem('name').value='Archive';\n         one('[data-create-note]').textContent='Create this category first. Then choose Move to Archive on the channel. This groups channels without hiding or locking them.';\n        });\n        if(archive.length===1&&parentOf(row)!==archive[0].dataset.arCategory){\n        action('Move to Archive · keeps access',()=>{\n         const target=targets.find(t=>t.dataset.arParent===archive[0].dataset.arCategory&&!t.dataset.arBefore&&valid(row,t));\n         if(target)stage(row,target);else status.textContent='Cannot move across custom permissions or into a full category.';\n        });\n       }\n       if(c.type===0&&!c.nsfw)action('Connect a bot feature…',()=>{panel.open=true;sideScroll();connect.elements.feature.focus()});\n      }\n     }\n     open(menu);\n    }\n    one('[data-st-context]').onclick=()=>actionsFor(pick.value);\n    for(const g of groups){\n     const plus=button('+');plus.setAttribute('aria-label','Add channel to '+labelFor(g.dataset.arCategory));\n     plus.onclick=()=>{if(!direct())return;add.click();startParent=cf.elements.parent.value=g.dataset.arCategory;type.value='0';createType();createPage('choose')};\n     g.querySelector('h3').append(plus);\n    }\n    const multi=button('Select multiple'),batch=make('div','st-batch'),checks=[],targetList=make('select'),prefix=make('input'),massMove=button('Move'),massEdit=button('Add prefix');\n    targetList.setAttribute('aria-label','Move selected channels to');prefix.placeholder='Name prefix';prefix.maxLength=20;prefix.setAttribute('aria-label','Name prefix');\n    for(const g of groups)targetList.append(option(g.dataset.arCategory,labelFor(g.dataset.arCategory)));\n    one('[data-st-fold]').before(multi);multi.dataset.multiToggle='';batch.hidden=true;batch.append(targetList,massMove,prefix,massEdit);arBoard.before(batch);\n    const chosen=()=>checks.filter(x=>x.checked).map(x=>x.closest('.ar-row'));\n    function countSelected(){multi.textContent=batch.hidden?'Select multiple':'Done ('+chosen().length+')';massMove.disabled=massEdit.disabled=!chosen().length}\n    multi.onclick=()=>{if(!canSwitch())return;batch.hidden=!batch.hidden;for(const x of checks){x.hidden=batch.hidden;x.checked=false}countSelected()};\n    for(const row of items){\n     const id=row.dataset.arItem;if(!allItems.some(x=>x.id===id))continue;\n     const line=row.matches('.ar-row')?row:row.querySelector('h3');\n     const more=button('•••');more.dataset.stMore='';more.setAttribute('aria-label','Actions for '+labelFor(id));\n     more.onclick=()=>actionsFor(id);line.append(more);\n     line.oncontextmenu=e=>{if(e.target.matches('input'))return;e.preventDefault();actionsFor(id)};\n     line.ondblclick=e=>{if(!e.target.closest('button,input')&&batch.hidden)inlineRename(row)};\n     line.addEventListener('click',e=>{\n      if(e.target.closest('button,input')||tapSource)return;\n      if(!batch.hidden&&line===row){e.stopPropagation();line.querySelector('[data-multi-row]').click();return}\n      if(!e.target.closest('[data-ar-display]')&&selectRow(id)&&isSmall())sideScroll();\n     });\n     if(line===row){\n      const x=make('input');x.type='checkbox';x.dataset.multiRow='';x.hidden=true;x.setAttribute('aria-label','Select '+labelFor(id));x.onchange=countSelected;line.prepend(x);checks.push(x);\n     }\n    }\n    countSelected();\n    massMove.onclick=()=>{\n     if(!canSwitch())return;\n     const rows=chosen().filter(x=>parentOf(x)!==targetList.value);\n     const pairs=rows.map(x=>[x,targets.find(t=>t.dataset.arParent===targetList.value&&!t.dataset.arBefore&&valid(x,t))]);\n     if(!rows.length||pairs.some(([,t])=>!t)||currentMoves().length+rows.length>30||history.length+rows.length>60||(targetList.value&&group(targetList.value).querySelectorAll('.ar-row').length+rows.length>50)){\n      status.textContent='Choose a different category. Check private access, capacity and the 30 move limit.';return\n     }\n     for(const [row,t] of pairs)stage(row,t);\n     multi.click();\n    };\n    massEdit.onclick=()=>{\n     if(!canSwitch())return;\n     const edits=currentEdits(),rows=chosen(),p=prefix.value.trim();\n     if(!p||rows.some(r=>(p+r.dataset.arName).length>100)||new Set([...edits.map(x=>x[1]),...rows.map(x=>x.dataset.arItem)]).size>12||history.length+rows.length>60){status.textContent='Enter a short prefix. A draft supports up to 12 edited items.';return}\n     for(const row of rows){\n      const id=row.dataset.arItem,c=allItems.find(x=>x.id===id);\n      history.push({edit:['channel',id,p+row.dataset.arName,edits.find(e=>e[1]===id)?.[3]??(c.type===0?c.topic||'':'')]});\n     }\n     future=[];update();show();multi.click();\n    };\n    const icons=make('details'),title=make('summary'),query=make('input'),palette=make('div','st-picker');\n    title.textContent='More icons';query.type='search';query.placeholder='Search icons';query.setAttribute('aria-label','Search icons');\n    icons.append(title,query,palette);one('[data-st-emoji]').after(icons);\n    for(const entry of '⚔️:pvm 🛡️:staff 🏹:ranged 💎:loot 🎁:giveaways 🎟️:tickets 📢:news 🔒:private ✅:verify 🪓:woodcutting ⛏️:mining 🎣:fishing 🧙:magic 🪙:coins 🐉:boss 🤝:recruitment 📊:scores 🏅:bingo 🗓️:calendar 🌍:public 🎵:music 🧰:tools 👋:welcome 🎬:stream'.split(' ')){\n     const [icon,key]=entry.split(':'),b=button(icon);b.title=key;b.setAttribute('aria-label',key);\n     b.onclick=()=>{if(name.value.length+icon.length+1<=100){name.value=icon+'-'+name.value;previewName();name.focus()}};palette.append(b);\n    }\n    query.oninput=()=>{for(const b of palette.children)b.hidden=!b.title.includes(query.value.trim().toLowerCase())};\n\n    function filterTree(){\n     const term=search.value.trim().toLowerCase(),kind=filter.value;\n     let count=0,rc=0;\n     const changed=new Set(history.map(h=>h.move?.[0]||h.edit?.[1]));\n     for(const g of groups){\n      const hit=labelFor(g.dataset.arCategory).toLowerCase().includes(term);\n      let n=0;\n      for(const row of all(g,'.ar-row')){\n       const match=(kind==='all'||kind===row.dataset.arKind||kind==='edited'&&changed.has(row.dataset.arItem))&&(hit||row.dataset.arName.toLowerCase().includes(term));\n       row.hidden=!match;if(match)n++;\n      }\n      g.hidden=!n&&!(hit&&(kind==='all'||kind==='edited'&&changed.has(g.dataset.arCategory))&&(g.dataset.arCategory||arBoard.hasAttribute('data-dragging')));\n      if(!g.hidden)count+=n+Number(!!g.dataset.arCategory);\n     }\n     for(const b of list.children){\n      const match=(kind==='role'||kind==='all'||kind==='edited'&&changed.has(b.dataset.roleId))&&b.textContent.toLowerCase().includes(term);\n      b.hidden=!match;if(match)rc++;\n     }\n     roles.hidden=!rc;if(term||kind==='role'||kind==='edited')roles.open=true;\n     fold.hidden=!count;one('[data-st-count]').textContent=term||kind!=='all'?(count+rc)+' matches':'';one('[data-st-none]').hidden=!!(count+rc);\n    }\n    workspace.addEventListener('keydown',e=>{if(e.key==='Escape'&&tapSource){tapSource=null;src.value='';clearHighlight();update()}});\n    function runFilter(){if(search.value||filter.value!=='all')groups.forEach(g=>collapse(g,false));syncFold();filterTree()}\n    search.oninput=filter.onchange=runFilter;\n    one('[data-st-clear]').onclick=()=>{search.value='';filter.value='all';runFilter()};\n    function step(dir){\n     const s=item(pick.value);if(!s)return;\n     const peers=Array.from(s.parentNode.children).filter(x=>x.dataset.arKind===s.dataset.arKind);\n     const i=peers.indexOf(s);if(!peers[i+dir])return;\n     const before=peers[dir<0?i-1:i+2]?.dataset.arItem||'';\n     return targets.find(t=>t.dataset.arParent===parentOf(s)&&t.dataset.arBefore===before&&valid(s,t));\n    }\n    function moveTo(){const s=item(pick.value);return s&&targets.find(t=>t.dataset.arParent===category.value&&!t.dataset.arBefore&&valid(s,t))}\n    up.onclick=()=>stage(item(pick.value),step(-1));down.onclick=()=>stage(item(pick.value),step(1));\n    category.onchange=()=>{relocate.disabled=!moveTo()||category.value===parentOf(item(pick.value))};\n    relocate.onclick=()=>{if(!relocate.disabled)stage(item(pick.value),moveTo())};\n    let editing='';\n    hasInput=()=>{\n     const c=allItems.find(v=>v.id===editing);if(!c)return false;\n     const old=currentEdits().find(e=>e[1]===editing);\n     return name.value!==(old?.[2]||c.name)||(c.type===0&&topic.value!==(old?.[3]??c.topic??''))||(c.kind==='role'&&color.value.toLowerCase()!==(old?.[3]||c.color||'#000000').toLowerCase());\n    };\n    function keepInput(e){\n     if(!hasInput())return;\n     e.preventDefault();e.stopImmediatePropagation();pick.value=editing;\n     feedback.textContent='Save to draft or cancel your edits before switching items.';name.focus();\n    }\n    const cancel=button('Reset');stageButton.after(cancel);cancel.onclick=show;\n    pick.addEventListener('change',keepInput,true);\n    arBoard.addEventListener('click',e=>{if(!tapSource&&e.target.closest('[data-ar-display]'))keepInput(e)},true);\n    arBoard.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.closest('[data-ar-display]'))keepInput(e)},true);\n    for(const b of [list,reviewButton,add,undo,redo,reset])b.addEventListener('click',keepInput,true);\n    function previewName(){\n     const c=allItems.find(x=>x.id===pick.value);if(!c)return;\n     const box=one('[data-st-preview]');box.textContent=(c.kind==='role'?'● ':c.type===0?'# ':c.type===2?'◉ ':'▾ ')+(name.value.trim()||c.name)+(c.type===0&&topic.value?'\\n'+topic.value:'');\n     box.style.color=c.kind==='role'?color.value:'';\n    }\n    for(const [icon,title] of [['💬','Chat'],['📌','Notice'],['📜','Rules'],['🎮','Gaming'],['🏆','Events'],['🎙️','Voice']]){\n     const b=button(icon);b.title=title;b.setAttribute('aria-label','Toggle '+title+' icon');\n     b.onclick=()=>{const prefix=icon+'-';const next=name.value.startsWith(prefix)?name.value.slice(prefix.length):prefix+name.value;if(next.length<=100){name.value=next;previewName();name.focus()}};\n     one('[data-st-emoji]').append(b);\n    }\n    for(const f of [name,color,topic])f.addEventListener('input',previewName);\n    one('[data-ar-colors]').addEventListener('click',previewName);\n    const back=one('[data-mobile-back]');\n    const moveBlock=motion.closest('details');\n    moveBlock.addEventListener('toggle',()=>{\n     if(moveBlock.open&&hasInput()){moveBlock.open=false;feedback.textContent='Save or reset your edits first.';name.focus()}\n    });\n    fields.before(moveBlock);\n    for(const b of [up,down,relocate,preview,multi,massMove,massEdit])b.addEventListener('click',keepInput,true);\n    arBoard.addEventListener('dragstart',keepInput,true);\n    arBoard.addEventListener('click',e=>{if(e.target.closest('[data-ar-source]')||tapSource)keepInput(e)},true);\n    back.addEventListener('click',keepInput,true);\n    back.onclick=()=>{\n     const s=item(pick.value),target=s?.querySelector('[data-ar-display]')||Array.from(list.children).find(b=>b.dataset.roleId===pick.value);\n     pick.value='';show();\n     const focus=target&&!target.closest('[hidden],[data-folded],details:not([open])')?target:search;\n     focus.focus({preventScroll:true});focus.scrollIntoView?.({block:'nearest'});\n    };\n    side.addEventListener('keydown',e=>{if(e.key==='Escape')back.click()});\n    name.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();stageButton.click()}});\n    let task='',lastItem='';\n    function selected(){\n     editing=pick.value;\n     side.hidden=!editing;workspace.toggleAttribute('data-editing',!!editing);\n     motion.closest('details').hidden=!item(editing);\n     const c=allItems.find(x=>x.id===pick.value),s=item(pick.value);\n     for(const row of items)row.toggleAttribute('data-current',row===s);\n     one('[data-st-hint]').hidden=!!c;one('[data-st-heading]').textContent=!c?'Edit an item':c.kind==='role'?'Edit role':c.type===4?'Edit category':c.type===2?'Edit voice channel':'Edit text channel';\n     if(lastItem!==editing){\n      lastItem=editing;\n      motion.closest('details').open=task==='move'&&!!s;\n      if(c)guide('');\n      side.scrollTop=0;\n      for(const more of fields.querySelectorAll('details'))more.open=false;\n     }\n     panel.hidden=c?.type!==0||!!c?.nsfw;\n     if(!panel.hidden){\n      connect.elements.channel.value=c.id;\n      if(connect.dataset.selected!==c.id){\n       panel.open=false;connect.dataset.selected=c.id;\n       const existing=Object.entries(model.links||{}).filter(([,v])=>v.channel===c.id).map(([key])=>key);\n       one('[data-current-link]').textContent=existing.length?'Linked to '+existing.join(', '):'Choose a purpose for #'+c.name+'.';\n       connect.elements.feature.value=existing[0]||(/weekly|report/.test(c.name)?'weekly':/bye|leave/.test(c.name)?'goodbye':/command/.test(c.name)?'commands':'welcome');\n       linkPreview();\n      }\n     }\n     motion.hidden=!s;previewName();\n     if(!s)return;\n     const siblings=Array.from(s.parentNode.children).filter(x=>x.dataset.arKind===s.dataset.arKind);\n     one('[data-motion-result]').textContent=(s.dataset.arKind==='category'?'Category':labelFor(parentOf(s)))+' · '+(siblings.indexOf(s)+1)+' of '+siblings.length;\n     up.disabled=!step(-1);down.disabled=!step(1);\n     category.closest('label').hidden=relocate.hidden=s.dataset.arKind==='category';\n     category.replaceChildren();\n     const allowedParents=new Set(targets.filter(t=>!t.dataset.arBefore&&valid(s,t)).map(t=>t.dataset.arParent));\n     for(const g of groups){\n      const id=g.dataset.arCategory;\n      if(id===parentOf(s)||allowedParents.has(id))category.append(option(id,labelFor(id)));\n     }\n     category.value=parentOf(s);relocate.disabled=true;\n     one('[data-move-note]').textContent=s.dataset.arKind!=='category'&&(s.dataset.arAccess==='1'||group(parentOf(s))?.dataset.arAccess==='1')?'Custom permissions keep this channel in its current category.':'';\n    }\n    onSelection=selected;\n    function syncStudio(){\n     const edits=currentEdits(),moves=currentMoves(),n=edits.length+moves.length;\n     workspace.toggleAttribute('data-draft',!!history.length||!!future.length);mobileReview.hidden=save.disabled;mobileReview.onclick=()=>reviewButton.click();reviewButton.disabled=save.disabled;reviewButton.textContent=n?'Review changes ('+n+')':'Review changes';\n     add.disabled=submitting||locked;\n     one('[data-publishing]').hidden=!submitting;\n     for(const b of list.children){\n      const r=model.roles.find(x=>x.id===b.dataset.roleId),e=edits.find(x=>x[1]===r.id);\n      b.textContent='● '+(e?.[2]||r.name)+(b.disabled?' · Read only':'');b.style.borderLeft='5px solid '+(e?.[3]||r.color||'#888');\n     }\n     for(const o of [...pick.options,...src.options]){\n      const c=allItems.find(c=>c.id===o.value);if(!c)continue;\n      const display=edits.find(e=>e[1]===c.id)?.[2]||c.name;\n      o.textContent=(c.kind==='role'?'Role':c.type===4?'Category':c.type===2?'Voice':'Text')+' · '+display;\n     }\n     for(const t of targets)if(t.dataset.arBefore&&t.dataset.arLane==='category')t.dataset.arLabel='Before category '+labelFor(t.dataset.arBefore);else if(!t.dataset.arBefore)t.dataset.arLabel=t.dataset.arLane==='category'?'End of categories':'End of '+labelFor(t.dataset.arParent)+' · '+t.dataset.arLane;\n     filterTree();selected();\n    }\n    onUpdate=syncStudio;\n    reviewButton.onclick=()=>{\n     const box=one('[data-st-summary]');box.replaceChildren();\n     function line(value){const p=make('p');p.textContent=value;box.append(p)}\n     \n     for(const [id,parent,before] of currentMoves())line('Move '+labelFor(id)+(item(id).dataset.arKind==='category'?'':' into '+labelFor(parent))+(before?' before '+labelFor(before):' to the end'));\n     for(const [kind,id,n,v] of currentEdits()){\n      const c=allItems.find(c=>c.id===id);\n      line((kind==='role'?'Role · ':'')+c.name+(c.name!==n?' → '+n:'')+(kind==='role'&&v!==c.color?' · '+v:c.type===0&&v!==(c.topic||'')?'\\nTopic → '+(v||'Remove topic'):''));\n     }\n     open(dialog);\n    };\n    const cf=one('.st-channel'),rf=one('.st-role');\n    const choices=one('[data-choices]'),check=one('[data-create-check]'),yes=one('[data-create-yes]'),goBack=one('[data-create-back]');\n    const kinds={'0':['#','Text channel','Chat, announcements or drops'],'2':['◉','Voice channel','A place to talk together'],'4':['▤','Category','A folder for related channels'],role:['◎','Role','A name and colour for a group of members']};\n    let page,approved=false,startParent='',pendingForm=null;\n    function taskButton(el,icon,label,hint){\n     const mark=make('i'),text=make('span'),sub=make('small');\n     mark.setAttribute('aria-hidden','true');mark.textContent=icon;text.textContent=label;sub.textContent=hint;\n     text.append(sub);el.append(mark,text);\n    }\n    for(const opt of type.options){\n     const b=button('');taskButton(b,...kinds[opt.value]);b.dataset.kind=opt.value;\n     b.onclick=()=>{type.value=opt.value;createType();(type.value==='role'?rf:cf).elements.namedItem('name').focus()};\n     choices.append(b);\n    }\n    const privateLink=make('a');privateLink.href='/discord-editor?tab=access#new-access';taskButton(privateLink,'◇','Private channel','Choose who can see it');if(model.privateReady)choices.append(privateLink);\n    function createPage(next){\n     page=next;approved=false;yes.disabled=false;yes.textContent='Create in Discord';\n     choices.hidden=next!=='choose';check.hidden=next!=='review';goBack.hidden=next==='choose';\n     cf.hidden=next!=='details'||type.value==='role';if(rf)rf.hidden=next!=='details'||type.value!=='role';\n     one('[data-create-heading]').textContent=next==='choose'?'What would you like to add?':next==='details'?'New '+kinds[type.value][1].toLowerCase():'Check before creating';\n     if(next==='choose')for(const f of [cf,rf].filter(Boolean))f.elements.namedItem('name').setCustomValidity('');\n     create.scrollTop=0;\n    }\n    goBack.onclick=()=>{if(page==='details'){createPage('choose');choices.querySelector('button').focus()}else{createPage('details');pendingForm.elements.namedItem('name').focus()}};\n    function checkCreation(f){\n     pendingForm=f;\n     const summary=one('[data-create-summary]'),n=f.elements.namedItem('name').value.trim(),parent=cf.elements.parent.value;\n     summary.replaceChildren();\n     const line=(key,value)=>{const p=make('div'),label=make('small'),strong=make('strong');label.textContent=key;strong.textContent=value;p.append(label,strong);summary.append(p)};\n     line(kinds[type.value][1],n);\n     line('Server',one('.st-tree h2').textContent);\n     if(f===rf)line('Colour',rf.elements.color.value);\n     else if(type.value!=='4')line('Category',parent?labelFor(parent):'No category');\n     const duplicate=(f===rf?model.roles:model.channels.filter(x=>x.type===Number(type.value))).some(x=>x.name.toLowerCase()===n.toLowerCase());\n     one('[data-create-note]').textContent=(duplicate?'This name is already in use. ':'')+(f===rf?'This role starts without extra permissions.':type.value==='4'?'This category uses the server’s default access.':parent?'Channel access follows the selected category.':'This channel uses the server’s default access.')+' Creating it changes Discord immediately.';\n     createPage('review');goBack.focus();\n    }\n    yes.onclick=()=>{\n     if(page!=='review'||!pendingForm||submitting||locked||history.length)return;\n     if(pendingForm.elements.namedItem('name').value.trim()!==one('[data-create-summary] strong').textContent){createPage('details');return}\n     approved=true;pendingForm.hidden=false;\n     try{pendingForm.requestSubmit()}finally{approved=false;pendingForm.hidden=true}\n    };\n    one('[data-task=add]').onclick=()=>add.click();\n    const moveTask=one('[data-task=move]'),roleTask=one('[data-task=roles]'),how=one('[data-how]');\n    const defaultHint=how.textContent;\n    const guideExit=button('Cancel');guideExit.hidden=true;how.after(guideExit);\n    guideExit.onclick=()=>one('[data-st-clear]').click();\n    moveTask.hidden=!items.some(x=>x.dataset.arMovable==='1');\n    roleTask.hidden=!model.roles.length;\n    function guide(next){\n     task=next;\n     how.textContent=next==='move'?'Choose a channel or category, then use the arrows to move it.':next==='roles'?'Choose a role below to edit its name or colour.':defaultHint;\n     workspace.toggleAttribute('data-guiding',!!task);guideExit.hidden=!task;\n    }\n    for(const [el,key] of [[moveTask,'move'],[roleTask,'roles']])el.onclick=()=>{\n     if(!canSwitch())return;\n     if(!batch.hidden)multi.click();\n     search.value='';filter.value=key==='roles'?'role':'all';\n     groups.forEach(g=>collapse(g,false));runFilter();guide(key);\n     const target=key==='roles'?list.querySelector('button:not(:disabled)')||roles:arBoard.querySelector('.ar-row [data-ar-display]')||arBoard.querySelector('[data-ar-display]');\n     target?.focus({preventScroll:true});one('.st-tree').scrollIntoView?.({block:'start'});\n    };\n    filter.addEventListener('change',()=>guide(''));\n    one('[data-st-clear]').addEventListener('click',()=>guide(''));\n    const help=one('[data-guide-toggle]');\n    help.onclick=()=>{const active=workspace.toggleAttribute('data-guides');help.setAttribute('aria-expanded',String(active));help.textContent=active?'Close guide':'Quick guide'};\n    for(const b of [roleTask,moveTask,one('[data-task=add]')])b.addEventListener('click',()=>{if(workspace.hasAttribute('data-guides'))help.click()});\n\n    function createType(){\n     const role=type.value==='role',cat=type.value==='4';\n     cf.hidden=role;if(rf)rf.hidden=!role;\n     cf.elements.namedItem('type').value=role?'0':type.value;\n     if(cat)cf.elements.parent.value='';cf.elements.parent.closest('label').hidden=cat;\n     createPage('details');\n     cf.querySelector('[type=submit]').textContent=cat?'Review category →':'Review channel →';\n     cf.elements.namedItem('name').placeholder=cat?'e.g. Clan events':type.value==='2'?'e.g. Raid lounge':'e.g. raid-planning';\n     if(!cat&&startParent&&cf.elements.parent.value==='')cf.elements.parent.value=startParent;\n    }\n    type.onchange=createType;\n    add.onclick=()=>{\n     if(history.length){status.textContent='Finish your draft first. Review changes to publish, or discard the draft to start over.';status.scrollIntoView?.({block:'center'});return}\n     cf.reset();rf?.reset();startParent='';\n     const s=item(pick.value);type.value=filter.value==='role'&&rf?'role':filter.value==='voice'?'2':'0';\n     cf.elements.parent.value=s?(s.dataset.arKind==='category'?s.dataset.arItem:parentOf(s)):'';\n     startParent=cf.elements.parent.value;createType();createPage('choose');open(create);\n    };\n    for(const f of [cf,rf].filter(Boolean))f.onsubmit=e=>{\n     if(submitting||history.length||locked||f.hidden){e.preventDefault();return}\n     const input=f.elements.namedItem('name');\n     if(!input.value.trim()){e.preventDefault();input.setCustomValidity('Enter a name first.');input.reportValidity();input.oninput=()=>input.setCustomValidity('');return}\n     if(!approved){e.preventDefault();checkCreation(f);return}\n     approved=false;submitting=true;yes.disabled=true;yes.textContent='Creating…';f.querySelector('[type=submit]').disabled=true;\n    };\n    for(const b of [undo,redo,reset])b.addEventListener('click',show);\n    form.addEventListener('submit',e=>{if(!dialog.open){e.preventDefault();e.stopImmediatePropagation();reviewButton.click()}else close(dialog)},true);\n    syncStudio();\n   }\n   const backup=workspace.querySelector('[data-ar-backup]');backup.addEventListener('click',()=>{const json=JSON.stringify({schema:1,kind:'layout-order',guild:model.guild,channels:model.channels.map(c=>[c.id,c.type,c.parent,c.position])});if(typeof URL.createObjectURL!=='function'){status.textContent='Open My designs & backups to copy the starting layout.';return}const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));const a=make('a');a.href=url;a.download='escapers-starting-layout.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});\n   const previous=workspace.querySelector('[data-ar-previous-backup]');let previousJSON=null;try{previousJSON=sessionStorage.getItem('escapers-builder-backup:'+model.guild)}catch{}\n   if(previous&&previousJSON){previous.hidden=false;previous.addEventListener('click',()=>{if(typeof URL.createObjectURL!=='function')return;const url=URL.createObjectURL(new Blob([previousJSON],{type:'application/json'})),a=make('a');a.href=url;a.download='escapers-pre-publish-layout.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)})}\n   let stored=null;try{stored=JSON.parse(sessionStorage.getItem(draftKey)||'null')}catch{}\n   if(stored?.fingerprint===model.fingerprint&&Array.isArray(stored.operations)&&stored.operations.length<=60){\n    restoring=true;let ok=true;\n    for(const h of stored.operations){if(h.move){const [id,parent,before]=h.move;refreshTargets();const t=targets.find(t=>t.dataset.arParent===parent&&t.dataset.arBefore===before&&valid(item(id),t));if(!t||!stage(item(id),t)){ok=false;break}}\n     else if(Array.isArray(h.edit)&&h.edit.length===4&&allItems.some(c=>c.id===h.edit[1]&&c.kind===h.edit[0])&&typeof h.edit[2]==='string'&&typeof h.edit[3]==='string')history.push({edit:h.edit});else{ok=false;break}}\n    if(!ok){while(history.length)unstage(true);future=[]}restoring=false;update();\n    if(ok&&history.length)status.textContent='Unpublished draft restored from this browser tab.';\n   }else if(stored){try{sessionStorage.removeItem(draftKey)}catch{}status.textContent='A previous draft was not restored because the live server changed.'}\n  }\n  const keyboard=e=>{if(!workspace.isConnected||submitting||locked||e.target.matches?.('input,textarea,select')||!(e.ctrlKey||e.metaKey))return;if(e.key.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?redo:undo).click()}else if(e.key.toLowerCase()==='y'){e.preventDefault();redo.click()}};\n  workspace.addEventListener('keydown',keyboard);\n  form.addEventListener('submit',async e=>{\n   if(!history.length||submitting||locked){e.preventDefault();return}\n   if(!builder||typeof window.fetch!=='function'){submitting=true;update();src.disabled=true;status.textContent='Publishing layout to Discord…';return}\n   e.preventDefault();const body=new URLSearchParams(new FormData(form));try{sessionStorage.setItem('escapers-builder-backup:'+model.guild,JSON.stringify({schema:1,kind:'layout-order',guild:model.guild,channels:model.channels.map(c=>[c.id,c.type,c.parent,c.position])}))}catch{}submitting=true;update();src.disabled=true;status.textContent='Publishing reviewed draft to Discord…';\n   try{\n    const r=await fetch('/discord-editor',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body,credentials:'same-origin',redirect:'error',cache:'no-store'});\n    if(!r.headers?.get('content-type')?.includes('application/json'))throw Error('Unconfirmed response');\n    const result=await r.json();if(typeof result.message!=='string')throw Error('Unconfirmed response');\n    if(!r.ok||!result.ok||result.data?.partial){locked=true;status.textContent=result.message+' Refresh the live layout before another publish.';return}\n    try{sessionStorage.removeItem(draftKey)}catch{}\n    history=[];future=[];\n    const response=await fetch('/discord-editor?tab=builder',{credentials:'same-origin',cache:'no-store',redirect:'error'});if(!response.ok)throw Error('Refresh failed');\n    const doc=new DOMParser().parseFromString(await response.text(),'text/html'),next=doc.querySelector('.de-builder-workspace');if(!next)throw Error('Refresh failed');\n    workspace.replaceWith(next);window.removeEventListener('beforeunload',beforeLeave);initArrange(next);next.querySelector('[data-ar-status]').textContent=result.message;\n   }catch{locked=true;status.textContent='Could not refresh or confirm the result. Review the live server before retrying.'}\n   finally{if(workspace.isConnected){submitting=false;if(locked){\n     const links=make('div','st-shortcuts');\n     for(const [title,tab] of [['Check live layout','builder'],['Review backup','designs']]){\n      const a=make('a');a.href='/discord-editor?tab='+tab;a.textContent=title;links.append(a);\n     }\n     status.after(links);\n     workspace.setAttribute('data-locked','');for(const b of all(workspace,'button'))b.disabled=true;save.disabled=true;undo.disabled=true;redo.disabled=true;reset.disabled=true;src.disabled=true;dest.disabled=true;preview.disabled=true}}}\n  });\n  function beforeLeave(e){if(workspace.isConnected&&(history.length||hasInput())&&!submitting){e.preventDefault();e.returnValue=''}}\n  window.addEventListener('beforeunload',beforeLeave);\n  arControls.hidden=false;arBoard.setAttribute('data-ready','');if(!builder||!history.length)update();\n }\n }\n initArrange();\n const toolMenu=document.querySelector('.focus-editor details');\n if(toolMenu){\n  document.addEventListener('click',e=>{if(!toolMenu.contains(e.target))toolMenu.open=false});\n  toolMenu.addEventListener('keydown',e=>{if(e.key==='Escape'){toolMenu.open=false;toolMenu.querySelector('summary').focus()}});\n }\n\n for(const button of all(document,'[data-de-download]')){\n  const area=document.getElementById(button.dataset.deDownload);\n  if(!area||typeof URL.createObjectURL!=='function')continue;\n  button.hidden=false;button.addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([area.value],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=area.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});\n }\n for(const form of all(document,'form[action=\"/discord-editor\"]')){\n  const action=form.querySelector('[name=action]')?.value;\n  const color=form.querySelector('input[type=color][name=color]'),name=form.querySelector('input[name=name]');\n  if(color&&['role-create','role-edit'].includes(action)){\n   const panel=make('div','de-preset-buttons');\n   for(const [label,value] of [['Gold','#d6ae64'],['Green','#7ea889'],['Blue','#79aee4'],['Purple','#b18ae0'],['Pink','#e0a5b8'],['Grey','#9299a8']]){\n    const button=make('button');button.type='button';button.textContent=label;button.dataset.deColor=value;button.style.setProperty('--preset',value);button.addEventListener('click',()=>{color.value=value;color.dispatchEvent(new Event('input',{bubbles:true}));color.dispatchEvent(new Event('change',{bubbles:true}))});panel.append(button);\n   }\n   color.closest('label').after(panel);\n  }\n  if(name&&!form.matches('.st-channel')&&['channel-create','channel-edit','channel-rename','voice-edit'].includes(action)){\n   const panel=make('div','de-preset-buttons');\n   for(const [label,emoji] of [['Welcome','👋'],['Rules','📜'],['Chat','💬'],['Events','📅'],['PvM','⚔️'],['Loot','💰'],['Voice','🎙️']]){\n    const button=make('button');button.type='button';button.textContent=emoji;button.title=label;button.setAttribute('aria-label','Add '+label+' emoji');button.dataset.deEmoji=emoji;button.addEventListener('click',()=>{if(name.value.startsWith(emoji))return;if((emoji+'-'+name.value).length>100)return;name.value=emoji+'-'+name.value;name.dispatchEvent(new Event('input',{bubbles:true}));name.focus()});panel.append(button);\n   }\n   name.closest('label').after(panel);\n  }\n }\n\n const messageForm=document.querySelector('.de-message-form');\n if(messageForm){\n  const p=document.querySelector('[data-de-message-preview]'),note=document.querySelector('[data-de-message-status]'),submit=messageForm.querySelector('button[type=submit]'),f=messageForm.elements;\n  const update=()=>{p.querySelector('[data-de-message-title]').textContent=f.title.value;p.querySelector('[data-de-message-body]').textContent=f.body.value;p.style.borderLeftColor=f.color.value;f.confirm.checked=false};\n  messageForm.addEventListener('input',e=>{if(e.target!==f.confirm)update()});\n  for(const btn of all(document,'[data-de-message-starter]'))btn.addEventListener('click',()=>{f.title.value=btn.dataset.title;f.body.value=btn.dataset.body;update()});\n  if(typeof window.fetch==='function')messageForm.addEventListener('submit',async e=>{\n   e.preventDefault();if(submit.disabled||!f.confirm.checked)return;\n   const body=new URLSearchParams(new FormData(messageForm));submit.disabled=true;note.textContent='Posting to Discord…';\n   try{\n    const r=await fetch('/discord-editor',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body,credentials:'same-origin',redirect:'error',cache:'no-store'});\n    if(!r.headers?.get('content-type')?.includes('application/json'))throw Error('Unknown result');\n    const result=await r.json();if(typeof result.message!=='string')throw Error('Unknown result');note.textContent=result.message;\n    if(r.ok&&result.ok){f.confirm.checked=false;submit.disabled=false}else{note.textContent+=' Check the selected Discord channel before retrying.';submit.disabled=true}\n   }catch{note.textContent='Posting could not be confirmed. Check Discord and reload this page before retrying.'}\n  });\n }\n})();\n\n{const field=document.querySelector('#feature-status-search'),term=new URLSearchParams(location.search).get('find');if(field&&term){field.value=term.slice(0,80);field.dispatchEvent(new Event('input',{bubbles:true}))}}";
const portalControlsCss="<style>\nbody.portal main [hidden]{display:none!important}\nbody.portal .portal-toggle-wrap{display:flex;align-items:center;gap:10px;min-height:44px;width:max-content;max-width:100%;cursor:pointer;font-size:.9rem;color:#b6b6bd}\nbody.portal .portal-toggle-input{position:absolute!important;opacity:0!important;width:1px!important;height:1px!important;min-height:0!important;margin:0!important;padding:0!important}\nbody.portal .portal-toggle-track{display:inline-flex;align-items:center;width:48px;height:27px;border:1px solid #62636c;background:#3b3c44;border-radius:30px;padding:3px;flex:none;transition:background .12s ease}\nbody.portal .portal-toggle-track:before{content:\"\";width:19px;height:19px;background:#e3e3e7;border-radius:50%;box-shadow:0 1px 3px #0005;transition:transform .12s ease}\nbody.portal .portal-toggle-wrap.is-on .portal-toggle-track{background:#2f7450;border-color:#6bc38f}\nbody.portal .portal-toggle-wrap.is-on .portal-toggle-track:before{transform:translateX(21px)}\nbody.portal .portal-toggle-input:focus-visible+.portal-toggle-track{outline:2px solid var(--gold);outline-offset:4px}\nbody.portal .portal-toggle-state{font-weight:650}\nbody.portal .portal-toggle-wrap.is-on .portal-toggle-state{color:#a3dfb7}\nbody.portal .portal-checkbox-wrap .portal-toggle-track{width:25px;height:25px;border-radius:6px;justify-content:center;padding:0}\nbody.portal .portal-checkbox-wrap .portal-toggle-track:before{content:\"\";background:none;box-shadow:none;transform:none;width:7px;height:13px;border:solid white;border-width:0 2px 2px 0;border-radius:0;opacity:0;rotate:45deg}\nbody.portal .portal-checkbox-wrap.is-on .portal-toggle-track:before{opacity:1;transform:none}\nbody.portal .portal-range-wrap{display:flex;align-items:center;gap:12px;width:100%;min-width:0}\nbody.portal input.portal-range{flex:1;min-width:0;width:100%;height:40px;min-height:40px;background:transparent;border:0;padding:0;accent-color:var(--gold);cursor:pointer}\nbody.portal .portal-range-value{min-width:48px;max-width:45%;padding:5px 9px;background:#28231c;color:var(--gold);border:1px solid #4d402e;border-radius:7px;font-size:.85rem;text-align:center;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}\nbody.portal label.portal-acknowledge{display:flex!important;align-items:center;gap:10px;padding:11px;background:#202126;border:1px solid #414149;border-radius:8px;cursor:pointer;font-size:.85rem;color:var(--ink)}\nbody.portal .portal-acknowledge input{width:20px!important;height:20px!important;min-height:20px!important;flex:none;margin:0;accent-color:var(--gold)}\nbody.portal .portal-save-note{font-size:.78rem;margin:4px 0!important;color:var(--muted)}\nbody.portal .portal-save-note.unsaved{color:var(--gold)}\nbody.portal .fs-summary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:12px 0 18px}\nbody.portal .fs-summary .card{margin:0;padding:12px;min-width:0}\nbody.portal .fs-summary strong{display:block;font-size:1.5rem;font-variant-numeric:tabular-nums}\nbody.portal .fs-summary small{display:block;line-height:1.3;font-size:.75rem}\nbody.portal .fs-filter{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:14px 0}\nbody.portal .fs-filter select{min-width:120px}\nbody.portal .fs-group{margin:14px 0}\nbody.portal .fs-group h2{margin:0 0 9px}\nbody.portal .fs-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-bottom:1px solid #303137}\nbody.portal .fs-row:last-child{border-bottom:0;padding-bottom:0}\nbody.portal .fs-info{flex:1;min-width:0}\nbody.portal .fs-info strong{font-size:.92rem;display:block;overflow-wrap:anywhere}\nbody.portal .fs-info small{display:block;margin-top:4px;font-size:.78rem;overflow-wrap:anywhere}\nbody.portal .fs-actions{display:flex;align-items:center;justify-content:flex-end;gap:7px;flex-wrap:wrap;flex-shrink:0;max-width:50%}\nbody.portal .fs-state{display:inline-flex;align-items:center;gap:5px;border:1px solid #484950;border-radius:7px;padding:5px 7px;font-size:.73rem;font-weight:700;color:#bfc0c7;white-space:nowrap}\nbody.portal .fs-state.on{color:#a3dfb7;border-color:#41664e;background:#1d3024}\nbody.portal .fs-state.setup{color:#ebca83;border-color:#705a34;background:#322a1d}\nbody.portal .fs-state.unknown{color:#c6c5cd;border-style:dashed}\nbody.portal .fs-actions a{font-size:.75rem;padding:7px 9px;min-height:35px;display:inline-flex;align-items:center}\nbody.portal .fs-summary .on{color:#a3dfb7}\nbody.portal .fs-summary .setup{color:#ebca83}\nbody.portal .fs-status-note{font-size:.82rem}\n@media(max-width:520px){body.portal .fs-summary{grid-template-columns:repeat(2,minmax(0,1fr))}body.portal .fs-row{gap:8px}body.portal .fs-actions{flex-direction:column;align-items:flex-end;max-width:46%}}\n@media(prefers-reduced-motion:reduce){body.portal .portal-toggle-track,body.portal .portal-toggle-track:before{transition:none}}\n\nbody.portal .portal-choice-search{margin:0 0 8px;min-width:0}\nbody.portal .portal-choice-open{font-size:.8rem;min-height:38px;text-align:left;background:#24262c!important;color:var(--ink)!important;width:auto!important}\nbody.portal .portal-choice-panel{padding:10px;margin-top:6px;background:#131419;border:1px solid var(--line);border-radius:9px;display:grid;gap:7px}\nbody.portal .portal-choice-panel input{width:100%;font-size:16px}\nbody.portal .portal-choice-status{font-size:.76rem;margin:0}\nbody.portal .portal-choice-results{display:grid;gap:5px}\nbody.portal .portal-choice-results button{background:#24262c!important;color:var(--ink)!important;text-align:left;overflow-wrap:anywhere;min-height:40px}\nbody.portal .portal-choice-results button[aria-pressed=true]{border-color:var(--gold);color:var(--gold)!important}\nbody.portal .portal-undo{background:#25272d!important;color:var(--ink)!important;width:auto!important;justify-self:start;font-size:.8rem;min-height:38px}\nbody.portal .portal-form-dirty .portal-save-note{border-left:3px solid var(--gold);padding:7px 10px;background:#2b251c;border-radius:4px}\nbody.portal .portal-section-index{border:1px solid var(--line);border-radius:10px;padding:12px;margin:10px 0 16px;background:var(--surface)}\nbody.portal .portal-section-index summary{font-weight:650;cursor:pointer;color:var(--gold);min-height:30px}\nbody.portal .portal-section-buttons{display:flex;flex-wrap:wrap;gap:7px;margin-top:9px}\nbody.portal .portal-section-buttons button{min-height:38px;font-size:.8rem;text-align:left}\nbody.portal :is(.cm-card,.rq-card,.auto-card,.setup-card){scroll-margin-top:80px;min-width:0}\nbody.portal :is(.cm-card,.rq-card,.auto-card,.tidy-details)>summary{min-height:44px;align-items:center}\nbody.portal :is(.cm-form,.rq-form,.profile-form,.setup-card form,.auto-card form){gap:12px}\nbody.portal :is(.cm-form,.rq-form,.profile-form,.setup-card form,.auto-card form) label{min-width:0;overflow-wrap:anywhere}\nbody.portal :is(.cm-form,.rq-form,.profile-form,.setup-card form,.auto-card form) :is(select,textarea,input:not([type=hidden]):not([type=checkbox]):not([type=range])){font-size:16px}\nbody.portal .fs-filter{flex-wrap:wrap;justify-content:flex-start}\nbody.portal #feature-status-search{flex:1;min-width:min(100%,190px)}\nbody.portal .fs-count{font-size:.8rem;color:var(--muted);margin:0 0 8px}\n@media(max-width:600px){body.portal .portal-choice-open{width:100%!important}body.portal .portal-section-buttons button{flex:1 1 45%}body.portal .fs-filter{gap:8px}body.portal #feature-status-search{flex-basis:100%}body.portal :is(.cm-form,.rq-form,.profile-form,.setup-card form,.auto-card form) button[type=submit]{width:100%;min-height:46px}}\nbody.portal .portal-field-count{display:block;text-align:right;font-size:.75rem;color:var(--muted)}body.portal .portal-field-count.at-limit{color:var(--gold)}\n\nbody.portal .portal-list-filter{display:flex;flex-wrap:wrap;gap:10px;align-items:end;background:var(--surface);border:1px solid var(--line);padding:12px;border-radius:10px;margin:10px 0}\nbody.portal .portal-list-filter label{display:grid;gap:5px;flex:1 1 160px;font-size:.83rem}\nbody.portal .portal-list-filter input,body.portal .portal-list-filter select{width:100%;font-size:16px}\nbody.portal .portal-list-filter p{flex-basis:100%;margin:0;font-size:.78rem}\nbody.portal .portal-field-help{display:block;font-size:.75rem;font-weight:400;color:var(--muted);line-height:1.4;letter-spacing:0}\nbody.portal .portal-settings-group{display:grid;gap:12px;border:1px solid var(--line);border-radius:10px;margin:4px 0;padding:14px;min-width:0}\nbody.portal .portal-settings-group legend{color:var(--gold);font-size:.9rem;font-weight:650;padding:0 6px}\nbody.portal .b-step-done{color:#a3dfb7;font-size:.78rem;padding:8px}\nbody.portal .b-wizard{display:flex;flex-wrap:wrap;gap:6px}\nbody.portal .b-wizard a{flex:1;min-width:0;min-height:42px}\nbody.portal .si-edit .portal-choice-search{margin-top:0}\nbody.portal .sc-grid .portal-choice-open,body.portal .si-edit .portal-choice-open{min-height:40px}\n@media(max-width:600px){body.portal .portal-settings-group{padding:10px}body.portal .b-wizard a{flex:1 1 40%}body.portal .b-step-done{flex-basis:40%;align-self:center}body.portal .b-next{flex-wrap:wrap}}\n\nbody.portal .portal-compact-range{display:grid;grid-template-columns:minmax(0,1fr) minmax(64px,90px);gap:10px;align-items:center}\nbody.portal .portal-compact-range input[type=number]{width:100%;min-width:0;text-align:center;font-size:16px!important;padding:8px 5px!important;min-height:44px;margin:0!important}\nbody.portal .portal-choice-chips{display:flex;flex-wrap:wrap;gap:6px;min-width:0}\nbody.portal .portal-choice-chips button{flex:1 1 auto;min-height:44px;font-size:.84rem;white-space:normal;background:var(--surface)!important;color:var(--ink)!important;border:1px solid var(--line);padding:8px 10px!important}\nbody.portal .portal-choice-chips button[aria-pressed=true]{border-color:var(--gold);background:#30281e!important;color:var(--gold)!important;font-weight:700}\nbody.portal .portal-choice-chips button:focus-visible,body.portal .portal-optional-settings summary:focus-visible{outline:2px solid var(--gold);outline-offset:3px}\nbody.portal .portal-optional-settings{border:1px solid var(--line);border-radius:9px;padding:10px 12px;margin:4px 0;min-width:0}\nbody.portal .portal-optional-settings>summary{cursor:pointer;font-size:.85rem;font-weight:650;color:var(--muted);min-height:30px}\nbody.portal .portal-optional-settings[open]>summary{margin-bottom:12px;color:var(--gold)}\nbody.portal .portal-optional-settings>label{display:grid;gap:6px;margin:8px 0}\nbody.portal .portal-draft-state{color:var(--gold);font-size:.73rem;font-weight:600;margin-left:auto}\nbody.portal .portal-submitting button[aria-busy=true]{opacity:.75;cursor:progress}\nbody.portal .portal-toggle-wrap{min-height:44px}\n@media(max-width:600px){body.portal .portal-compact-range{grid-template-columns:minmax(0,1fr) 72px;gap:8px}body.portal .portal-choice-chips button{min-width:64px}body.portal .portal-draft-state{margin-left:0}}\n\nbody.portal .portal-page-help{margin:0 0 10px;padding:5px 0;color:var(--muted);font-size:.83rem}\nbody.portal .portal-page-help summary{cursor:pointer;min-height:38px;display:flex;align-items:center;gap:7px}\nbody.portal .portal-page-help summary:before{content:\"?\";border:1px solid var(--line);width:22px;height:22px;display:grid;place-items:center;border-radius:50%;color:var(--gold);flex:none;font-weight:700}\nbody.portal .portal-page-help p{margin:5px 0 10px;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface);font-size:.83rem}\nbody.portal .portal-unsaved-summary{display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid #705a34;border-radius:9px;padding:9px 12px;margin:8px 0 12px;background:#292319;color:var(--gold);font-size:.85rem}\nbody.portal .portal-unsaved-summary button{background:var(--surface)!important;color:var(--ink)!important;font-size:.79rem;min-height:38px;padding:7px 10px!important}\nbody.portal .portal-validation-note{border-left:3px solid #e98989;background:#2d1e20;color:#ffc7c7!important;padding:9px 11px;margin:6px 0;border-radius:5px;font-size:.85rem;overflow-wrap:anywhere}\nbody.portal main :is(a,button,input,select,textarea,summary):focus-visible{outline:2px solid var(--gold);outline-offset:3px}\n@media(max-width:420px){body.portal .portal-unsaved-summary{flex-wrap:wrap}body.portal .portal-unsaved-summary button{min-height:42px}}\n\nbody.portal .portal-bottom-nav{display:none}\nbody.portal .portal-mode-bar{display:flex;align-items:center;justify-content:flex-end;gap:8px;font-size:.78rem;color:var(--muted);margin-bottom:4px}\nbody.portal .portal-mode-bar[hidden]{display:none!important}\nbody.portal .portal-mode-bar>div{display:flex;gap:2px;padding:3px;border:1px solid var(--line);border-radius:9px;background:var(--surface)}\nbody.portal .portal-mode-bar button{min-height:34px;padding:6px 12px!important;font-size:.78rem;background:transparent!important;color:var(--muted)!important;border:1px solid transparent}\nbody.portal .portal-mode-bar button[aria-pressed=true]{background:#30281e!important;color:var(--gold)!important;border-color:#705a34}\nbody.portal .portal-guide-launch{justify-self:start;min-height:40px;font-size:.83rem;background:var(--surface)!important;color:var(--gold)!important;border:1px solid var(--line)}\nbody.portal .portal-guide-panel{display:grid;gap:8px;border:1px solid #705a34;border-radius:10px;padding:12px;background:#242019}\nbody.portal .portal-guide-panel p{margin:0;font-size:.86rem;color:var(--ink)}\nbody.portal .portal-guide-panel progress{width:100%;height:7px}\nbody.portal .portal-guide-buttons{display:flex;gap:7px;flex-wrap:wrap}\nbody.portal .portal-guide-buttons button{font-size:.79rem;min-height:40px;padding:7px 10px!important}\nbody.portal .portal-guided-target{outline:2px solid var(--gold);outline-offset:5px;border-radius:5px;scroll-margin-top:90px}\nbody.portal .portal-advanced-panel{margin:12px 0;padding:12px}\nbody.portal .portal-advanced-panel>summary{color:var(--gold);font-weight:650;cursor:pointer;min-height:38px}\nbody.portal .portal-unsaved-summary{position:sticky;top:calc(var(--portal-header-height,60px) + 6px);z-index:12}\n@media(max-width:860px){\n body.portal.has-sidebar.portal-menu-ready .portal-bottom-nav{position:fixed;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));left:0;right:0;bottom:0;padding:5px 6px calc(5px + env(safe-area-inset-bottom,0px));gap:3px;background:#191b20;border-top:1px solid var(--line);z-index:30}\n body.portal .portal-bottom-nav :is(a,button){display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;color:var(--muted)!important;background:transparent!important;border:1px solid transparent;border-radius:8px;font-size:.68rem;min-height:50px;padding:4px 2px!important;font-weight:600;line-height:1.15}\n body.portal .portal-bottom-nav :is([aria-current],[data-current=true]){background:#30281e!important;color:var(--gold)!important;border-color:#50412b}\n body.portal.has-sidebar.portal-menu-ready main{padding-bottom:calc(92px + env(safe-area-inset-bottom,0px))}\n body.portal.portal-menu-open .portal-bottom-nav{visibility:hidden}\n body.portal .portal-mode-bar button{min-height:40px}\n}\n</style>";
const portalCss="<style>\n:root{color-scheme:dark;--canvas:#101114;--surface:#191b20;--line:#303137;--ink:#f4f2ed;--muted:#b6b6bd;--gold:#e4bc73;--gold-text:#21180d}\nhtml{scroll-padding-top:125px}body.portal{margin:0;background:var(--canvas);color:var(--ink);font:15px/1.5 system-ui,sans-serif}\nbody.portal .portal-top{position:sticky;top:0;z-index:20;background:#131419;border-bottom:1px solid var(--line);padding:0;letter-spacing:0;font-weight:400;box-shadow:0 3px 15px #0003}\n.portal-top-inner{max-width:1120px;margin:auto;padding:9px 16px;display:flex;align-items:center;gap:12px;min-width:0}\nbody.portal .portal-brand{display:flex;align-items:center;gap:9px;padding:0;background:none;border:0;font-size:1.12rem;font-weight:800;color:var(--ink);letter-spacing:-.03em;white-space:nowrap}\n.portal-mark{width:30px;height:30px;display:grid;place-items:center;background:#382b1a;border:1px solid #755932;border-radius:8px;color:var(--gold);font:800 19px/1 system-ui}\n.portal-server{font-size:.8rem;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}\n.portal-account{margin-left:auto;position:relative;min-width:0;max-width:46%}.portal-account summary{cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted);padding:8px;font-size:.8rem;list-style:none}.portal-account summary:after{content:\" ▾\"}.portal-account summary::-webkit-details-marker{display:none}.portal-account>div{position:absolute;right:0;top:100%;background:#1d1e23;border:1px solid #414149;border-radius:10px;padding:12px;min-width:155px;box-shadow:0 10px 30px #0008}.portal-account small{display:block;margin-bottom:8px;color:var(--muted)}\nbody.portal .portal-nav{max-width:1120px;margin:auto;display:flex;gap:4px;padding:0 12px 6px}body.portal .portal-nav a{flex:1;display:flex;align-items:center;justify-content:center;gap:7px;min-height:44px;background:transparent;border:0;border-radius:8px;color:#b6b6bd;font-size:.85rem;font-weight:650;padding:8px 4px}body.portal .portal-nav a[aria-current=page]{background:#30281e;color:var(--gold)}body.portal .portal-nav a:hover{background:#24252a}\nbody.portal main{max-width:1120px;margin:auto;padding:18px 16px 32px;min-width:0}\nbody.portal h1{font-size:clamp(1.65rem,4vw,2.15rem);line-height:1.15;letter-spacing:-.035em;margin:8px 0 10px}body.portal h2{font-size:1.1rem;line-height:1.3;margin:0 0 10px;letter-spacing:-.015em}body.portal h3{font-size:1rem;line-height:1.3}\nbody.portal p{color:var(--muted);line-height:1.5;margin:8px 0 14px;overflow-wrap:anywhere}body.portal small{letter-spacing:0;color:var(--muted)}\nbody.portal :is(.card,.b-panel,.si-entry,.sc-grid section){background:var(--surface);border:1px solid var(--line);box-shadow:none;border-radius:12px;padding:14px}\nbody.portal :where(a,button){border:1px solid #414149;border-radius:8px;background:#24262c;color:var(--ink);padding:10px 13px;font:650 .86rem/1.35 system-ui,sans-serif;text-decoration:none;cursor:pointer}\nbody.portal :where(input:not([type=hidden]),select,textarea){font:inherit;color:var(--ink);background:#121318;border:1px solid #484950;border-radius:8px;padding:10px;max-width:100%;min-width:0}\nbody.portal :where(input:not([type=hidden]),select,textarea,button){min-height:42px}\nbody.portal :where(a,button,input,select,textarea,summary):focus-visible{outline:2px solid var(--gold);outline-offset:3px}\nbody.portal :is(button[type=submit],.b-primary,.portal-primary,#bundled-update>button){background:var(--gold);border-color:var(--gold);color:var(--gold-text)}\nbody.portal :is(.danger,.b-danger,.sc-danger){background:#823d41!important;border-color:#ab5c60!important;color:#fff!important}\nbody.portal :is(.grid,.esc-metrics,.esc-summary){gap:10px;margin:12px 0;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr))}\nbody.portal .esc-shell{display:block;margin:0}.portal-crumb{display:flex;align-items:center;gap:8px;margin:0 0 14px;color:var(--muted);font-size:.82rem}body.portal .portal-crumb a{background:transparent;border:0;padding:4px 0;color:var(--gold)}\nbody.portal .esc-primary,body.portal .esc-subnav,body.portal .si-nav{display:none}\nbody.portal .esc-content>a[href=\"/\"]{display:none}\nbody.portal .esc-tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}\nbody.portal .esc-tool{display:flex;align-items:center;gap:10px;padding:12px;background:var(--surface);border-color:var(--line);min-height:65px}\nbody.portal .esc-tool strong{font-size:.92rem;line-height:1.25}body.portal .esc-tool small{font-size:.77rem;line-height:1.3;margin-top:3px}body.portal .esc-module-icon{width:32px;height:32px;flex-shrink:0;border-radius:8px;background:#30281e;color:var(--gold)}\nbody.portal .esc-stat{background:var(--surface);border-color:var(--line);padding:12px}body.portal .esc-stat strong{font-size:1.25rem}\nbody.portal .portal-section-label{font-size:.86rem;color:var(--muted);font-weight:650;margin:20px 0 8px}\n.portal-shortcuts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0}\nbody.portal .portal-shortcut{display:flex;align-items:center;gap:10px;min-width:0;background:var(--surface);border-color:var(--line);padding:14px}.portal-shortcut>span:first-child{color:var(--gold);font-size:1.3rem;width:24px;text-align:center;flex-shrink:0}.portal-shortcut>span:nth-child(2){min-width:0;flex:1}.portal-shortcut strong{display:block;font-size:.92rem}.portal-shortcut small{display:block;margin-top:3px;font-weight:400}\n.portal-welcome{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}.portal-welcome h1{margin-top:0}.portal-welcome p{font-size:.85rem;margin:0}.portal-version{font-size:.72rem;color:var(--muted);border:1px solid var(--line);padding:4px 7px;border-radius:6px;white-space:nowrap}\nbody.portal .auto-grid{grid-template-columns:minmax(0,1fr);gap:8px}body.portal .auto-card{padding:0}body.portal .auto-card>summary{display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;padding:15px;list-style:none;font-weight:650}body.portal .auto-card>summary::-webkit-details-marker{display:none}.auto-state{font-size:.78rem;color:var(--muted);font-weight:500}.auto-state.on{color:#91cfa3}.auto-card>div{padding:0 15px 15px;border-top:1px solid var(--line)}.auto-card[open]>summary{color:var(--gold)}\nbody.portal .b-wrap{--surface:#191b20;--line:#303137;--gold:#e4bc73}body.portal .b-tile{min-height:96px;background:#29241d;border-color:#514534}body.portal .b-tile.done{background:#203a28;border-color:#548b60}body.portal .b-wizard{margin:10px 0}body.portal .b-panel{margin:10px 0}body.portal .b-score .b-panel{margin:0}body.portal .b-tile .b-claim{background:transparent;color:inherit;border:0;padding:0}\nbody.portal .si-entry{padding:12px}body.portal .si-entry details{margin-top:7px}body.portal .si-entry summary{padding:7px 0}body.portal .si-search{margin:10px 0}body.portal .si-note{font-size:.8rem}\nbody.portal #bundled-update>.grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));margin:12px 0}body.portal #bundled-update>.grid>section{border:1px solid var(--line);border-radius:9px;padding:12px}body.portal #bundled-update h2{font-size:.95rem}body.portal #bundled-update p{font-size:.85rem}\nbody.portal footer{border-top:1px solid var(--line);padding-top:12px;margin-top:25px;font-size:.75rem;color:var(--muted)}body.portal table{font-size:.85rem}body.portal th,body.portal td{border-color:var(--line)}\n@media(max-width:600px){body.portal main{padding:14px 12px 25px}body.portal .portal-top-inner{padding:8px 12px}.portal-server{display:none}body.portal .portal-nav a{flex-direction:column;gap:3px;font-size:.73rem;padding:6px 2px;min-height:49px}body.portal .portal-nav a svg{width:19px;height:19px}body.portal .esc-tools{grid-template-columns:1fr}body.portal .portal-shortcut{padding:11px;gap:7px}.portal-shortcut small{font-size:.72rem}body.portal .esc-summary,body.portal .esc-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}body.portal .b-tile{min-height:88px}body.portal .management-controls form{display:grid;gap:8px}body.portal .management-controls label{min-width:0}body.portal .si-search label{min-width:105px}}\n@media(max-width:350px){body.portal .portal-shortcuts{grid-template-columns:1fr}}\n@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}\n</style>";

const portalSidebarCss="<style>\n:root{--portal-side-width:258px;--portal-header-height:60px}\nhtml{scroll-padding-top:80px}\nbody.portal{background:#101114}\nbody.portal .portal-top-inner{max-width:none;height:var(--portal-header-height);padding:0 20px;gap:12px}\nbody.portal .portal-top{z-index:50}\nbody.portal .portal-menu-toggle{display:none;align-items:center;gap:7px;border:1px solid #3a3b41;background:#1c1d22;border-radius:9px;padding:8px 10px;min-height:38px;color:var(--ink)}\nbody.portal.portal-menu-ready .portal-menu-toggle{display:inline-flex}\nbody.portal .portal-menu-toggle:hover{background:#30281e;color:var(--gold)}\n.portal-menu-toggle svg{width:20px;height:20px;flex:none}\nbody.portal .portal-sidebar{position:fixed;z-index:40;top:var(--portal-header-height);bottom:0;left:0;width:var(--portal-side-width);background:#141519;border-right:1px solid #303137;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#44454d transparent}\n.portal-side-inner{padding:18px 13px 24px;min-height:100%;display:flex;flex-direction:column}\n.portal-side-heading{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:0 9px 14px;color:#a8a9b0;font-size:.68rem;font-weight:750;letter-spacing:.12em}\n.portal-side-heading small{color:var(--gold);font-size:.68rem;font-weight:600}\n.portal-menu-search{margin:0 4px 16px}\n.portal-menu-search label{display:block;font-size:.73rem;color:var(--muted);margin:0 0 4px}\nbody.portal .portal-menu-search input{width:100%;min-height:40px;padding:8px 10px;background:#101114;border-color:#35363c}\n.portal-sidebar nav{display:grid;gap:4px}\nbody.portal .portal-side-link{display:flex;align-items:center;gap:9px;min-height:38px;border:1px solid transparent;background:transparent;color:#c0c0c7;padding:8px 10px;border-radius:7px;font-size:.83rem;font-weight:520;line-height:1.35;overflow-wrap:anywhere}\nbody.portal .portal-side-link:hover{background:#222329;color:var(--ink)}\nbody.portal .portal-side-link[aria-current=page]{color:var(--gold);background:#30271d;border-color:#59472e;font-weight:700}\nbody.portal .portal-side-link.portal-side-home{font-size:.92rem;font-weight:650;min-height:44px;margin-bottom:5px}\n.portal-side-home svg,.portal-side-group summary>svg:first-child{color:var(--gold);flex-shrink:0;width:19px;height:19px}\n.portal-side-group{margin:0;border:0;background:transparent}\n.portal-side-group summary{min-height:44px;display:flex;align-items:center;gap:10px;padding:9px 10px;cursor:pointer;list-style:none;border-radius:8px;color:#e5e4e2;font-size:.87rem;font-weight:680;line-height:1.3}\n.portal-side-group summary::-webkit-details-marker{display:none}\n.portal-side-group summary>span{flex:1;min-width:0}\n.portal-side-group summary:hover,.portal-side-group[open]>summary{background:#1f2025}\n.portal-side-group summary.portal-group-active{color:var(--gold)}\n.portal-chevron{flex:none;color:#92939c;transition:transform .15s ease}\n.portal-side-group[open] .portal-chevron{transform:rotate(90deg);color:var(--gold)}\n.portal-side-items{display:grid;gap:2px;margin:3px 0 5px 19px;padding:0 0 0 8px;border-left:1px solid #35363c}\n.portal-side-footer{margin-top:auto;padding:24px 9px 0;font-size:.72rem;color:#90919a}\n.portal-menu-empty{padding:0 10px}\n.portal-sidebar [hidden]{display:none!important}\nbody.portal .portal-backdrop{display:none}\nbody.portal.has-sidebar:not(.portal-menu-collapsed) main{margin-left:var(--portal-side-width);max-width:1270px;width:auto;margin-right:auto;padding:26px clamp(20px,3vw,42px) 36px}\nbody.portal.portal-menu-collapsed .portal-sidebar{display:none}\nbody.portal main{min-width:0}\nbody.portal .portal-welcome{align-items:center;margin:0 0 22px}\nbody.portal .portal-welcome h1{font-size:clamp(1.7rem,3vw,2.2rem);letter-spacing:-.04em}\nbody.portal .portal-crumb{margin:0 0 10px;font-size:.8rem}\nbody.portal .esc-summary{grid-template-columns:repeat(auto-fit,minmax(min(100%,170px),1fr));gap:12px;margin:12px 0}\nbody.portal .esc-stat{padding:17px;border-radius:10px}\nbody.portal .esc-stat strong{font-size:clamp(1.15rem,2vw,1.45rem)}\nbody.portal .esc-stat a{border:0;background:none;color:var(--gold);padding:0;font:inherit}\nbody.portal .esc-stat a:hover{text-decoration:underline}\nbody.portal .esc-data-note{margin-top:10px;font-size:.79rem}\nbody.portal .portal-dashboard-note{max-width:66ch;font-size:.9rem;margin-top:18px}\nbody.portal :where(.card,.b-panel,.si-entry){margin-bottom:10px}\nbody.portal .portal-shortcuts{display:none}\nbody.portal :where(summary){touch-action:manipulation}\nbody.portal .portal-skip{position:fixed;left:8px;top:8px;z-index:80;transform:translateY(-150%);background:var(--gold);color:var(--gold-text)}\nbody.portal .portal-skip:focus{transform:none}\n@media(max-width:860px){\n body.portal .portal-top-inner{padding:0 12px;gap:9px}\n body.portal .portal-menu-toggle{padding:8px;min-width:40px;justify-content:center}\n .portal-menu-toggle span{display:none}\n body.portal .portal-sidebar{position:static;width:auto;border-right:0;border-bottom:1px solid var(--line);max-height:65vh}\n body.portal .portal-sidebar .portal-side-inner{min-height:0}\n body.portal.portal-menu-ready .portal-sidebar{display:none;position:fixed;top:var(--portal-header-height);bottom:0;left:0;width:min(310px,calc(100vw - 34px));max-height:none;box-shadow:12px 0 40px #0006;border-right:1px solid var(--line)}\n body.portal.portal-menu-ready.portal-menu-open .portal-sidebar{display:block}\n body.portal.portal-menu-ready.portal-menu-open .portal-backdrop{display:block;position:fixed;z-index:35;inset:var(--portal-header-height) 0 0;background:#0009;border:0;border-radius:0;padding:0;width:100%;height:auto;min-height:0}\n body.portal.portal-menu-ready.portal-menu-open{overflow:hidden}\n body.portal.has-sidebar:not(.portal-menu-collapsed) main,body.portal main{margin:0 auto;width:auto;max-width:1120px;padding:18px 14px 30px}\n body.portal .portal-side-link{min-height:42px}\n body.portal .esc-summary{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}\n body.portal .esc-stat{padding:13px}\n}\n@media(max-width:380px){body.portal .portal-brand{font-size:1rem;gap:6px}body.portal .portal-mark{width:27px;height:27px}body.portal .portal-account{max-width:42%}body.portal .portal-server{display:none}}\n@media(prefers-reduced-motion:reduce){.portal-chevron{transition:none}}\n\nbody.portal .portal-find-tool{display:none;align-items:center;gap:7px;background:#24262c;color:var(--ink);padding:8px 11px;border:1px solid var(--line);min-height:40px;font-size:.8rem}\nbody.portal.portal-menu-ready .portal-find-tool{display:inline-flex}\n.portal-find-tool svg{flex:none}\n.portal-menu-count{font-size:.75rem;margin:5px 0 0;color:var(--muted)}\nbody.portal .portal-member-nav{display:flex;gap:6px;max-width:1120px;margin:0 auto;padding:10px 14px 0}\nbody.portal .portal-member-nav a{flex:1;text-align:center;min-height:44px;display:grid;place-items:center;background:var(--surface);border-color:var(--line);font-size:.86rem}\nbody.portal .portal-member-nav a[aria-current=page]{background:#30281e;color:var(--gold);border-color:#705a34}\n@media(max-width:860px){body.portal .portal-find-tool{padding:8px;min-width:40px;justify-content:center}body.portal .portal-find-tool span{display:none}}\n@media(max-width:380px){body.portal .portal-top-inner{gap:6px}body.portal .portal-account{max-width:32%}}\n</style>";

const clanExtraRoutes={"/bossing-groups": "groups", "/event-signups": "signups", "/loot-split": "splits", "/clan-goals": "goals", "/clan-challenges": "challenges", "/suggestions": "suggestions", "/hall-of-fame": "hall", "/personal-reminders": "reminders", "/member-dashboard": "memberhome", "/clan-achievements": "achievements", "/monthly-recap": "monthly", "/reward-shop": "shop", "/player-hub": "player", "/pvm-planner": "pvm", "/raid-teams": "raids", "/pvm-mentors": "mentors", "/boss-records": "times", "/kill-counts": "kills", "/collection-race": "slots", "/skill-planner": "skills", "/skill-races": "races", "/personal-goals": "personal", "/gaming-groups": "lfg", "/game-nights": "nights", "/game-votes": "games", "/gaming-profiles": "profiles", "/tournaments": "tourney", "/gaming-challenges": "contests", "/game-releases": "calendar", "/game-news": "news", "/reputation": "kudos", "/daily-trivia": "trivia"};
function portalMemberNav(ctx){if(!ctx||ctx.admin||ctx.bingoEvent||!['/bingo','/my-profile','/staff-workspace'].includes(ctx.path)&&!Object.hasOwn(clanExtraRoutes,ctx.path)&&!ctx.path?.startsWith('/bingo/'))return '';const items=[['/bingo','Bingo boards'],['/my-profile','My profile'],['/member-dashboard','Member dashboard']];if(ctx.path==='/staff-workspace')items.push(['/staff-workspace','Staff workspace']);return '<nav class="portal-member-nav" aria-label="Member navigation">'+items.map(([href,label])=>'<a href="'+href+'"'+((ctx.path===href||href==='/bingo'&&ctx.path.startsWith('/bingo/'))?' aria-current="page"':'')+'>'+label+'</a>').join('')+'</nav>';}
function portalPageTitle(ctx){if(!ctx)return 'Escapers Clan';const path=ctx.path;const label=path==='/'?'Dashboard':path==='/my-profile'?'My clan profile':path==='/staff-workspace'?'Staff workspace':portalGroups.flatMap(g=>g.items).find(i=>i[0]===path)?.[1]||(path?.startsWith('/bingo/')?'Bingo':null);return label?label+' · Escapers':'Escapers Clan';}

const portalDesignCss="<style>\n:root{--canvas:#171a20;--surface:#20242c;--line:#363d4b;--ink:#f5f2eb;--muted:#bdc5d2;--gold:#efbd70;--gold-text:#211708;--portal-rail:#111419;--portal-field:#191d24;--portal-gold-wash:#3c3021;--portal-side-width:225px}\nbody.portal{background:var(--canvas);color:var(--ink)}\nbody.portal .portal-top,body.portal .portal-sidebar,body.portal .portal-bottom-nav{background:var(--portal-rail);border-color:var(--line)}\nbody.portal .portal-brand{font:700 1.35rem/1.1 Georgia,serif;letter-spacing:0}\nbody.portal .portal-mark,.portal-message-avatar{display:grid;place-items:center;background:var(--gold);color:var(--gold-text);font:700 1.25rem Georgia,serif;border:0;border-radius:7px 7px 12px 12px;width:31px;height:34px;flex:none}\nbody.portal .portal-side-link.portal-side-home{gap:9px;margin-bottom:4px}\n.portal-primary-nav{padding-bottom:10px;margin-bottom:9px;border-bottom:1px solid var(--line)}\nbody.portal .portal-side-link[aria-current=page],body.portal .portal-group-active{background:var(--portal-gold-wash);color:var(--gold)}\nbody.portal .portal-side-group>summary,body.portal .portal-side-link{border-radius:8px}\nbody.portal main{min-width:0}\nbody.portal main h1{font-size:clamp(1.75rem,4.2vw,2.55rem);letter-spacing:-.04em;line-height:1.12}\nbody.portal main .card,body.portal main .esc-feature{border-radius:12px;background:var(--surface);border-color:var(--line);color:var(--ink)}\nbody.portal main input:not([type=checkbox]):not([type=radio]),body.portal main select,body.portal main textarea{max-width:100%;background:var(--portal-field);border-color:var(--line);color:var(--ink)}\nbody.portal main input[type=checkbox],body.portal main input[type=radio]{accent-color:var(--gold)}\nbody.portal main :is(button,a,input,textarea,select,summary):focus-visible{outline:2px solid var(--gold);outline-offset:3px}\nbody.portal main .portal-action-primary{background:var(--gold);color:var(--gold-text);border:1px solid var(--gold);border-radius:8px;font-weight:750}\nbody.portal main .portal-action-primary:hover{text-decoration:underline}\nbody.portal main .portal-home-hero{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:18px;place-items:center start;padding:24px;margin:0 0 16px;background:#2b2821;border:1px solid #53462f;border-radius:14px}\n.portal-home-hero h2{font-size:clamp(1.4rem,3vw,1.9rem);margin:2px 0 5px}.portal-home-hero p{margin:0 0 12px}.portal-home-hero .portal-hero-label{display:block;color:var(--gold);font-weight:750;font-size:.7rem;letter-spacing:.13em}\n.portal-hero-board{display:grid;grid-template-columns:repeat(3,33px);gap:5px;transform:rotate(-3deg)}\n.portal-hero-board span{display:grid;place-items:center;height:33px;background:var(--surface);color:var(--gold);border:1px solid #554733;border-radius:6px}\n.portal-hero-board span:nth-child(odd){background:var(--portal-gold-wash)}\nbody.portal main .home-simple{max-width:none}\n.portal-home-upper{display:grid;grid-template-columns:1fr 1fr;gap:13px;align-items:start}\n.portal-home-activity ul{list-style:none;margin:0;padding:0}.portal-home-activity li{display:flex;align-items:flex-start;gap:10px;border-top:1px solid var(--line);padding:10px 0}.portal-home-activity li:before{content:'';width:7px;height:7px;margin-top:7px;background:#8dca9f;border-radius:50%;flex:none}.portal-home-activity li small{display:block;letter-spacing:0;color:var(--muted)}\nbody.portal main .portal-settings-split{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr);gap:12px;align-items:start}\nbody.portal main .portal-settings-split .card{margin:0}\n.portal-message-box{display:flex;gap:10px;align-items:flex-start;background:var(--portal-field);padding:12px;border-radius:9px;border:1px solid var(--line)}\n.portal-message-box p{margin:4px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}\n.portal-preview-result{border-top:1px solid var(--line);margin-top:14px;padding-top:10px}\n.portal-feature-link{margin-bottom:10px}\nbody.portal main .feature-cards{grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr))}\nbody.portal main .esc-feature .fs-info p{overflow-wrap:anywhere}\nbody.portal main .fs-filter{display:flex;flex-wrap:wrap;gap:9px;align-items:center}\nbody.portal main .fs-filter input[type=search]{flex:1 1 150px}\nbody.portal main .portal-filter-pills{display:flex;flex-wrap:wrap;gap:5px;margin:10px 0}\nbody.portal main .portal-filter-pills button{padding:6px 11px;min-height:34px;background:var(--surface);border:1px solid var(--line);border-radius:7px;color:var(--ink)}\nbody.portal main .portal-filter-pills button[aria-pressed=true]{background:var(--portal-gold-wash);color:var(--gold)}\n@media(max-width:660px){.portal-home-upper,body.portal main .portal-settings-split{grid-template-columns:minmax(0,1fr)}body.portal main .portal-home-hero{padding:16px;gap:10px}.portal-hero-board{grid-template-columns:repeat(3,22px)}.portal-hero-board span{height:22px;font-size:.78rem}}\n@media(pointer:coarse){body.portal main .portal-filter-pills button,body.portal main .portal-action-primary{min-height:44px}}\n</style>";

const appearances=[
 ['gold','Royal Gold','#171a20','#20242c','#efbd70'],
 ['mint','Neon Mint','#081512','#102622','#48f5ae'],
 ['glacier','Glacier Blue','#091526','#122740','#60ccff'],
 ['amethyst','Amethyst','#181023','#2b1d39','#c299ff'],
 ['crimson','Crimson','#1b0e13','#321921','#ff7986'],
 ['arctic','Arctic Light','#eef3fa','#ffffff','#245adc'],
 ['ember','Ember','#1b1311','#30221d','#ffaa65'],
 ['rose','Rose','#21121c','#352032','#ff9aca'],
 ['ocean','Ocean Teal','#07191e','#102b32','#46e0df'],
 ['graphite','Graphite','#101113','#202124','#dfdfdf']
];
function appearanceClient(themes){
 const html=document.documentElement,key='escapers.appearance.v1.'+html.dataset.preference;
 const valid=x=>themes.some(t=>t[0]===x?.id)&&(!x.custom||/^#[0-9a-f]{6}$/i.test(x.custom))&&typeof x.light==='boolean';
 const initial={id:'gold',light:false,custom:''};
 const read=()=>{try{const x=JSON.parse(localStorage.getItem(key));if(valid(x))return x}catch{}return initial};
 let saved=read(),draft={...saved};
 const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
 const mix=(a,b,t)=>'#'+rgb(a).map((v,i)=>Math.round(v*(1-t)+rgb(b)[i]*t).toString(16).padStart(2,'0')).join('');
 const lum=h=>rgb(h).reduce((s,x,i)=>{const c=x/255;return s+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4)},0);
 const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
 const current=x=>themes.find(t=>t[0]===x.id);
 function paint(x){
  const [id,,base,panel,accent]=current(x),light=x.light;
  const ink=light?'#172033':'#f4f6fa',white='#ffffff',black='#000000';
  let gold=x.custom||accent;
  const surface=light?white:id==='arctic'?'#1c2940':panel;
  const canvas=light?mix('#f1f4f9',gold,.045):id==='arctic'?'#0c1729':base;
  const field=light?mix(white,gold,.035):mix(canvas,black,.15);
  const raised=mix(surface,ink,.065);
  for(let i=0;i<24&&[surface,canvas,raised,mix(surface,gold,.14)].some(bg=>ratio(gold,bg)<4.6);i++)gold=mix(gold,light?black:white,.1);
  const wash=mix(surface,gold,.14),line=mix(surface,ink,.21);
  const values={canvas,surface,ink,line,gold,'gold-text':lum(gold)>.179?black:white,muted:mix(ink,surface,.24),'portal-field':field,'portal-rail':light?white:mix(canvas,black,.24),'portal-gold-wash':wash,raised,edge:mix(surface,gold,.52),ok:light?'#12643a':'#98edbc',bad:light?'#922534':'#ffc1ba','ok-bg':light?'#d7f3e4':'#14372a','bad-bg':light?'#ffe2e2':'#44242b'};
  html.dataset.theme=id;html.dataset.light=String(light);html.style.colorScheme=light?'light':'dark';
  for(const [name,value] of Object.entries(values))html.style.setProperty('--'+name,value);
 }
 paint(saved);
 function init(){
  const dialog=document.querySelector('#appearance-dialog');if(!dialog)return;
  const q=s=>dialog.querySelector(s),color=q('input[type=color]'),light=q('input[type=checkbox]'),note=q('output');
  function preview(){
   paint(draft);color.value=draft.custom||current(draft)[4];light.checked=draft.light;
   for(const b of dialog.querySelectorAll('[data-palette]'))b.setAttribute('aria-pressed',String(b.dataset.palette===draft.id));
   note.textContent=current(draft)[1]+(draft.custom?' · Custom accent':'')+' · '+(draft.light?'Light':'Dark')+' preview';
  }
  for(const b of document.querySelectorAll('[data-appearance]'))b.addEventListener('click',()=>{
   const parent=b.closest('details');if(parent)parent.open=false;
   draft={...saved};preview();dialog.showModal();dialog.scrollTop=0;
  });
  for(const b of dialog.querySelectorAll('[data-palette]'))b.onclick=()=>{draft={id:b.dataset.palette,light:b.dataset.palette==='arctic',custom:''};preview()};
  color.oninput=()=>{draft.custom=color.value;preview()};
  light.onchange=()=>{draft.light=light.checked;preview()};
  q('[data-default]').onclick=()=>{draft={...initial};preview()};
  q('[data-cancel]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>paint(saved));
  q('[data-apply]').onclick=()=>{
   try{localStorage.setItem(key,JSON.stringify(draft))}catch{note.textContent='Cannot save. Allow browser storage and try again.';return}
   saved={...draft};dialog.close();
  };
  window.addEventListener('storage',e=>{if(e.key===key||e.key===null){saved=read();if(!dialog.open)paint(saved)}});
  window.addEventListener('pageshow',()=>{if(!dialog.open){saved=read();paint(saved)}});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
}
const appearanceScript='('+appearanceClient.toString()+')('+JSON.stringify(appearances)+');';
function appearanceDialog(){
 return `<dialog id="appearance-dialog" aria-labelledby="appearance-heading"><h2 id="appearance-heading">Appearance</h2><p>Preview a theme. Save it for your account in this browser.</p>
 <div class="palette-grid">${appearances.map(([id,label,bg,panel,accent])=>`<button type="button" data-palette="${id}" aria-pressed="false"><span style="background:${bg};--sample:${accent};--panel:${panel}"><i></i><i></i></span>${label}</button>`).join('')}</div>
 <div class="palette-options"><label><input type="checkbox"> Light mode</label><label><input type="color" value="#efbd70"> Accent colour</label><button type="button" data-default>Reset to gold</button></div>
 <output aria-live="polite"></output><div class="palette-actions"><button type="button" data-cancel>Cancel</button><button type="button" data-apply>Save appearance</button></div></dialog>`;
}
const appearanceCss=`
#appearance-dialog{width:min(670px,94vw);max-height:90dvh;overflow:auto;color:var(--ink);background:var(--surface);border:1px solid var(--line);border-radius:18px;padding:clamp(15px,3vw,26px);box-shadow:0 20px 90px #0006}
#appearance-dialog::backdrop{background:#03060b88}
#appearance-dialog h2{margin:0;font-size:23px}
#appearance-dialog p,#appearance-dialog output{display:block;color:var(--muted);font-size:14px;margin:8px 0 15px}
.palette-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:9px}
#appearance-dialog button,body.portal button[data-appearance]{margin:0;background:var(--raised);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:10px;font:600 14px system-ui;cursor:pointer}
#appearance-dialog [data-palette]{padding:6px 5px 10px;font-size:13px}
#appearance-dialog button:hover,#appearance-dialog button[aria-pressed=true],body.portal button[data-appearance]:hover{border-color:var(--gold);color:var(--gold)}
#appearance-dialog button[aria-pressed=true]{box-shadow:inset 0 0 0 1px var(--gold);background:var(--portal-gold-wash)}
#appearance-dialog button span{display:grid;gap:6px;padding:10px;border-radius:6px;margin-bottom:8px;height:65px;border:1px solid #80808044}
#appearance-dialog i{background:var(--panel);border-left:4px solid var(--sample);border-radius:4px}
#appearance-dialog i+i{width:54%;background:var(--sample)}
.palette-options,.palette-actions,.palette-options label{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.palette-options{margin:18px 0;justify-content:space-between}
#appearance-dialog .palette-options label{flex-direction:row;display:flex;gap:7px;margin:0;color:var(--ink)}
#appearance-dialog input{width:20px;height:20px;min-height:0;accent-color:var(--gold);margin:0;padding:0}
#appearance-dialog input[type=color]{width:36px;height:30px;cursor:pointer}
.palette-actions{justify-content:flex-end;border-top:1px solid var(--line);padding-top:12px}
#appearance-dialog [data-apply]{background:var(--gold);color:var(--gold-text)}
body.portal .portal-account button[data-appearance]{width:100%;text-align:left}
html[data-theme] body.portal :is(input,select,textarea){accent-color:var(--gold)}
html[data-theme] body.portal :focus-visible{outline:2px solid var(--gold);outline-offset:2px}
html[data-light=true] body.portal :is(input,textarea)::placeholder{color:#586479}
@media(max-width:610px){.palette-grid{grid-template-columns:repeat(2,minmax(0,1fr))}#appearance-dialog button span{height:37px;padding:5px;gap:3px}#appearance-dialog [data-palette]{padding:5px}.palette-actions{position:sticky;bottom:0;background:var(--surface);padding:10px 0}}
`;
// Adapt old hard-coded UI colours in stylesheets. Inline Discord colours stay literal.
function themeStyles(css){
 return css.replace(/([\w-]+)\s*:\s*([^{};]+)/g,(decl,key,value)=>{
  if(key.startsWith('--')||!/(?:color|background|border|outline|fill|stroke|shadow)/.test(key))return decl;
  return decl.replace(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi,(hex,digits)=>{
   if(digits.length===3)digits=digits.replace(/./g,'$&$&');
   const [r,g,b]=digits.match(/../g).map(x=>parseInt(x,16)),level=(r+g+b)/3;
   const text=['color','fill','stroke'].includes(key),edge=/border|outline/.test(key);
   let token;
   if(/shadow/.test(key))return hex;
   if(r>b+13&&g>b+6&&g>r*.6){
    token=text?(level<75?'gold-text':'gold'):edge?'edge':level>130?'gold':'portal-gold-wash';
   }else if(g>r+16&&g>b+5)token=text||edge?'ok':'ok-bg';
   else if(r>g+22&&r>b+12)token=text||edge?'bad':'bad-bg';
   else if(Math.max(r,g,b)-Math.min(r,g,b)<50){
    token=text?(level<68?'gold-text':level>215?'ink':'muted'):edge?'line':level<22?'portal-field':level<38?'surface':level<100?'raised':null;
   }
   return token?'var(--'+token+','+hex+')':hex;
  });
 });
}

function bingoStats({event:e,standings,outcome}){
 const clean=s=>String(s||'').replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/@/g,'＠').replace(/[<>]/g,'').replace(/:\/\//g,':\u200b//');
 const total=e.tiles.length;
 return {
  event:e.id,version:String(e.updated||e.created),
  title:clean(e.title),status:e.status==='closed'?'Final standings':e.rules?.start>Date.now()?'Starting soon':e.rules?.end&&e.rules.end<=Date.now()?'Time up':'Live standings',
  outcome:clean(outcome),time:new Date().toISOString().slice(0,16).replace('T',' ')+' UTC',
  prize:clean(e.rules?.prize),end:e.status==='live'&&e.rules?.end?new Date(e.rules.end).toISOString().slice(0,16).replace('T',' ')+' UTC':'',
  total,teams:standings.map(team=>{
   const row=e.claims[team.index],bonus=team.bonus||0;
   const players=e.teams[team.index].members.map(m=>{
    const drops=e.tiles.flatMap((tile,i)=>{
     const c=row[i];
     if(!c||c.member!==m.id)return [];
     return [{name:clean(tile.name),points:tile.points,at:c.at,source:c.via==='Dink'?'Dink':c.via==='Reviewed'?'Reviewed':'Manual'}];
    });
    return {id:m.id,name:clean(m.rsn||m.name||'Player'),points:drops.reduce((n,d)=>n+d.points,0),items:drops.map(d=>d.name),drops};
   }).sort((a,b)=>b.points-a.points||a.name.localeCompare(b.name));
   return {index:team.index,name:clean(e.teams[team.index].name),points:players.reduce((n,m)=>n+m.points,bonus),bonus,
    completed:players.reduce((n,m)=>n+m.items.length,0),lines:team.lines||0,players};
  })
 };
}
function bingoClient(){
 const root=document.querySelector('.b-wrap');if(!root)return;
 const q=s=>root.querySelector(s);
 const all=sel=>[...root.querySelectorAll(sel)];
 const board=q('[data-live-board]'),tools=q('[data-tools]');
 const dialog=q('[data-stats-dialog]');
 if(dialog){
  const get=name=>dialog.querySelector('[data-stats-'+name+']');
  const preview=get('preview'),copy=get('copy'),box=get('text'),status=get('status');
  let snapshot,parts=[],index=0,serial=0;
  const gallery=get('gallery'),picker=get('picker'),img=get('img'),hint=get('hint');
  let file,revision=0;
  function switchView(view){
   for(const tab of dialog.querySelectorAll('[data-view]')){
    const selected=tab.dataset.view===view;
    tab.setAttribute('aria-pressed',String(selected));get(tab.dataset.view).hidden=!selected;
   }
  }
  for(const tab of dialog.querySelectorAll('[data-view]'))tab.onclick=()=>switchView(tab.dataset.view);
  let files=[],urls=[],current=0,expected=0,archive='',controller;
  function clearImage(){
   revision++;controller?.abort();file=null;files=[];current=expected=0;
   for(const url of urls)URL.revokeObjectURL(url);
   if(archive)URL.revokeObjectURL(archive);
   urls=[];archive='';
   for(const key of ['actions','pager','bundle'])get(key).hidden=true;
   for(const key of ['save','zip'])get(key).removeAttribute('href');
   img.hidden=true;img.removeAttribute('src');
  }
  // PNGs are compressed already. Store each as an uncompressed ZIP entry.
  async function zipImages(images){
   const chunks=[],directory=[];
   let offset=0,size=0;
   const table=Uint32Array.from({length:256},(_,i)=>{
    for(let k=0;k<8;k++)i=(i>>>1)^((i&1)?0xedb88320:0);
    return i;
   });
   for(const image of images){
    const bytes=new Uint8Array(await image.arrayBuffer()),name=new TextEncoder().encode(image.name);
    let crc=-1;
    for(const byte of bytes)crc=(crc>>>8)^table[(crc^byte)&255];
    const local=new DataView(new ArrayBuffer(30)),entry=new DataView(new ArrayBuffer(46));
    local.setUint32(0,0x04034b50,true);local.setUint16(4,20,true);local.setUint16(12,33,true);
    local.setUint32(14,~crc,true);local.setUint32(18,bytes.length,true);local.setUint32(22,bytes.length,true);
    local.setUint16(26,name.length,true);
    entry.setUint32(0,0x02014b50,true);entry.setUint16(4,20,true);
    new Uint8Array(entry.buffer).set(new Uint8Array(local.buffer,4,24),6);
    entry.setUint32(42,offset,true);
    chunks.push(local,name,bytes);directory.push(entry,name);
    offset+=30+name.length+bytes.length;size+=46+name.length;
   }
   const end=new DataView(new ArrayBuffer(22));end.setUint32(0,0x06054b50,true);
   end.setUint16(8,images.length,true);end.setUint16(10,images.length,true);
   end.setUint32(12,size,true);end.setUint32(16,offset,true);
   return new Blob([...chunks,...directory,end],{type:'application/zip'});
  }
  function canSend(list){
   try{return !!(navigator.share&&navigator.canShare?.({files:list}))}catch{return false}
  }
  function showPage(i){
   if(!files[i])return;
   current=i;file=files[i];img.parentElement.scrollTop=0;
   img.src=urls[i];img.hidden=false;
   img.alt=expected===1?'Bingo scores and player drops':i?'Team drops · page '+(i+1):'Bingo overview';
   get('save').href=urls[i];get('save').download=file.name;
   get('pager').hidden=expected===1;
   get('back').disabled=i===0;get('forward').disabled=i+1>=files.length;
   get('position').textContent=(i?'Team drops':'Overview')+' · '+(i+1)+' / '+expected;
   get('send').hidden=!canSend([file]);
   get('send').textContent=expected===1?'Share image':i?'Share page':'Share overview';
   get('png').hidden=!(window.ClipboardItem&&navigator.clipboard?.write);
   get('png').textContent=expected===1?'Copy image':'Copy';
   get('actions').hidden=false;
  }
  get('back').onclick=()=>showPage(current-1);
  get('forward').onclick=()=>showPage(current+1);
  async function renderCard(){
   clearImage();
   if(!snapshot||!dialog.open||!picker.value)return;
   const n=revision,base='bingo-'+board.dataset.event.slice(-6);
   const path='/bingo?event='+board.dataset.event+'&version='+snapshot.version+'&dropImage='+picker.value+(get('theme').value?'&theme='+get('theme').value:'')+(get('labels').checked?'&names=1':'');
   controller=new AbortController();
   hint.textContent='Loading confirmed drops…';
   expected=1;
   try{
    for(let i=0;i<expected;i++){
     if(i)hint.textContent='Preparing image '+(i+1)+' of '+expected+'…';
     const res=await fetch(path+(i?'&sheet='+i:''),{cache:'no-store',signal:controller.signal});
     if(n!==revision)return;
     const total=Number(res.headers?.get('X-Bingo-Pages')||1);
     if(!res.ok||!Number.isInteger(total)||total<1||total>101||(i&&total!==expected))throw Error();
     expected=total;
     const blob=await res.blob();
     if(n!==revision)return;
     if(blob.type!=='image/png')throw Error();
     files.push(new File([blob],base+'-'+String(i+1).padStart(2,'0')+(i||total===1?'-drops':'-overview')+'.png',{type:'image/png'}));
     urls.push(URL.createObjectURL(blob));
     if(!i)showPage(0);
     else get('forward').disabled=current+1>=files.length;
    }
    hint.textContent='';
   }catch{
    if(n===revision){
     clearImage();hint.textContent='Could not load the full set. Refresh scores and try again.';
    }
    return;
   }
   if(expected===1)return;
   get('shareall').hidden=!canSend(files);
   get('shareall').textContent='Share all ('+expected+')';
   get('bundle').hidden=false;get('zip').hidden=true;
   try{
    const zip=await zipImages(files);
    if(n!==revision)return;
    archive=URL.createObjectURL(zip);get('zip').href=archive;get('zip').download=base+'.zip';get('zip').hidden=false;
   }catch{if(n===revision)hint.textContent='Save each page as a PNG.'}
  }
  const theme=get('theme');
  try{theme.value=localStorage.getItem('bingoRivalsTheme')||'';if(theme.selectedIndex<0)theme.value=''}catch{}
  theme.onchange=()=>{try{localStorage.setItem('bingoRivalsTheme',theme.value)}catch{}return renderCard()};
  picker.onchange=get('labels').onchange=renderCard;
  dialog.onclose=()=>{serial++;switchView('gallery');clearImage()};
  async function sendPages(list){
   const n=revision;
   try{await navigator.share({files:list})}catch(err){
    if(n===revision&&err.name!=='AbortError')hint.textContent=list.length>1?'Try sharing one page at a time.':'Save the PNG and attach it in Discord.';
   }
  }
  get('send').onclick=()=>sendPages([file]);
  get('shareall').onclick=()=>sendPages(files);
  get('png').onclick=async()=>{try{await navigator.clipboard.write([new ClipboardItem({'image/png':file})]);hint.textContent='Image copied. Paste it into Discord.'}catch{hint.textContent='Save the PNG and attach it in Discord.'}};
  function audit(){
   get('scope').textContent=snapshot.title+' · Board '+snapshot.event.slice(-6);
   const previous=picker.value;
   const records=get('records');records.replaceChildren();picker.replaceChildren();
   picker.add(new Option('All teams','all'));
   for(const team of snapshot.teams){
    if(team.completed)picker.add(new Option(team.name+' · '+team.completed,String(team.index)));
    for(const m of team.players){
     const title=document.createElement('strong');
     title.textContent=team.name+' · '+m.name+' · '+m.items.length+' confirmed';
     records.append(title);
     if(m.items.length)picker.add(new Option(team.name+' / '+m.name,String(team.index)+'&player='+encodeURIComponent(m.id)));
     for(const d of m.drops||[]){
      const row=document.createElement('p');
      row.textContent=d.name+' · '+d.source+(d.at?' · '+new Date(d.at).toLocaleString():'');
      records.append(row);
     }
    }
   }
   if([...picker.options].some(o=>o.value===previous))picker.value=previous;
   return renderCard();
  }

  const markdown=text=>text.replace(/([\\*_~|\x60[\]()#])/g,'\\$1');
  function show(){
   box.hidden=true;preview.hidden=false;preview.replaceChildren();
   const lines=parts[index],multi=parts.length>1;
   const suffix=multi?' · '+(index+1)+'/'+parts.length:'';
   box.value=lines.map(({text,style},i)=>{
    const label=text+(i===0?suffix:'');
    const line=document.createElement(style==='bold'?'strong':style==='meter'?'code':'span');
    line.textContent=label;
    if(style==='meter')line.style.cssText='color:#8ce6bc;background:#181b22;padding:2px 5px;border-radius:4px;font-size:.9em';
    preview.append(line,'\n');
    if(style==='meter')return '`'+label+'`';
    return style==='bold'?'**'+markdown(label)+'**':markdown(label);
   }).join('\n');
   preview.parentElement.scrollTop=0;
   status.textContent=multi?'Copy each part in order. '+(index+1)+' of '+parts.length:'Ready to paste into Discord';
   copy.disabled=false;copy.textContent=multi?'Copy text '+(index+1):'Copy text only';
   get('prev').hidden=index===0;get('next').hidden=index===parts.length-1;
  }
  function build(){
   if(!snapshot)return;
   const s=snapshot,header={text:'🏆 '+s.title,style:'bold'};
   const length=line=>markdown(line.text).length+5;
   const start=length(header)+25;
   let lines=[header],size=start;
   parts=[];index=0;
   function add(text,style='',context=''){
    const line={text,style},cost=length(line);
    if(size+cost>1950){
     parts.push(lines);lines=[header];size=start;
     if(context)add(context+' · continued','bold');
     if(!text)return;
    }
    lines.push(line);size+=cost;
   }
   const progress=s.teams.reduce((n,t)=>n+t.completed,0);
   const count=s.teams.reduce((n,t)=>n+t.players.length,0);
   const totals=get('players').checked,items=get('items').checked;
   const compact=totals&&!items&&count<=5;
   const plural=(n,word)=>n+' '+word+(n===1?'':'s');
   const points=n=>plural(n,'pt');
   add((s.status==='Live standings'?'Live':s.status)+' · '+plural(progress,'drop')+' · '+s.time.slice(-9));
   if(s.outcome)add(s.outcome,'bold');
   function player(m,team){
    const score=plural(m.items.length,'drop')+(m.points!==m.items.length?' · '+points(m.points):'');
    add('• '+m.name+' · '+score,items?'bold':'',team);
    if(items)for(const item of m.items)add('   › '+item,'',team+' / '+m.name);
   }
   s.teams.forEach((t,i)=>{
    const rank=s.teams.findIndex(x=>x.points===t.points&&x.completed===t.completed);
    const medal=['🥇','🥈','🥉','4️⃣'][rank]||'•';
    const pct=Math.round(t.completed*100/s.total);
    const bars=t.completed===s.total?10:Math.min(9,Math.round(t.completed*10/s.total));
    add('');
    add(medal+' '+t.name+' · '+points(t.points),'bold');
    add('█'.repeat(bars)+'░'.repeat(10-bars)+' '+pct+'% · '+t.completed+'/'+s.total,'meter');
    if(t.bonus)add('+'+points(t.bonus)+' bonus');
    if(compact)for(const m of t.players)player(m,t.name);
   });
   if(s.end)add('⏳ Ends '+s.end);
   if(s.prize)add('🎁 '+s.prize);
   if(items||totals&&!compact){
    for(const t of s.teams){
     add('');
     add(t.name+' · '+plural(t.lines,'line'),'bold');
     if(items||totals&&!compact){
      if(!t.players.length)add('No players assigned');
      for(const m of t.players)player(m,t.name);
     }
    }
   }
   parts.push(lines);show();
  }
  async function refresh(){
   const ticket=++serial;
   clearImage();get('records').replaceChildren();get('scope').textContent='';
   hint.textContent='';snapshot=null;parts=[];copy.disabled=true;box.hidden=true;box.value='';preview.textContent='';
   get('prev').hidden=get('next').hidden=true;status.textContent='Checking current scores…';get('scope').textContent='Checking current scores…';
   try{
    const r=await fetch('/bingo?event='+board.dataset.event+'&stats=1',{cache:'no-store'});
    if(!r.ok)throw Error();
    const data=await r.json();
    if(ticket!==serial)return;
    if(data.event!==board.dataset.event)throw Error();
    snapshot=data;build();await audit();
   }catch{if(ticket===serial)get('scope').textContent=status.textContent='Could not load scores. Refresh or sign in again.'}
  }
  q('[data-stats-open]').onclick=()=>{switchView('gallery');dialog.showModal();return refresh()};
  get('close').onclick=()=>dialog.close();
  get('refresh').onclick=refresh;

  get('items').onchange=()=>{if(get('items').checked)get('players').checked=true;build()};
  get('players').onchange=()=>{if(!get('players').checked)get('items').checked=false;build()};
  get('prev').onclick=()=>{index--;show()};
  get('next').onclick=()=>{index++;show()};
  copy.onclick=async()=>{
   const value=box.value;
   try{await navigator.clipboard.writeText(value);if(box.value===value)status.textContent='Copied ✓ Paste into Discord.'}
   catch{if(box.value!==value)return;box.hidden=false;box.focus();box.select();status.textContent='Select Copy on your device.'}
  };
 }
 const copyMessage=q('[data-copy-message]'),announcement=q('[data-invite-message]');
 if(copyMessage&&announcement){
  copyMessage.hidden=false;
  copyMessage.onclick=async()=>{
   try{
    await navigator.clipboard.writeText(announcement.value);
    copyMessage.textContent='Message copied ✓';
   }catch{
    announcement.closest('details').open=true;
    announcement.focus();announcement.select();
    copyMessage.textContent='Select Copy on your device';
   }
  };
 }
 if(q('[data-copy]')){
  const btn=q('[data-copy]'),link=q('input[name=share]');btn.hidden=false;
  btn.onclick=async()=>{try{await navigator.clipboard.writeText(link.value);btn.textContent='Link copied ✓'}catch{const group=link.closest('details');if(group)group.open=true;link.select();btn.textContent='Select Copy on your device'}};
 }
 if(tools){
  tools.hidden=false;
  const grid=q('.b-grid'),search=q('[data-find]'),filter=q('[data-show]'),layout=q('[data-layout]'),tiles=all('.b-grid .b-tile');
  const pref='escapers.bingo.view.'+document.documentElement.dataset.preference;
  let view=window.matchMedia?.('(max-width:650px)').matches?'list':'grid';
  try{view=localStorage.getItem(pref)||view}catch{}
  const render=()=>{
   const term=search.value.toLowerCase().trim();
   const list=view==='list'||term!==''||filter?.value&&filter.value!=='all';
   grid.classList.toggle('list',!!list);
   layout.textContent=list?'Grid view':'List view';
   let count=0;
   for(const tile of tiles){
    const state=filter?.value||'all';
    tile.hidden=!(state==='all'||tile.dataset.state===state||state==='mine'&&tile.hasAttribute('data-mine'))||!tile.dataset.search.toLowerCase().includes(term);
    if(!tile.hidden)count++;
   }
   q('[data-none]').hidden=!!count;
  };
  search.oninput=render;if(filter)filter.onchange=render;
  layout.onclick=()=>{
   view=grid.classList.contains('list')?'grid':'list';search.value='';if(filter)filter.value='all';
   try{localStorage.setItem(pref,view)}catch{}render();
  };
  q('[data-clear]').onclick=()=>{search.value='';if(filter)filter.value='all';render();search.focus()};
  render();
 }
 let observer;
 if(board){
  const tabs=q('.b-view-tabs'),sides=all('.b-side'),buttons=all('.b-view-tabs button');
  const display=(panel,open)=>{
   panel.open=open;
   buttons.find(btn=>btn.getAttribute('aria-controls')===panel.id).setAttribute('aria-expanded',String(open));
  };
  for(const btn of buttons)btn.onclick=()=>{
   const active=btn.getAttribute('aria-controls');
   for(const side of sides)display(side,side.id===active&&!side.open);
  };
  let compact;
  const resize=()=>{
   const narrow=root.clientWidth<=960;
   if(narrow===compact)return;
   compact=narrow;tabs.hidden=!narrow;board.toggleAttribute('data-compact',narrow);
   for(const side of sides)display(side,!narrow);
  };
  resize();
  if(window.ResizeObserver){observer=new ResizeObserver(()=>requestAnimationFrame(resize));observer.observe(root)}
 }
 for(const img of all('.b-tile img,.b-activity img')){
  img.onerror=()=>{img.style.visibility='hidden'};
  if(img.complete&&!img.naturalWidth)img.onerror();
 }
 const dirty=new Set();
 for(const form of all('form[method=post]')){
  const action=form.elements.namedItem('action')?.value;
  if(['bingo-access','bingo-rules','bingo-team','bingo-tile','bingo-assign','bingo-configure','bingo-teams','bingo-title'].includes(action)){
   form.addEventListener('input',()=>dirty.add(form));
   form.addEventListener('change',()=>dirty.add(form));
  }
 }
 root.addEventListener('submit',e=>{
  const f=e.target;
  if([...dirty].some(x=>x!==f)){e.preventDefault();e.stopImmediatePropagation();const first=[...dirty].find(x=>x!==f);for(let parent=first;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
   if(confirm('There are unsaved changes in another section. Continue and discard those changes?')){dirty.clear();f.requestSubmit()}else first.scrollIntoView({block:'center'});return}
  const act=f.elements.namedItem('action')?.value;
  if(act==='bingo-configure'&&!confirm('Replace every tile in this draft with a new random board?')){e.preventDefault();e.stopImmediatePropagation();return}
  dirty.clear();
 },true);
 root.addEventListener('click',e=>{if(e.target.closest('a[href]')&&dirty.size&&!confirm('Leave without saving your changes?'))e.preventDefault()});
 if(q('[data-board-link]'))q('[data-board-link]').onclick=()=>{q('[data-board-link]').closest('details').open=true};
 const roster=q('select[name=member]'),memberSearch=q('input[name=q]');
 if(roster&&memberSearch&&q('[data-local-roster]')){
  const options=[...roster.options],info=q('[data-local-roster]');
  memberSearch.form.querySelector('button').hidden=true;
  memberSearch.form.onsubmit=event=>{event.preventDefault();roster.focus()};
  memberSearch.addEventListener('input',()=>{
   const term=memberSearch.value.trim().toLowerCase();
   const matches=options.slice(1).filter(o=>o.text.toLowerCase().includes(term)||o.value===term);
   roster.replaceChildren(options[0],...matches);roster.value=matches.length===1?matches[0].value:'';
   info.textContent=matches.length===1?'1 match selected':matches.length+' matches';
  });
 }
 const clocks=[];
 for(const el of root.querySelectorAll('[data-bingo-time]')){
  const ms=Number(el.dataset.bingoTime),label=el.textContent.split(' · ')[0];
  const tick=()=>{
   const n=Math.ceil((ms-Date.now())/1000);
   el.textContent=label+' · '+new Date(ms).toLocaleString()+' · '+(n>0?Math.floor(n/86400)+'d '+Math.floor(n/3600)%24+'h '+Math.floor(n/60)%60+'m '+n%60+'s':'Refresh board');
  };tick();clocks.push(setInterval(tick,1000));
 }
 const swap=q('[data-swap] form');
 if(swap){
  const cells=[...root.querySelectorAll('.b-grid .b-tile')];
  let start=null;
  for(const [i,c] of cells.entries()){
   c.draggable=true;
   c.ondragstart=ev=>{start=i;ev.dataTransfer.setData('text/plain',String(i))};
   c.ondragover=ev=>{if(start!=null)ev.preventDefault()};
   c.ondragend=()=>{start=null};
   c.ondrop=ev=>{
    ev.preventDefault();if(start==null||start===i)return;
    swap.elements.from.value=start;swap.elements.to.value=i;swap.requestSubmit();
   };
  }
 }
 const filter=q('[data-item-search]');
 if(filter){
  const select=q('select[name=item]'),items=[...select.options];
  filter.oninput=()=>{
   const matches=items.filter(o=>o.text.toLowerCase().includes(filter.value.trim().toLowerCase()));
   select.replaceChildren(...matches);select.closest('form').querySelector('button').disabled=!matches.length;
  };
 }
 const custom=q('[data-custom-item]');
 if(custom){
  const field=custom.querySelector('[name=item]'),source=custom.querySelector('[name=source]'),list=custom.querySelector('datalist');
  let timer,controller;
  field.oninput=()=>{
   clearTimeout(timer);controller?.abort();list.replaceChildren();const v=field.value.trim();
   if(v.length<3)return;
   timer=setTimeout(async()=>{
    controller=new AbortController();
    try{
     const r=await fetch('/bingo?lookup='+encodeURIComponent(v),{signal:controller.signal});
     const items=await r.json();if(field.value.trim()===v)for(const name of items)list.append(new Option(name,name));
    }catch{}
   },450);
  };
 }
 for(const form of root.querySelectorAll('[data-proof-form]')){
  const file=form.querySelector('input[type=file]'),photo=form.elements.photo,note=form.querySelector('small'),submit=form.querySelector('button');
  file.onchange=async()=>{
   const image=file.files[0];submit.disabled=true;photo.value='';
   if(!image||image.size>12582912){note.textContent='Choose a screenshot up to 12 MB.';return}
   note.textContent='Preparing screenshot…';
   try{
    const bitmap=await createImageBitmap(image),canvas=document.createElement('canvas');
    for(const width of [1440,1080,800,600]){
     const scale=Math.min(1,width/Math.max(bitmap.width,bitmap.height));
     canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
     canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
     const jpeg=canvas.toDataURL('image/jpeg',.72).split(',')[1];
     if(jpeg.length<119900){if(file.files[0]===image)photo.value=jpeg;break}
    }
    bitmap.close();if(!photo.value)throw Error();
    note.textContent='Ready for admin review. Only submit the game screenshot.';submit.disabled=false;
   }catch{note.textContent='Try a smaller PNG or JPEG screenshot.'}
  };
 }
 const auto=q('[data-bingo-refresh]');
 if(auto){
  let busy=false,reading=false,epoch=0;
  const tell=text=>{const note=q('[data-bingo-message]');note.textContent=text;note.className='b-feedback';board.prepend(note)};
  const load=async(form=null)=>{
   if(busy){if(form)tell('Please wait for the board to finish updating, then try again.');return}
   if(!form&&(dialog?.open||reading||document.hidden||q('input[type=file]')||q('[data-show]')===document.activeElement))return;
   if(form){busy=true;epoch++}else reading=true;
   const ticket=epoch;
   const data=form?new URLSearchParams(new FormData(form)):null;
   const tile=form?.closest('[data-state]'),offset=tile?.getBoundingClientRect().top;
   const button=form?.querySelector('button'),label=button?.querySelector('small:last-child')||button,original=label?.textContent;
   if(form){
    form.setAttribute('aria-busy','true');button.disabled=true;
    label.textContent=data.get('action')==='bingo-undo'?'Removing…':'Saving…';
   }
   try{
    const r=await fetch(form?'/bingo':location.href,form?{method:'POST',headers:{'X-Bingo-Inline':'1'},body:data}:{cache:'no-store'});
    const html=await r.text();
    if(ticket!==epoch||!root.isConnected)return;
    const next=new DOMParser().parseFromString(html,'text/html'),updated=next.querySelector('[data-live-board]');
    if(!updated||!r.ok||updated.dataset.event!==board.dataset.event)throw Error();
    if(!form&&updated.dataset.version===board.dataset.version){auto.textContent='Checked at '+new Date().toLocaleTimeString();return}
    if(!form&&(dialog?.open||q('input[type=file]')||q('[data-show]')===document.activeElement))return;
    const nextRoot=updated.closest('.b-wrap');
    const find=q('[data-find]').value,filter=q('[data-show]').value;
    const cursor=!form&&q('[data-find]')===document.activeElement?[q('[data-find]').selectionStart,q('[data-find]').selectionEnd]:null;
    const panels=all('.b-side,#rules').map(el=>[el.id,el.open,el.scrollTop]);
    const newsY=q('.b-news').scrollTop;
    observer?.disconnect();
    clearInterval(timer);for(const clock of clocks)clearInterval(clock);
    root.replaceWith(nextRoot);
    if(form)history.replaceState(null,'','/bingo?event='+board.dataset.event);
    bingoClient();
    for(const [id,open,y] of panels){
     const panel=nextRoot.querySelector('#'+id);panel.open=open;panel.scrollTop=y;
     nextRoot.querySelector('[aria-controls="'+id+'"]')?.setAttribute('aria-expanded',String(open));
    }
    nextRoot.querySelector('.b-news').scrollTop=newsY;
    const search=nextRoot.querySelector('[data-find]'),select=nextRoot.querySelector('[data-show]');
    search.value=find;select.value=filter;search.dispatchEvent(new Event('input'));
    if(cursor){search.focus({preventScroll:true});search.setSelectionRange(...cursor)}
    const feedback=nextRoot.querySelector('.b-feedback');
    if(tile){
     const updatedTile=nextRoot.querySelector('[data-pos="'+tile.dataset.pos+'"]');
     if(updatedTile&&!updatedTile.hidden){
      if(feedback)updatedTile.after(feedback);
      if(feedback){feedback.classList.add('b-toast');setTimeout(()=>feedback.remove(),4500)}
      window.scrollBy(0,updatedTile.getBoundingClientRect().top-offset);
      updatedTile.querySelector('button')?.focus({preventScroll:true});
     }else nextRoot.scrollIntoView({block:'start'});
    }else if(form)nextRoot.scrollIntoView({block:'start'});
   }catch{
    if(form){tell('Could not confirm the change. Refresh the board before trying again.');root.scrollIntoView({block:'start'})}
    else if(ticket===epoch)auto.textContent='Refresh unavailable · try again';
   }finally{
    if(form){
     busy=false;form.removeAttribute('aria-busy');button.disabled=false;label.textContent=original;
    }else reading=false;
   }
  };
  root.addEventListener('submit',ev=>{
   if(!['bingo-claim','bingo-undo','bingo-join'].includes(ev.target.elements.namedItem('action')?.value))return;
   ev.preventDefault();ev.stopImmediatePropagation();if(ev.target.hasAttribute('data-winning')&&!confirm('This drop wins the event and closes the board. Confirm your drop?'))return;load(ev.target);
  },true);
  auto.onclick=()=>{if(q('input[type=file]')){auto.textContent='Finish your upload first';return}load()};
  const timer=setInterval(()=>load(),30000);
 }

}

const portalAssetVersions={'/bingo-tools.js':'bingo14',"/appearance.js":"f44bf601c85906b366c2","/portal.css":"f44bf601c85906b366c2","/portal-controls.js":"c9a9c147796dc8a6afb9","/portal-nav.js":"e84bf3e7328218cc9c61"};
const portalAssetUrl=path=>path+'?v='+portalAssetVersions[path];
function servePortalAsset(req,res,url){
 const path=url.pathname;if(!Object.hasOwn(portalAssetVersions,path))return false;
 const version=portalAssetVersions[path],etag='"'+version+'"';
 const body=path==='/bingo-tools.js'?'('+bingoClient.toString()+')()':path==='/appearance.js'?appearanceScript:path==='/portal.css'?themeStyles([portalCss,portalSidebarCss,portalControlsCss,portalDesignCss].map(s=>s.replace(/^<style>/,'').replace(/<\/style>$/,'')).join('\n'))+appearanceCss:path==='/portal-nav.js'?portalMenuScript:portalControlsScript;
 const headers={'Content-Type':path==='/portal.css'?'text/css; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':url.searchParams.get('v')===version?'public, max-age=31536000, immutable':'no-cache',ETag:etag};
 if(req.headers['if-none-match']===etag){res.writeHead(304,headers);res.end();return true}
 res.writeHead(200,headers);res.end(body);return true;
}

const portalPageHelp={...{"/pvm-hub": "Open Raid teams for roles or PvM mentors for lessons. Boss records are entered by players.", "/skilling-hub": "Open the Player Hub to check progress, then use the calculator to plan a level.", "/gaming-hub": "Choose Looking for group for a short session, or Game nights to plan ahead.", "/reward-shop": "Spend clan coins on permanent dashboard badges. Use the member dashboard to return to your other enabled tools.", "/player-hub": "See skills, XP to 99 and boss kills for your approved RuneScape name. Use the Feature library to pause or enable this tool.", "/pvm-planner": "Roll a boss, check dry odds or plan a daily or weekly challenge. Use the Feature library to pause or enable this tool.", "/raid-teams": "Choose a raid and reserve a role. The organiser runs the team. Use the member dashboard to return to your other enabled tools.", "/pvm-mentors": "Offer a lesson or sign up as a learner. Use the member dashboard to return to your other enabled tools.", "/boss-records": "Compare personal best times by boss in seconds. Only staff can create entries. Members enter their own scores.", "/kill-counts": "Compare recorded boss kills by encounter. Only staff can create entries. Members enter their own scores.", "/collection-race": "Compete for the most new slots before the deadline. Only staff can create entries. Members enter their own scores.", "/skill-planner": "Plan levels, supplies, cost, profit and time or roll a skill. Use the Feature library to pause or enable this tool.", "/skill-races": "Race for the most XP gained in a skill. Only staff can create entries. Members enter their own scores.", "/personal-goals": "Track private goals and update progress at your own pace. Use the member dashboard to return to your other enabled tools.", "/gaming-groups": "Find players by game, platform and start time. Use the member dashboard to return to your other enabled tools.", "/game-nights": "Plan a game night and reserve a place. Use the member dashboard to return to your other enabled tools.", "/game-votes": "Suggest games and upvote your favourites. Use the member dashboard to return to your other enabled tools.", "/gaming-profiles": "Share a gaming handle, games and availability with members. Use the member dashboard to return to your other enabled tools.", "/tournaments": "Draw teams and run a single-elimination bracket. Use the Feature library to pause or enable this tool.", "/gaming-challenges": "Compete for the highest score in any game. Only staff can create entries. Members enter their own scores.", "/game-releases": "Share upcoming releases with the server. Dates are entered by staff. Use the member dashboard to return to your other enabled tools.", "/game-news": "Read updates curated by server staff. Use the member dashboard to return to your other enabled tools.", "/reputation": "Thank members for their help by endorsing their profile. Use the member dashboard to return to your other enabled tools.", "/daily-trivia": "Try the daily quiz or practise with another question. Use the Feature library to pause or enable this tool."},"/discord-editor":"Select a name to edit or move it. Save to draft, review the changes, then publish. Create adds one live item immediately. More tools contains backups and permission previews.",...{"/bossing-groups":"Create a group with a date and available places. Members reserve or leave their own place; organisers and administrators close groups.","/event-signups":"Administrators create dated events. Members reserve or release places. Dates are entered in UTC and shown in UK time.","/loot-split":"Enter total loot, shared costs and the number of players. The calculator shows each whole-GP share and the remainder.","/clan-goals":"Administrators set a target and enter verified progress manually. No in-game XP is estimated.","/clan-challenges":"Administrators create dated challenges; members join or leave. A signup does not prove completion.","/suggestions":"Create an idea, vote once or remove your vote. The author or administrator may close an entry.","/hall-of-fame":"Administrators curate exceptional achievements and drops. Recorded entries are retained when closed.","/personal-reminders":"Create a private reminder in UTC. The bot attempts a Discord DM at or after the selected time. Cancel queued reminders here.","/member-dashboard":"Review your own linked name, recorded Discord XP, approved-source loot and sign-ups. Link a name under My profile.","/clan-achievements":"View badges derived from recorded loot, Discord XP and sign-ups. They are not live OSRS achievement records.","/monthly-recap":"View current UTC month recorded drops and known GP totals. This is not an automatic Discord report.","/feature-presets":"Preview recommended features and review their individual switches in the Feature library. Existing settings are not overwritten."},"/clan-hub":"Start with member profiles or Check player. Recruitment manages joining; analytics shows recorded clan and Discord activity.","/member-profiles":"Search a username or choose a filter, then open the member to review their link. The owner can enable profiles and set promotion requirements. Approval is not proof of account ownership.","/osrs-activity":"Choose a clan player from the WOM list, then select Check player. Change the gains period to see recorded progression. Unknown means data is missing or stale, not that someone is inactive.","/recruitment":"Set the Guest, Verified, Clanmember and Recruit roles first. Choose channels, save, then publish the panels. Open a pending application to review it. Role changes require confirmation.","/clan-analytics":"Review recorded loot, recruitment and Discord activity. These statistics do not measure hours played in OSRS.","/events-hub":"Open Bingo for boards, the calendar for upcoming recorded events, or SOTW / BOTW for competition posting.","/bingo":"Create a draft, choose teams, generate or edit tiles, then review and send. A draft is not live. Members can submit claims on live boards they are permitted to use.","/event-calendar":"Browse recorded upcoming competitions, giveaways and scheduled messages. Open the original tool to edit an event.","/clan-events":"Set the update interval and save. Use Discord /admin to link a Wise Old Man group or change competition channels.","/giveaways":"Check recorded giveaways here. Create, cancel or redraw using Discord /admin or the giveaway controls in Discord.","/loot-tracker":"Only drops recorded by approved sources count here. Open Bot settings to choose the tracking mode. Source approvals are in Discord /admin.","/member-insights":"This is a loot leaderboard, not the clan roster. Use OSRS player activity to check any member of the linked WOM clan.","/weekly-reports":"Enable the schedule, choose a weekday and UK time, then save. The Discord admin menu provides previews and manual publishing.","/discord-hub":"Choose Members, Roles or Channels to find what you want. Owner-only server controls provide additional live management actions.","/discord-members":"Search a name and open the member to see available actions. Protected members cannot be edited through the website.","/discord-roles":"Find a role and open its settings. Protected or managed roles cannot be edited. Higher-risk permission changes require explicit confirmation.","/discord-channels":"Search a channel and open its available settings. Changes affect Discord; channel deletion and access overrides remain in Discord.","/discord-controls":"Choose the action, select the relevant member, role or channel, review the fields, then submit. Changes affect Discord immediately when accepted.","/community-hub":"Choose messages, tickets, community rewards, voice tools or server statistics. Enable only the features you want to use.","/announcements":"Open the message, poll or scheduled message form. Choose the destination, review the preview where available, and explicitly submit.","/support-tickets":"Set the panel channel and ticket category, save, then publish the panel. Closing a ticket makes it read-only rather than deleting it.","/community-tools":"Enable the optional levels, birthdays or coin features individually, then save. Disabled features keep their existing records.","/voice-tools":"Choose a voice lobby and enable temporary rooms. Voice time tracking is a separate option. No audio is recorded.","/server-statistics":"View recorded server activity and invite statistics. Invite attribution can be uncertain.","/automation-hub":"Choose welcome messages, automatic roles, rules or moderation. Test settings in an appropriate channel before relying on them.","/automation":"Open one feature at a time. Enable it, choose the channel or role, edit any template, then save. Existing settings are retained when turned off.","/automation-rules":"Choose a trigger, destination and message, review the rule and save. Start with a test channel.","/moderation-tools":"Review the current safety settings, warning thresholds and raid alerts. Stronger moderation changes require confirmation.","/discord-moderation":"Search members and review their status. Only authorised actions are available; timeouts, kicks and bans require typed confirmation.","/administration-hub":"Use Feature library to find switches and settings, and Setup assistant to review missing configuration. Staff access is managed separately.","/feature-status":"Search by feature name, category or saved status. Use available switches for quick changes, or open Settings to configure a feature.","/setup-assistant":"Resolve Action needed items first. Optional disabled features do not have to be enabled. Test the features you choose.","/settings":"Observe records approved loot without replacing original posts. Replace may remove approved original posts after successful replacement; choose carefully.","/bot-managers":"Choose an administrator, check their Discord username and confirm access. Remove access here to cancel a grant permanently. Losing Administrator permission suspends access until that permission returns.","/staff-permissions":"Expand a permission group, choose its role, and save with confirmation. Existing administrator restrictions still apply except for the explicitly delegated staff workspace.","/maintenance-hub":"Open notifications for current checks, diagnostics for problems, and the owner-only backup or update tools when needed.","/notifications":"Review errors, warnings and unverified checks. Select Open to go to the related tool. Unknown does not mean a service is definitely broken.","/system-health":"Check Discord gateway status and process metrics. Host automatic restart is not verified here.","/diagnostics":"Review recorded problems and copy the sanitized diagnostics if you need troubleshooting help.","/feature-tests":"Preview examples before publishing a labelled test message to a selected channel. Tests do not perform actual recruitment or verification.","/backups":"Create or download a backup, and validate a selected file before offline recovery. This page does not overwrite the live database.","/audit-log":"Read recorded administration actions. This page does not change or delete records.","/website-updates":"Review component versions and choose the available update action. Use Update Everything for the coordinated update; avoid repeated clicks.","/my-profile":"Link your own RuneScape username, then wait for staff approval. You can change or remove your link.","/staff-workspace":"Review the delegated event and report schedules. Your assigned role controls what you can change."};
function portalHelp(ctx,status){if(status!==200||!ctx?.path)return '';const path=ctx.path.startsWith('/bingo/')?'/bingo':ctx.path;const message=portalPageHelp[path];return message?'<details class="portal-page-help"><summary>How to use this page</summary><p>'+esc(message)+'</p></details>':'';}
function page(res, content, status=200) {
  res.writeHead(status, {'Content-Type':'text/html; charset=utf-8'});
  const themed=!!res.portal;
  if(themed)content=content.replace(/<style>([\s\S]*?)<\/style>/g,(_,css)=>'<style>'+themeStyles(css)+'</style>');
  res.end(`<!doctype html><html lang="en" data-preference="${esc(res.preference||'local')}">
  <head><meta charset="utf-8">
  ${themed?'<script src="'+portalAssetUrl('/appearance.js')+'"></script>':''}
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${esc(portalPageTitle(res.portal))}</title>
  <style>
  *{box-sizing:border-box}
  body{margin:0;background:var(--canvas,#0d0e12);color:var(--ink,#eee);font:16px system-ui,sans-serif}
  header{padding:24px;border-bottom:1px solid #292b33;color:#dfb96f;font-weight:bold;letter-spacing:3px}
  main{max-width:1100px;margin:auto;padding:30px 20px}
  h1{font-size:30px;margin-bottom:8px}
  p{color:#a1a5b3;line-height:1.6}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-top:28px}
  .clan-events{margin:20px 0}
  table{width:100%;border-collapse:collapse;font-size:.95rem}
  th,td{text-align:left;border-bottom:1px solid #292c35;padding:.45rem .25rem;overflow-wrap:anywhere}
  progress{width:100%;accent-color:#dfb96f}
  button:disabled{opacity:.55;cursor:wait}
  li[data-active]{color:#dfb96f;font-weight:bold}
  .card{background:#181a21;border:1px solid #292c35;border-radius:16px;padding:22px}
  a,button{display:inline-block;border:0;border-radius:10px;background:#5865f2;color:white;padding:14px 22px;text-decoration:none;font-weight:bold;cursor:pointer}
  small{color:#dfb96f}
  footer{margin-top:35px;color:#818592;font-size:13px}
  </style></head>
  <body class="portal${res.portal?.admin?' has-sidebar':''}"><a class="portal-skip" href="#portal-main">Skip to content</a>${portalHeader(res.portal)}${portalSidebar(res.portal)}${portalMemberNav(res.portal)}
  <main id="portal-main" tabindex="-1">${['/discord-editor','/bingo'].includes(res.portal?.path)?'':portalModeBar(res.portal,status)+portalHelp(res.portal,status)}${res.portal?.path==='/settings'?'<button type="button" data-appearance>Appearance</button>':''}${content}<footer>Escapers · Clan management</footer></main>${themed?appearanceDialog():''}${portalMobileNav(res.portal)}<link rel="stylesheet" href="${portalAssetUrl('/portal.css')}">${res.portal?.admin?'<script src="'+portalAssetUrl('/portal-nav.js')+'" defer></script><script src="'+portalAssetUrl('/portal-controls.js')+'" defer></script>':['/my-profile','/staff-workspace'].includes(res.portal?.path)?'<script src="'+portalAssetUrl('/portal-controls.js')+'" defer></script>':''}
  </body></html>`);
}

function activityReturnQuery(raw){
 if(typeof raw!=='string'||raw.length>700)return '';
 const p=new URLSearchParams(raw),out=new URLSearchParams();
 const period=p.get('period'),filter=p.get('filter'),q=p.get('q'),page=p.get('page'),player=p.get('player');
 if(/^\d{1,12}$/.test(player||'')&&Number(player)>0)out.set('player',player);
 if(['7','14','30'].includes(period))out.set('period',period);
 if(['all','active','low','review','unknown','away'].includes(filter))out.set('filter',filter);
 if(q)out.set('q',q.slice(0,60));
 if(/^\d{1,5}$/.test(page||'')&&Number(page)>=1&&Number(page)<=10000)out.set('page',page);
 return out.size?'?'+out.toString():'';
}
function updateStatus(dir = stateDir) {
  const status = JSON.parse(fs.readFileSync(dir + '/status/result.json','utf8'));
  try {
    const request = fs.statSync(dir + '/queue/request');
    if (request.mtimeMs > status.updatedAt) {
      return {...status, stage:0, state:Date.now() - request.mtimeMs < 30000 ? 'queued' : 'waiting'};
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return status;
}

function productionUpdateStatus(){const result={};for(const [name,dir] of [['Bot',stateDir],['Website',websiteDir],['Backend','/var/lib/escapers-backend-release']]){try{const s=updateStatus(dir);result[name]={state:s.state}}catch{}}return result;}

function json(res, status, body) {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(body));
}

async function discord(path, token) {
  const response = await fetch(api + path, {
    headers:{Authorization:'Bearer ' + token},
    signal:AbortSignal.timeout(10000)
  });
  if (!response.ok) throw Error('Discord request failed');
  return response.json();
}

class LoginRequired extends Error {}
class MembershipUnavailable extends Error {}
async function fetchMemberships(token){
  for(let attempt=0;attempt<2;attempt++){
    let wait=300;
    try{
      const response=await fetch(api+'/users/@me/guilds?limit=200',{
        headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(6000),redirect:'error'
      });
      if(response.status===401)throw new LoginRequired();
      if(response.ok){
        const rows=await response.json();
        if(Array.isArray(rows)&&rows.every(row=>typeof row?.id==='string'))return rows;
      }else if(response.status===429){
        const seconds=Number(response.headers.get('retry-after')??(await response.json().catch(()=>null))?.retry_after);
        wait=Number.isFinite(seconds)&&seconds>=0?Math.ceil(seconds*1000)+50:1000;
        if(wait>3000)throw new MembershipUnavailable();
      }else if(response.status<500)throw new MembershipUnavailable();
    }catch(error){
      if(error instanceof LoginRequired||error instanceof MembershipUnavailable)throw error;
    }
    if(!attempt)await new Promise(resolve=>setTimeout(resolve,wait));
  }
  throw new MembershipUnavailable();
}
async function membershipsFor(session,sid,method){
  // Share concurrent reads within one session only. Never cache permissions or replay writes.
  const read=method==='GET';
  const request=(read&&session.checking)||fetchMemberships(session.token);
  if(read)session.checking=request;
  try{
    const rows=await request;
    if(sessions.get(sid)!==session||session.expires<=Date.now())throw new LoginRequired();
    return rows;
  }catch(error){
    if(error instanceof LoginRequired&&sessions.get(sid)===session)sessions.delete(sid);
    throw error;
  }finally{if(session.checking===request)delete session.checking}
}

const managementSocket = '/var/lib/escapers-clan-events/manage.sock';
const managementRoutes = new Map([
  ...Object.entries(clanExtraRoutes).map(([path,kind])=>['tool-'+kind,path]),
  ['profile-osrs-config','/osrs-activity'],['profile-osrs-absence','/osrs-activity'],['profile-config','/member-profiles'],['profile-review','/member-profiles'],
  ['staff-policy-save','/staff-permissions'],['maintenance-backup','/backups'],['maintenance-validate','/backups'],['maintenance-test','/feature-tests'],
  ['rule-save','/automation-rules'],
  ['rule-delete','/automation-rules'],
  ["expansion-economy","/community-tools"],
  ["expansion-voice","/voice-tools"],
  ["expansion-invites","/server-statistics"],

  ["community-moderation","/moderation-tools"],
  ["community-warn","/moderation-tools"],
  ["community-tickets","/support-tickets"],
  ["community-ticket-post","/support-tickets"],
  ["community-ticket-close","/support-tickets"],
  ["community-xp","/community-tools"],
  ["community-birthday","/community-tools"],
  ["community-embed","/announcements"],
  ["community-poll","/announcements"],
  ["community-schedule","/announcements"],
  ["community-schedule-cancel","/announcements"],

  ['recruit-intake','/recruitment'],
  ['tool-loot','/loot-tracker'],['tool-giveaways','/giveaways'],['tool-messages','/announcements'],['tool-stats','/server-statistics'],
  ['recruit-accept','/recruitment'],
  ['recruit-decline','/recruitment'],
  ['onboarding-save','/recruitment'],
  ['onboarding-post','/recruitment'],
  ['automation-reaction-toggle','/automation'],
  ['automation-reaction-save','/automation'],
  ['automation-reaction-delete','/automation'],
  ['automation-spam','/automation'],
  ['automation-welcome','/automation'],
  ['automation-goodbye','/automation'],
  ['automation-role','/automation'],
  ['automation-commands','/automation'],
  ['automation-command-save','/automation'],
  ['automation-command-delete','/automation'],
  ['loot-mode','/settings'],
  ['events-schedule','/clan-events'],
  ['events-refresh','/clan-events'],
  ['report-schedule','/weekly-reports']
]);

function quickFeatureFormValid(action,fields){
  if(fields.quick!=='1'||!['0','1'].includes(fields.enabled))return false;
  const simple=['automation-welcome','automation-goodbye','automation-role','automation-commands','automation-reaction-toggle','automation-spam','report-schedule','events-schedule','onboarding-save','recruit-intake','community-birthday','community-tickets','expansion-economy','expansion-invites','tool-loot','tool-giveaways','tool-messages','tool-stats',...Object.values(clanExtraRoutes).map(kind=>'tool-'+kind)];
  const scopes={'community-moderation':['words','raid'],'community-xp':['xp','rewards'],'expansion-voice':['rooms','tracking']};
  if(simple.includes(action))return Object.keys(fields).length===2;
  if(Object.hasOwn(scopes,action))return scopes[action].includes(fields.scope)&&Object.keys(fields).length===3;
  if(action==='rule-save')return /^\d{1,12}$/.test(fields.rule||'')&&Object.keys(fields).length===3;
  return false;
}

async function readManagementForm(req,limit=16384) {
  let body = '';
  for await (const data of req) {
    body += data;
    if (Buffer.byteLength(body) > limit) return null;
  }
  const entries = new URLSearchParams(body);
  const values = Object.fromEntries(entries);
  return [...entries].length === Object.keys(values).length ? values : null;
}

async function sendManagement(token, action, fields) {
  return new Promise((resolve,reject) => {
    const body = JSON.stringify({action,fields});
    const request = http.request({
      socketPath:managementSocket, path:'/action', method:'POST',
      headers:{Authorization:'Bearer ' + token,'Content-Type':'application/json',
        'Content-Length':Buffer.byteLength(body)},
      signal:AbortSignal.timeout(65000),
    },async response => {
      try {
        let text='';
        for await (const data of response) {
          text+=data;
          if (Buffer.byteLength(text)>(action.startsWith('clan-')?196608:action==='profile-osrs-list'?131072:action.startsWith('profile-')?32768:2048)) throw Error('Invalid management response');
        }
        const {message,data}=JSON.parse(text);
        if (typeof message !== 'string') throw Error('Invalid management message');
        resolve({ok:response.statusCode===200,message,data});
      } catch (error) { reject(error); }
    });
    request.on('error',reject);
    request.end(body);
  });
}

function hasPortalAdmin(guild){
 try{return !!guild&&(guild.owner===true||(BigInt(guild.permissions||'0')&8n)!==0n)}catch{return false}
}

function downloadBackup(res,name){
 if(typeof name!=='string'||!/^escapers-(?:auto-)?\d{13}-\d+\.sqlite$/.test(name))return page(res,'Invalid backup name.',400);
 return new Promise(resolve=>{
  let settled=false;
  const done=()=>{if(!settled){settled=true;resolve()}};
  const fail=()=>{if(!res.headersSent)page(res,'Backup unavailable.',503);else res.destroy();done()};
  const req=http.get({socketPath:managementSocket,path:'/backup-file/'+name},up=>{
   const size=Number(up.headers['content-length']);
   if(up.statusCode!==200||!Number.isSafeInteger(size)||size<1||size>128*1024*1024){up.resume();return fail()}
   res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':size,'Content-Disposition':'attachment; filename="'+name+'"'});
   up.on('error',fail);up.on('aborted',fail);res.on('close',()=>{up.destroy();done()});res.on('finish',done);up.pipe(res);
  });
  req.setTimeout(30000,()=>{req.destroy();fail()});req.on('error',fail);
 });
}

let itemCache;
const bingoPlayerWrites=new Set(['bingo-register','bingo-join','bingo-claim','bingo-undo']);
const server = http.createServer(async (req,res) => {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('Content-Security-Policy',
    "default-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' blob: https://oldschool.runescape.wiki; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");

  try {
    const url = new URL(req.url, origin);
    if(req.method==='GET'&&url.pathname==='/member-tools.js'){
      res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-cache'});
      return res.end('('+memberTools.toString()+')()');
    }
    const sid = getCookie(req,'__Host-session');

    if (req.method === 'GET' && url.pathname === '/health') {
      res.end('OK'); return;
    }

    if (req.method === 'GET' && url.pathname === '/login') {
      if (pending.size >= 1000) return page(res,'Try again shortly.',429);

      const state = random();
      const bingo=url.searchParams.get('bingo'),invite=url.searchParams.get('invite');
      const destination=url.searchParams.get('managers')==='1'?'/bot-managers':url.searchParams.get('profile')==='1'?'/my-profile':url.searchParams.get('staff')==='1'?'/staff-workspace':bingo==='list'?'/bingo':/^[a-f0-9]{24}$/.test(bingo||'')?'/bingo?event='+bingo+(/^[a-f0-9]{48}$/.test(invite||'')?'&invite='+invite:''):'/';
      pending.set(state,{expires:Date.now()+600000,destination});
      cookie(res,'__Host-state',state,600);

      const params = new URLSearchParams({
        client_id:oauth.client_id,
        redirect_uri:oauth.redirect_uri,
        response_type:'code',
        scope:'identify guilds',
        state
      });
      return redirect(res,'https://discord.com/oauth2/authorize?'+params);
    }

    if (req.method === 'GET' && url.pathname === '/auth/discord/callback') {
      const state = url.searchParams.get('state');
      const code = url.searchParams.get('code');
      const attempt = pending.get(state);

      if (!attempt || attempt.expires <= Date.now() ||
          state !== getCookie(req,'__Host-state') || !code)
        return page(res,'Login expired or cancelled. <a href="/">Try again</a>',400);

      pending.delete(state);
      cookie(res,'__Host-state','',0);

      const tokenStarted=Date.now();
      const response = await fetch(api+'/oauth2/token',{
        method:'POST',
        headers:{'Content-Type':'application/x-www-form-urlencoded'},
        body:new URLSearchParams({
          client_id:oauth.client_id,
          client_secret:oauth.client_secret,
          grant_type:'authorization_code',
          code,
          redirect_uri:oauth.redirect_uri
        }),
        signal:AbortSignal.timeout(10000)
      });

      if (!response.ok) throw Error('Token exchange failed');

      const token = await response.json();
      const user = await discord('/users/@me',token.access_token);

      if (sessions.size >= 1000)
        return page(res,'Try again shortly.',429);

      const id = random();
      const ttl = Math.min(maxSessionSeconds,Math.floor(Number(token.expires_in)));
      if (!Number.isFinite(ttl) || ttl <= 0) throw Error('Invalid token expiry');

      const now=Date.now(),deadline=tokenStarted+ttl*1000;
      if(deadline<=now)throw Error('Token expired');
      sessions.delete(sid);
      sessions.set(id,{
        user, token:token.access_token, csrf:random(),
        deadline,expires:Math.min(deadline,now+idleMs)
      });

      cookie(res,'__Host-session',id,Math.ceil((deadline-now)/1000));
      return redirect(res,attempt.destination||'/');
    }

    if (req.method === 'POST' && url.pathname === '/logout') {
      if (req.headers.origin !== origin) return page(res,'Forbidden',403);
      sessions.delete(sid);
      cookie(res,'__Host-session','',0);
      return redirect(res,'/');
    }

    const combinedApi = url.pathname === '/api/combined-update';
    const websiteApi = url.pathname === '/api/website-update';
    const updateRoute = combinedApi || websiteApi || url.pathname === '/api/bot-update';
    const updateDir = combinedApi ? combinedDir : websiteApi ? websiteDir : stateDir;
    if (req.method === 'GET' && url.pathname === '/health/website') {
      const feature = await websiteFeature();
      const example = feature.dashboard({esc});
      if (typeof example !== 'string') throw Error('Invalid website dashboard');
      res.end(feature.version);
      return;
    }
    if(req.method==='GET'&&servePortalAsset(req,res,url))return;
    if (req.method === 'GET' && url.pathname === '/website-update.js') {
      res.writeHead(200, {'Content-Type':'text/javascript; charset=utf-8'});
      return res.end(websiteScript);
    }
    if (req.method === 'GET' && url.pathname === '/update.js') {
      res.writeHead(200, {'Content-Type':'text/javascript; charset=utf-8'});
      return res.end(panelScript);
    }

    const dashboardApi=url.pathname==='/api/dashboard-status';
    const staffRoute=url.pathname==='/staff-workspace';
    const profileRoute=url.pathname==='/my-profile';
    const clanExtraRoute=Object.hasOwn(clanExtraRoutes,url.pathname);
    const ownerDownload=['/backup-download','/settings-export'].includes(url.pathname);
    const manageRoute = req.method === 'POST' && url.pathname === '/manage';
    const managerRoute=url.pathname==='/bot-managers';
    const editorRoute=url.pathname==='/discord-editor';
    const controlRoute = url.pathname === '/discord-controls'||editorRoute;
    const bingoRoute = url.pathname === '/bingo';
    const websitePage = url.pathname === '/website-updates';
    const featureRoute = /^\/[a-z][a-z0-9-]{0,63}$/.test(url.pathname) &&
      !websitePage && url.pathname !== '/logout';
    if (!managerRoute && !clanExtraRoute && !profileRoute && !staffRoute && !dashboardApi && !updateRoute && !manageRoute && !controlRoute && !bingoRoute && (req.method !== 'GET' || (!featureRoute && !websitePage && url.pathname !== '/')))
      return page(res,'Page not found',404);

    const session = sessions.get(sid);
    if (!session || session.expires <= Date.now()) {
      sessions.delete(sid);
      if (dashboardApi) return json(res,401,{error:'Sign in again.'});
      if(managerRoute)return page(res,'<h1>Bot Managers</h1><a href="/login?managers=1">Sign in with Discord</a>');
      if(profileRoute)return page(res,'<h1>My clan profile</h1><p>Sign in to manage your own username link.</p><a href="/login?profile=1">Login with Discord</a>');
      if(staffRoute)return page(res,'<h1>Escapers Staff</h1><p>Sign in to verify your current staff role.</p><a href="/login?staff=1">Login with Discord</a>');
      if (updateRoute) return json(res,401,{error:'Sign in again to view update progress.'});
      if(bingoRoute){const event=url.searchParams.get('event'),invite=url.searchParams.get('invite');
       if(/^[a-f0-9]{24}$/.test(event||'')&&/^[a-f0-9]{48}$/.test(invite||''))return page(res,'<h1>Join Escapers Bingo</h1><p>Sign in with Discord, enter your RuneScape name and the organiser will assign your team. You do not need to join another server.</p><a href="/login?bingo='+event+'&amp;invite='+invite+'">Sign in with Discord</a>');
       return page(res,'<h1>Escapers Bingo</h1><p>Sign in to access your assigned team and board.</p><a href="/login?bingo='+(/^[a-f0-9]{24}$/.test(event||'')?event:'list')+'">Login with Discord</a>');}
      return page(res,`
        <h1>Welcome to Escapers</h1>
        <p>Your clan. Your events. Your community.</p>
        <div class="card">
        <h2>Get started</h2>
        <p>Sign in using your Discord account.</p>
        <a href="/login">Login with Discord</a>
        </div>`);
    }

    trackPageVisit(req,res,url,sid,session);
    res.preference=crypto.createHash('sha256').update(String(session.user.id)).digest('hex').slice(0,24);
    if(bingoRoute){
      if(req.method==='GET'&&url.searchParams.has('lookup')){
        const term=url.searchParams.get('lookup').trim().toLowerCase();
        if(term.length<3||term.length>60)return json(res,200,[]);
        if(!itemCache||itemCache.until<Date.now()){
          itemCache={until:Date.now()+3600000,items:fetch('https://prices.runescape.wiki/api/v1/osrs/mapping',{headers:{'User-Agent':'Escapers Clan Bingo item picker (escapers-clan.duckdns.org)'},signal:AbortSignal.timeout(6000)}).then(r=>r.json()).then(rows=>rows.map(x=>x.name).filter(n=>typeof n==='string')).catch(()=>{itemCache.until=Date.now()+60000;return []})};
        }
        return json(res,200,(await itemCache.items).filter(n=>n.toLowerCase().includes(term)).slice(0,30));
      }
      if(req.method==='GET'&&url.searchParams.has('proof')){
        const event=url.searchParams.get('event'),request=url.searchParams.get('proof');
        if(![event,request].every(x=>/^[a-f0-9]{24}$/.test(x)))return json(res,404,{});
        const result=await sendBingo(session.token,'bingo-photo',{event,request});
        if(!result.ok||!result.data?.photo)return json(res,404,{});
        res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
        return res.end(Buffer.from(result.data.photo,'base64'));
      }
      if(req.method==='POST'){
        if(req.headers.origin!==origin||req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return page(res,'Invalid bingo request.',403);
        const form=await readManagementForm(req,380000);
        if(!form)return page(res,'Invalid form.',400);
        const {csrf,action,returnStep,returnTile,...fields}=form;
        if(action!=='bingo-claim'&&JSON.stringify(fields).length>16384)return page(res,'Request too large.',413);
        if(typeof csrf!=='string'||!/^[a-f0-9]{64}$/.test(csrf)||!crypto.timingSafeEqual(Buffer.from(csrf),Buffer.from(session.csrf)))return page(res,'Refresh and try again.',403);
        if(!['bingo-move','bingo-invite','bingo-register','bingo-dismiss','bingo-access','bingo-captain','bingo-swap','bingo-copy','bingo-shuffle','bingo-review','bingo-join','bingo-rules','bingo-create','bingo-random','bingo-tile','bingo-team','bingo-assign','bingo-remove','bingo-publish','bingo-claim','bingo-undo','bingo-correct','bingo-close','bingo-delete','bingo-discord','bingo-sync','bingo-publish-discord','bingo-title','bingo-teams','bingo-configure'].includes(action))return page(res,'Invalid bingo action.',400);
        if(!bingoPlayerWrites.has(action)){
          const memberships=await membershipsFor(session,sid,req.method);
          if(!hasPortalAdmin(memberships.find(g=>g.id===guildId))){
            res.portal={admin:false,path:'/bingo',name:session.user.global_name||session.user.username};
            return page(res,'<h1>Administrator access required</h1><p>Clan members can claim or undo their own drops, but cannot manage events.</p><a href="/bingo">Return to Bingo</a>',403);
          }
        }
        let result;
        const inline=req.headers['x-bingo-inline']==='1'&&bingoPlayerWrites.has(action);
        if(inline)fields.quick='1';
        try{result=await sendBingo(session.token,action,fields)}catch{result={ok:false,message:'Could not confirm change. Refresh before retrying.'}}
        if(inline&&result.ok&&result.data?.view){
          const boardUrl=new URL('/bingo?event='+result.data.view.event.id,origin);
          const html=renderBingo({payload:{data:result.data.view,message:result.message},esc,csrf:session.csrf,notice:result.message,url:boardUrl,guild:guildId});
          res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
          return res.end(html);
        }
        session.bingoNotice=result.message;
        if(action==='bingo-register'&&!result.ok&&/^[a-f0-9]{24}$/.test(fields.event||'')&&/^[a-f0-9]{48}$/.test(fields.invite||''))return redirect(res,'/bingo?event='+fields.event+'&invite='+fields.invite);
        const event=result.ok&&action==='bingo-delete'?'':result.data?.event||fields.event;
        let step=['teams','board','send','manage','delete'].includes(returnStep)?returnStep:'';
        if(['bingo-create','bingo-copy'].includes(action)&&result.ok)step='teams';
        if(['bingo-publish-discord','bingo-publish'].includes(action)&&result.ok)step='';
        const anchor=action==='bingo-move'&&step==='teams'?'&move=1':result.ok&&action==='bingo-invite'&&fields.mode==='generate'?'#invite-preview':'';
        const tile=step==='board'&&/^\d{1,2}$/.test(returnTile||'')?'&tile='+returnTile:'';
        return redirect(res,/^[a-f0-9]{24}$/.test(event||'')?'/bingo?event='+event+(step?'&step='+step:'')+tile+anchor:action==='bingo-create'&&!result.ok?'/bingo?new=1':'/bingo');
      }
      if(req.method!=='GET')return page(res,'Method not allowed.',405);
      const event=url.searchParams.get('event');
      if(event&&!/^[a-f0-9]{24}$/.test(event))return page(res,'Invalid event link.',400);
      if(url.searchParams.has('dropImage')){
       const team=url.searchParams.get('dropImage'),version=url.searchParams.get('version'),player=url.searchParams.get('player')||'';
       if(!event||!/^(all|[0-3])$/.test(team)||!/^\d{1,16}$/.test(version||'')||player&&!/^\d{17,20}$/.test(player))return json(res,400,{});
       const sheet=url.searchParams.get('sheet')||'0';
       if(!/^[0-9]{1,3}$/.test(sheet))return json(res,400,{});
       const r=await sendBingo(session.token,'bingo-drop-image',{event,team,player,version,page:sheet,theme:['raids','wilderness'].includes(url.searchParams.get('theme'))?url.searchParams.get('theme'):'winter',names:url.searchParams.get('names')==='1'?'1':'0'});
       if(!r.ok||!r.data?.image||r.data.event!==event||r.data.version!==version||(r.data.page??0)!==Number(sheet))return json(res,409,{});
       res.writeHead(200,{'Content-Type':'image/png','X-Bingo-Pages':String(r.data.pages||1),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
       return res.end(Buffer.from(r.data.image,'base64'));
      }
      let result;
      const invite=url.searchParams.get('invite');
      try{result=await sendBingo(session.token,event?'bingo-view':'bingo-list',event?{event,...(/^[a-f0-9]{48}$/.test(invite||'')?{invite}:{})}:{})}catch{result={ok:false,message:'Bingo is temporarily unavailable.'}}
      if(url.searchParams.get('stats')==='1'){
       const data=result.ok&&result.data?.data;
       if(!event||data?.event?.id!==event||data.owner!==true||!['live','closed'].includes(data.event.status))return json(res,403,{error:'Bingo administrator required.'});
       return json(res,200,bingoStats(data));
      }
      const notice=session.bingoNotice;delete session.bingoNotice;
      res.portal={bingoEvent:!!result.data?.data?.event,admin:result.ok&&result.data?.data?.owner===true,owner:result.ok&&result.data?.data?.owner===true&&session.user.id===ownerId,path:'/bingo',name:session.user.global_name||session.user.username};
      return page(res,renderBingo({payload:{data:result.ok?result.data?.data:null,message:result.message},esc,csrf:session.csrf,notice,url,guild:guildId}),result.ok?200:403);
    }
    const guilds = await membershipsFor(session,sid,req.method);
    const guild = guilds.find(g => g.id === guildId);
    const realOwner = session.user.id === ownerId && guild?.owner === true;
    let manager=false;
    if(!realOwner&&guild?.owner!==true&&hasPortalAdmin(guild)&&!managerRoute&&!dashboardApi&&!staffRoute&&!profileRoute){
      try{
        const access=await sendBingo(session.token,'manager-access',{guild:guildId,owner:ownerId});
        manager=access.ok===true&&access.data?.allowed===true;
      }catch{}
    }
    const owner=realOwner||manager;
    if(url.pathname==='/staff-permissions'&&!realOwner)return page(res,'Only the Discord server owner can manage staff permissions.',403);
    if(clanExtraRoute){
      if(!guild)return page(res,'Server membership required.',403);
      const admin=hasPortalAdmin(guild),kind=clanExtraRoutes[url.pathname],feature=await websiteFeature();
      res.portal={admin,owner,manager,path:url.pathname,name:session.user.global_name||session.user.username,server:guild.name};
      if(typeof feature.clanExtraPage!=='function')return page(res,'Update the website to use this tool.',503);
      if(req.method==='POST'){
        if(req.headers.origin!==origin||req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return page(res,'Invalid clan request.',403);
        const form=await readManagementForm(req);if(!form)return page(res,'Invalid form.',400);
        const {csrf,action,...fields}=form;
        if(typeof csrf!=='string'||!/^[a-f0-9]{64}$/.test(csrf)||!crypto.timingSafeEqual(Buffer.from(csrf),Buffer.from(session.csrf)))return page(res,'Refresh and try again.',403);
        if(!['clan-create','clan-join','clan-leave','clan-close','clan-progress','clan-score','clan-buy','clan-split'].includes(action))return page(res,'Unknown clan action.',400);
        let result;try{result=await sendManagement(session.token,action,{...fields,kind})}catch{result={ok:false,message:'Could not confirm change. Refresh before retrying.'}}
        session.clanNotice={route:url.pathname,message:result.message};
        if(action==='clan-split')session.clanSplit=result.ok?result.data:null;
        return redirect(res,url.pathname);
      }
      if(req.method!=='GET')return page(res,'Method not allowed.',405);
      let result;try{result=await sendManagement(session.token,'clan-read',{kind})}catch{result={ok:false,message:'Clan tools unavailable.'}}
      const notice=session.clanNotice?.route===url.pathname?session.clanNotice:null;if(notice)delete session.clanNotice;
      return feature.clanExtraPage({page:(html,status)=>page(res,html,status),esc,csrf:session.csrf,notice,result,kind,admin,viewer:session.user.id,split:kind==='splits'?session.clanSplit:null});
    }
    if (updateRoute) {
      if (!owner) return json(res,403,{error:'Server owner or approved Bot Manager required.'});
      if (req.method === 'GET') return json(res,200,updateStatus(updateDir));
      if (req.method !== 'POST') {
        res.setHeader('Allow','GET, POST');
        return json(res,405,{error:'Method not allowed.'});
      }
      const csrf = req.headers['x-csrf-token'];
      if (req.headers.origin !== origin || typeof csrf !== 'string' ||
          !/^[a-f0-9]{64}$/.test(csrf) ||
          !crypto.timingSafeEqual(Buffer.from(csrf),Buffer.from(session.csrf))) {
        return json(res,403,{error:'Refresh the page and try again.'});
      }
      try {
        fs.closeSync(fs.openSync(updateDir + '/queue/request','wx',0o660));
      } catch (error) {
        if (error.code === 'EEXIST') return json(res,409,{error:'An update is already queued or running.'});
        throw error;
      }
      return json(res,202,{state:'queued',stage:0});
    }

    if(profileRoute){
      if(!guild)return page(res,'Server membership required.',403);
      const feature=await websiteFeature();
      if(typeof feature.myProfilePage!=='function')return page(res,'Profile service unavailable.',503);
      if(req.method==='POST'){
        if(req.headers.origin!==origin||req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return page(res,'Invalid profile request.',403);
        const form=await readManagementForm(req);if(!form)return page(res,'Invalid form.',400);
        const {csrf,action,...fields}=form;
        if(typeof csrf!=='string'||!/^[0-9a-f]{64}$/.test(csrf)||!crypto.timingSafeEqual(Buffer.from(csrf),Buffer.from(session.csrf)))return page(res,'Refresh and try again.',403);
        if(!['profile-claim','profile-unlink'].includes(action))return page(res,'Invalid profile action.',403);
        try{session.profileNotice=await sendManagement(session.token,action,fields)}catch{session.profileNotice={message:'Could not confirm change. Check your profile before retrying.'}}
        return redirect(res,'/my-profile');
      }
      if(req.method!=='GET')return page(res,'Method not allowed.',405);
      let result;try{result=await sendManagement(session.token,'profile-self',{})}catch{result={ok:false,message:'Profile service unavailable.'}}
      const notice=session.profileNotice;delete session.profileNotice;
      res.portal={admin:false,path:'/my-profile',name:session.user.global_name||session.user.username};
      return feature.myProfilePage({page:(html,status)=>page(res,html,status),esc,csrf:session.csrf,notice,result});
    }
    if(staffRoute){
      if(!guild)return page(res,'Server membership required.',403);
      const feature=await websiteFeature();
      if(typeof feature.staffWorkspace!=='function')return page(res,'Staff workspace unavailable.',503);
      if(req.method==='POST'){
        if(req.headers.origin!==origin||req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return page(res,'Invalid staff request.',403);
        const form=await readManagementForm(req);if(!form)return page(res,'Invalid form.',400);
        const {csrf,action,...fields}=form;
        if(typeof csrf!=='string'||!/^[0-9a-f]{64}$/.test(csrf)||!crypto.timingSafeEqual(Buffer.from(csrf),Buffer.from(session.csrf)))return page(res,'Refresh and try again.',403);
        if(!['staff-events-schedule','staff-report-schedule'].includes(action))return page(res,'Unknown staff action.',403);
        try{session.staffNotice=await sendManagement(session.token,action,fields)}catch{session.staffNotice={message:'Could not confirm the change. Check current settings.'}}
        return redirect(res,'/staff-workspace');
      }
      if(req.method!=='GET')return page(res,'Method not allowed.',405);
      let result;try{result=await sendManagement(session.token,'staff-workspace',{})}catch{result={ok:false,message:'Bot unavailable.'}}
      const notice=session.staffNotice;delete session.staffNotice;res.portal={admin:false,path:'/staff-workspace',name:session.user.global_name||session.user.username};
      return feature.staffWorkspace({page:(html,status)=>page(res,html,status),esc,csrf:session.csrf,notice,result});
    }
    const admin = hasPortalAdmin(guild);
    if(ownerDownload){
      if(!owner||req.method!=='GET')return page(res,'Owner access required.',403);
      if(url.pathname==='/settings-export'){
        const feature=await websiteFeature();let d;try{d=JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/admin.json','utf8'))}catch{}
        const data=typeof feature.settingsExport==='function'?feature.settingsExport(d,guildId):null;
        if(!data)return page(res,'Settings snapshot unavailable.',503);
        res.setHeader('Content-Disposition','attachment; filename="escapers-settings.json"');return json(res,200,data);
      }
      return downloadBackup(res,url.searchParams.get('file'));
    }
    if(dashboardApi){
      if(!admin)return json(res,403,{error:'Administrator access required.'});
      if(req.method!=='GET')return json(res,405,{error:'Method not allowed.'});
      const feature=await websiteFeature();
      return json(res,200,typeof feature.dashboardStatus==='function'?await feature.dashboardStatus(guildId):{state:'unknown'});
    }
    if(!admin){
      if(guild&&req.method==='GET'&&url.pathname==='/')return redirect(res,'/member-dashboard');
      res.portal={admin:false,path:'/bingo',name:session.user.global_name||session.user.username};
      return page(res,'<h1>Bingo member access</h1><p>This area is restricted to Discord administrators. Your Bingo boards and leaderboards are available below.</p><a class="portal-primary" href="/bingo">Open Bingo</a>',403);
    }

    res.portal={admin:true,owner,manager,path:url.pathname,name:session.user.global_name||session.user.username,server:guild.name};
    if(managerRoute){
      if(!realOwner)return page(res,'Only the Discord server owner can manage access.',403);
      const scope={guild:guildId,owner:ownerId};
      if(req.method==='POST'){
        if(req.headers.origin!==origin||req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return page(res,'Invalid request.',403);
        const form=await readManagementForm(req);
        if(!form||!/^[a-f0-9]{64}$/.test(form.csrf||'')||!crypto.timingSafeEqual(Buffer.from(form.csrf),Buffer.from(session.csrf)))return page(res,'Refresh and try again.',403);
        if(!['manager-grant','manager-revoke'].includes(form.action)||form.confirm!=='CONFIRM'||!/^\d{17,20}$/.test(form.user||''))return page(res,'Select an admin and confirm.',400);
        try{
          const result=await sendBingo(session.token,form.action,{...scope,user:form.user,confirm:form.confirm});
          session.managerNotice=result.message;
        }catch{session.managerNotice='Change unconfirmed. Check the access list before retrying.'}
        res.writeHead(303,{Location:'/bot-managers'});return res.end();
      }
      if(req.method!=='GET')return page(res,'Method not allowed.',405);
      let result;
      try{result=await sendBingo(session.token,'manager-list',scope)}catch{}
      if(!result?.ok||!Array.isArray(result.data?.managers))return page(res,'<h1>Bot Managers</h1><p>Access list unavailable. Check that the bot is online and up to date.</p>',503);
      const managers=result.data.managers,notice=session.managerNotice;
      delete session.managerNotice;
      let options='';
      try{
        const inv=JSON.parse(fs.readFileSync('/var/lib/escapers-server-inventory/inventory.json','utf8'));
        if(inv.guild===guildId&&Math.abs(Date.now()-inv.generated)<720000){
          const roles=new Set(inv.roles.filter(r=>(BigInt(r.permissions)&8n)!==0n).map(r=>r.id));
          options=inv.members.filter(m=>!m.bot&&m.id!==ownerId&&!managers.some(x=>x.user===m.id)&&[guildId,...m.roles].some(r=>roles.has(r)))
           .map(m=>'<option value="'+esc(m.id)+'">'+esc(m.display)+' (@'+esc(m.name)+')</option>').join('');
        }
      }catch{}
      const csrf='<input type="hidden" name="csrf" value="'+session.csrf+'">';
      const grant=picker=>'<form method="post">'+csrf+'<input type="hidden" name="action" value="manager-grant">'+picker+
       '<p><label><input type="checkbox" name="confirm" value="CONFIRM" required> I trust this admin with live server changes and data downloads.</label></p><button>Grant access</button></form>';
      return page(res,'<h1>Bot Managers</h1><p>'+esc(guild.name)+' · Only you can add or remove managers and set staff permissions.</p>'+
       (notice?'<p role="status"><strong>'+esc(notice)+'</strong></p>':'')+
       '<section class="card"><h2>Give an admin access</h2><p>Managers can install updates, use Discord Builder, change automation and settings, and download database backups. They must keep Discord Administrator permission.</p>'+
       (options?grant('<label>Discord administrator<select required name="user"><option value="">Choose an admin</option>'+options+'</select></label>'):'<p>No additional admins listed. Use a Discord user ID below if someone is missing.</p>')+
       '<details><summary>Admin missing? Use their Discord user ID</summary>'+grant('<label>Discord user ID<input required inputmode="numeric" pattern="[0-9]{17,20}" name="user"></label>')+'</details></section>'+
       '<section class="card"><h2>Saved access ('+managers.length+')</h2>'+
       (managers.map(m=>'<form method="post">'+csrf+'<input type="hidden" name="action" value="manager-revoke"><input type="hidden" name="user" value="'+esc(m.user)+'"><strong>@'+esc(m.name)+'</strong> · '+esc(m.user)+' <button name="confirm" value="CONFIRM">Remove access</button></form>').join('')||'<p>No managers yet. Only you have access.</p>')+'</section>');
    }
    if (controlRoute) {
      const runControl=async(token,action,fields,detailed=false)=>{
        if(!manager)return sendControl(token,action,fields,detailed);
        const r=await sendBingo(token,'manager-control',{guild:guildId,owner:ownerId,action,fields});
        return detailed?r:r.message;
      };
      if (!owner) return page(res,'Server owner or approved Bot Manager required.',403);
      if(editorRoute){
       const tabs=['builder','layout','arrange','roles','templates','designs','access','setup','messages','history','server'],tab=tabs.includes(url.searchParams.get('tab'))?url.searchParams.get('tab'):'builder';
       const template=tab==='templates'&&/^[a-z]{1,20}(?:~(?:small|standard|full)~(?:original|gold|cool|pastel)~(?:plain|emoji))?$/.test(url.searchParams.get('template')||'')?url.searchParams.get('template'):'';
       if(req.method==='GET'){
        let result;try{result=await runControl(session.token,tab==='history'?'editor-history':'editor-read',tab==='history'?{}:{template},true)}catch{result={ok:false,message:'Live Discord layout unavailable.'}}
        if(result?.ok&&result.data&&['builder','setup'].includes(tab))try{
         const snapshot=JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/admin.json','utf8'));
         if(snapshot.guild===guildId)result.data.links=Object.fromEntries(['welcome','goodbye','commands','spam','weekly'].map(key=>{
          const setting=key==='weekly'?snapshot.weekly:snapshot.automation?.[key];
          return [key,{channel:setting?.channel||'',enabled:!!setting?.enabled}];
         }));
        }catch{}
        if(result?.ok&&result.data&&tab==='setup')try{
         const inv=JSON.parse(fs.readFileSync('/var/lib/escapers-server-inventory/inventory.json','utf8'));
         if(inv.guild===guildId&&inv.complete===true&&Math.abs(Date.now()-inv.generated)<720000&&inv.members.every(m=>Array.isArray(m.roles))){
          const assigned=new Set(inv.members.flatMap(m=>m.roles));
          result.data.unassigned=inv.roles.filter(r=>!assigned.has(r.id)).map(r=>r.id);
         }
        }catch{}
        const notice=session.editorNotice;delete session.editorNotice;
        return page(res,renderDiscordEditor({csrf:session.csrf,esc,result,notice,tab,template}));
       }
       if(req.method!=='POST')return page(res,'Method not allowed.',405);
       if(req.headers.origin!==origin||req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return page(res,'Invalid request.',403);
       const form=await readManagementForm(req);if(!form)return page(res,'Invalid form.',400);
       const {csrf,action,editorTab,...fields}=form;
       if(typeof csrf!=='string'||!/^[a-f0-9]{64}$/.test(csrf)||!crypto.timingSafeEqual(Buffer.from(csrf),Buffer.from(session.csrf)))return page(res,'Refresh and try again.',403);
       if(action==='editor-connect'){
        let reply;
        try{reply=await sendBingo(session.token,action,fields)}catch{}
        session.editorNotice=reply?.message||'Could not confirm the link. Check automation settings.';
        return redirect(res,'/discord-editor?tab=builder');
       }
       if(!['editor-access-create','editor-apply','editor-apply-selection','editor-preview-design','editor-apply-design','editor-view-role','editor-private-channel','editor-duplicate','editor-preview-restore','editor-restore-layout','editor-name','channel-create','channel-rename','channel-edit','voice-edit','channel-position','editor-channel-move','editor-arrange','editor-publish-layout','editor-publish-draft','editor-send-message','role-create','role-edit'].includes(action))return page(res,'Unknown editor action.',400);
       const nextTab=tabs.includes(editorTab)?editorTab:'layout';
       if(['editor-preview-design','editor-view-role','editor-preview-restore'].includes(action)){
        let result;try{result=await runControl(session.token,action,fields,true)}catch{result={ok:false,message:'Design preview unavailable.'}}
        return page(res,renderDiscordEditor({csrf:session.csrf,esc,result,tab:action==='editor-view-role'?'access':'designs'}));
       }
       if(req.headers.accept==='application/json'&&['editor-apply','editor-apply-selection','editor-publish-draft','channel-create','channel-rename','channel-edit','voice-edit','role-create','role-edit','editor-name','editor-duplicate','editor-channel-move','channel-position','editor-restore-layout','editor-apply-design','editor-private-channel','editor-send-message'].includes(action)){
        try{const result=await runControl(session.token,action,fields,true);return json(res,result.ok?200:409,result)}
        catch{return json(res,503,{ok:false,uncertain:true,message:'Could not confirm all additions. Preview the live layout before trying again.'})}
       }
       try{const result=await runControl(session.token,action,fields,true);session.editorNotice=result.message}catch{session.editorNotice='Could not confirm the action. Check the live layout before retrying.'}
       return redirect(res,'/discord-editor?tab='+nextTab+(['editor-apply','editor-apply-selection'].includes(action)&&/^[a-z]{1,20}(?:~(?:small|standard|full)~(?:original|gold|cool|pastel)~(?:plain|emoji))?$/.test(fields.template||'')?'&template='+fields.template+'#template-review':''));
      }
      if (req.method === 'GET') {
        const notice=session.serverControlNotice?.message ?? session.serverControlNotice;
        delete session.serverControlNotice;
        return page(res,renderControls({csrf:session.csrf,notice,esc,guild:guildId}));
      }
      if (req.method !== 'POST') return page(res,'Method not allowed.',405);
      if (req.headers.origin!==origin || req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')
        return page(res,'Invalid request.',403);
      const form=await readManagementForm(req);
      if (!form) return page(res,'Invalid or oversized form.',400);
      const {csrf,action,returnTo,...fields}=form;
      if (typeof csrf!=='string'||!/^[a-f0-9]{64}$/.test(csrf)||!crypto.timingSafeEqual(Buffer.from(csrf),Buffer.from(session.csrf)))
        return page(res,'Refresh and try again.',403);
      const destination=['/discord-members','/discord-roles','/discord-channels','/discord-moderation'].includes(returnTo)?returnTo:'/discord-controls';
      let message;
      try { message=await runControl(session.token,action,fields); }
      catch { message='Could not confirm action. Check Discord before retrying.'; }
      session.serverControlNotice={route:destination,message};
      return redirect(res,destination);
    }
    if (req.method === 'GET') {
      const notice=session.serverControlNotice?.route===url.pathname?session.serverControlNotice.message:null;
      const inventory=renderInventory({url,guild:guildId,esc,owner,ownerId,csrf:session.csrf,notice});
      if(inventory!==null){if(notice)delete session.serverControlNotice;return page(res,inventory);}
    }

    if (manageRoute) {
      const asyncSwitch=req.headers.accept==='application/json';
      const fail=(message,status)=>asyncSwitch?json(res,status,{ok:false,message}):page(res,message,status);
      if (req.headers.origin !== origin || req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded')
        return fail('Invalid management request.',403);
      const form = await readManagementForm(req);
      if (!form) return fail('Invalid or oversized form.',400);
      const {csrf,action,...fields}=form;
      if (typeof csrf !== 'string' || !/^[0-9a-f]{64}$/.test(csrf) ||
          !crypto.timingSafeEqual(Buffer.from(csrf),Buffer.from(session.csrf)))
        return fail('Refresh the page and try again.',403);
      if(action==='staff-policy-save'&&!realOwner)return fail('Only the Discord server owner can change access.',403);
      if (typeof action==='string'&&(action.startsWith('automation-')||action.startsWith('maintenance-')||action==='staff-policy-save'||action==='profile-config'||action==='profile-osrs-config')&&!owner) return fail('Server owner required.',403);
      let redirectTo=managementRoutes.get(action);
      if (!redirectTo) return fail('Unknown management action.',400);
      if(asyncSwitch&&fields.quick!=='1')return fail('Only feature switches support this request.',400);
      if(fields.quick==='1'){
        if(!quickFeatureFormValid(action,fields))return fail('Invalid feature switch.',400);
        redirectTo='/feature-status';
      }
      if(asyncSwitch){
        let feature;try{feature=await websiteFeature()}catch{return fail('Website update incomplete. Refresh and try again.',503)}
        if(typeof feature.featureSwitchCards!=='function')return fail('Install the website update before using live switches.',503);
        const started=Date.now();
        let result;
        try{result=await sendManagement(session.token,action,fields)}
        catch{return json(res,503,{ok:false,uncertain:true,message:'Could not confirm the change. Refresh to check the saved state before retrying.'})}
        let cards=null;try{cards=feature.featureSwitchCards({esc,guild:guildId,owner,management:fs.existsSync(managementSocket),csrf:session.csrf})}catch{}
        return json(res,result.ok?200:409,{ok:result.ok,message:result.message,started,cards});
      }
      let returnQuery=redirectTo==='/automation'&&['automation-welcome','automation-goodbye'].includes(action)?'?feature='+action.slice('automation-'.length):'';if(redirectTo==='/osrs-activity'){returnQuery=activityReturnQuery(fields.returnActivity);delete fields.returnActivity;}
      try {
        session.managementNotice={route:redirectTo,...await sendManagement(session.token,action,fields)};
      } catch {
        session.managementNotice={route:redirectTo,ok:false,message:'Could not confirm the change. Check the current settings before trying again.'};
      }
      return redirect(res,redirectTo+returnQuery);
    }

    if (websitePage) {
      if (!owner) return page(res,'Access restricted.',403);
      return page(res,`<div class="portal-crumb"><a href="/administration-hub">‹ Settings</a></div><h1>Software updates</h1><p>Install available updates in one go.</p>
        <section class="card" id="bundled-update" data-csrf="${session.csrf}">
          <button type="button" disabled>Update everything</button>
          <p role="status">Loading update status…</p>
          <div class="grid">
            <section data-component="Bot"><h2>Discord bot</h2><p>Waiting for check</p>
              <progress max="8" value="0" aria-label="Bot update progress"></progress></section>
            <section data-component="Website"><h2>Website</h2><p>Waiting for check</p>
              <progress max="4" value="0" aria-label="Website update progress"></progress></section>
            <section data-component="Backend"><h2>Backend &amp; management</h2><p>Waiting for check</p>
              <progress max="5" value="0" aria-label="Backend update progress"></progress></section>
          </div>
          <p>Backend updates may restart the website. Sign in again and reopen this page to see the result.</p>
          <details><summary>Update diagnostics</summary><textarea id="update-diagnostics" readonly rows="8" style="width:100%;background:#101113;color:#eee;border:1px solid #4b4030;padding:10px"></textarea><button type="button" id="copy-diagnostics">Copy diagnostics</button></details>
        </section><script src="/website-update.js" defer></script>`);
    }
    const feature = await websiteFeature();
    if (featureRoute) {
      const route = feature.routes[url.pathname];
      let result;if(url.pathname==='/event-calendar'){try{result=await sendManagement(session.token,'clan-read',{kind:'signups'})}catch{result={ok:false,message:'Event signups unavailable.'}}}if(url.pathname==='/member-profiles'){try{result=await sendManagement(session.token,'profile-admin-list',{q:(url.searchParams.get('q')||'').slice(0,50),page:(url.searchParams.get('page')||'1').slice(0,5)})}catch{result={ok:false,message:'Profile service unavailable.'}}}
      if(url.pathname==='/osrs-activity'){try{result=await sendManagement(session.token,'profile-osrs-list',Object.fromEntries(['period','q','page','filter',...(url.searchParams.has('player')?['player']:[])].map(k=>[k,(url.searchParams.get(k)||'').slice(0,60)])))}catch{result={ok:false,message:'OSRS activity service unavailable.'}}}
      const notice = session.managementNotice?.route === url.pathname ? session.managementNotice : null;
      if (notice) delete session.managementNotice;
      if(['/staff-permissions','/backups'].includes(url.pathname)&&!owner)return page(res,'Owner access required.',403);
      const [health,maintenance]=await Promise.all([['/setup-assistant','/system-health','/notifications','/diagnostics'].includes(url.pathname)&&typeof feature.dashboardStatus==='function'?feature.dashboardStatus(guildId):undefined,owner&&['/staff-permissions','/backups','/notifications','/diagnostics'].includes(url.pathname)&&typeof feature.readMaintenance==='function'?feature.readMaintenance(guildId):undefined]);
      return typeof route === 'function'
        ? route({esc,management:fs.existsSync(managementSocket), csrf:session.csrf, notice,owner,manager,guild:guildId,health,maintenance,result,focusFeature:url.pathname==="/automation"?url.searchParams.get("feature"):undefined,updates:owner&&['/notifications','/diagnostics'].includes(url.pathname)?productionUpdateStatus():undefined,
            page:(content,status) => page(res,content,status)})
        : page(res,'Page not found',404);
    }

    let version='';try{version=updateStatus().version}catch{}
    const [health,maintenance]=await Promise.all([typeof feature.dashboardStatus==='function'?feature.dashboardStatus(guildId):undefined,owner&&typeof feature.readMaintenance==='function'?feature.readMaintenance(guildId):undefined]);
    const production=typeof feature.readProductionData==='function'?feature.readProductionData(guildId,owner,health,maintenance,owner?productionUpdateStatus():undefined):undefined;
    return page(res,'<div class="portal-welcome"><div><h1>Dashboard</h1><p>'+esc(guild.name)+' · '+esc(session.user.global_name||session.user.username)+' · '+(guild.owner?'Server owner':'Administrator')+'</p></div>'+(version?'<span class="portal-version">Bot v'+esc(version)+'</span>':'')+'</div>'+feature.dashboard({esc,owner,health,production,guild:guildId}));

  } catch (error) {
    const path=req.url?.split('?')[0]||'/';
    const wantsJSON=path.startsWith('/api/')||req.headers.accept?.includes('application/json');
    if(error instanceof LoginRequired){
      if(wantsJSON)return json(res,401,{error:'Sign in again.',message:'Sign in again.'});
      return page(res,'<h1>Session expired</h1><p>Sign in with Discord to continue.</p><a href="/login">Sign in again</a>',401);
    }
    if(error instanceof MembershipUnavailable){
      const message='Discord could not verify your server access. Please try again shortly.';
      if(wantsJSON)return json(res,503,{error:message,message,ok:false});
      return page(res,'<h1>Temporary connection problem</h1><p>'+message+'</p><p>Your session has not been cleared.</p>'+
        (req.method==='GET'?'<a href="">Retry this page</a>':'<p>This action was not applied.</p><a href="/">Return home</a>'),503);
    }
    console.error('Website request failed');
    if(req.url?.split('?')[0]==='/api/dashboard-status')return json(res,503,{error:'Bot status unavailable.'});
    if (['/api/bot-update','/api/website-update','/api/combined-update'].includes(req.url?.split('?')[0]))
      return json(res,503,{error:'Update status is temporarily unavailable.'});
    if(path==='/auth/discord/callback')return page(res,'<h1>Discord sign-in failed</h1><a href="/login">Try signing in again</a>',503);
    page(res,'<h1>Unable to complete request</h1><p>Please try again shortly.</p><a href="/">Return home</a>',503);
  }
});

server.listen(3000,'127.0.0.1',()=>{
  console.log('Escapers website running on localhost:3000');
});

function memberTools(){
 const root=document.querySelector('[data-member-tool]');
 if(!root||root.hasAttribute('data-paused')||!root.querySelector('output,form,article'))return;
 const q=s=>root.querySelector(s),show=t=>q('output').textContent=t;
 const fmt=x=>x.toLocaleString('en-GB',{maximumFractionDigits:2});
 const pick=a=>a[Math.floor(Math.random()*a.length)];
 const day=Math.floor(Date.now()/86400000);
 const kind=root.dataset.memberTool;
 const el=(tag,label)=>{const n=document.createElement(tag);n.textContent=label;return n};
 const button=(label,fn)=>{const n=el('button',label);n.type='button';n.onclick=fn;return n};
 const search=q('[data-filter]');
 if(search){
  const cards=[...root.querySelectorAll('article')];
  const label=el('label','Show entries'),view=el('select','');
  view.dataset.boardFilter='';
  for(const [id,title] of [['all','All entries'],['open','Open'],['available','Places left'],['mine','My entries'],['past','Closed or past']]){
   if(id==='available'&&!cards.some(a=>a.hasAttribute('data-capacity')))continue;
   const option=el('option',title);option.value=id;view.append(option);
  }
  label.append(view);search.closest('label').after(label);
  const update=()=>{
   let count=0;
   for(const card of cards){
    const open=card.hasAttribute('data-open')&&(!+card.dataset.due||+card.dataset.due>Date.now());
    const visible={all:true,open,available:open&&+card.dataset.capacity>0,mine:card.hasAttribute('data-mine'),past:!open};
    card.hidden=!visible[view.value]||!card.textContent.toLowerCase().includes(search.value.trim().toLowerCase());
    if(!card.hidden)count++;
   }
   show(count+' matching entries');
  };
  search.oninput=view.onchange=update;
  for(const card of cards){
   const due=Number(card.dataset.due);
   if(!Number.isFinite(due)||due<=Date.now()||!card.hasAttribute('data-open'))continue;
   const local=new Date(due).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
   const details=el('details','');details.append(el('summary','Your time · '+local));
   const stamp='<t:'+Math.floor(due/1000)+':F> <t:'+Math.floor(due/1000)+':R>';
   const field=el('input','');field.readOnly=true;field.value=stamp;field.setAttribute('aria-label','Discord timestamp');
   details.append(field,button('Copy Discord time',async()=>{
    try{await navigator.clipboard.writeText(stamp);show('Discord time copied.')}catch{field.select();show('Copy the selected time manually.')}
   }));
   const calendarDate=ms=>new Date(ms).toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
   const title=card.querySelector('h2').textContent.replace(/\\/g,'\\\\').replace(/[\r\n]+/g,' ').replace(/[,;]/g,'\\$&');
   const link=el('a','Save to calendar');link.download='escapers.ics';
   const event=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Escapers//Clan//EN','BEGIN:VEVENT','UID:'+kind+'-'+card.dataset.entry+'@escapers-clan.duckdns.org','DTSTAMP:'+calendarDate(Date.now()),'DTSTART:'+calendarDate(due),'SUMMARY:'+title,'END:VEVENT','END:VCALENDAR',''];
   link.href='data:text/calendar;charset=utf-8,'+encodeURIComponent(event.join('\r\n'));
   details.append(link);card.append(details);
  }
 }
 for(const form of root.querySelectorAll('form')){
  if(form.elements.action?.value==='clan-close')form.onsubmit=e=>{
   if(!confirm('Close this entry? It will stay in the history and cannot be reopened.'))e.preventDefault();
  };
  const date=form.elements.due;
  if(date?.type==='datetime-local'){
   date.min=new Date(Date.now()+120000).toISOString().slice(0,16);
   date.max=new Date(Date.now()+366*86400000).toISOString().slice(0,16);
   const hint=el('small','');date.after(hint);
   date.oninput=()=>{hint.textContent=date.value?'Your time · '+new Date(date.value+'Z').toLocaleString():''};
  }
 }
 const ledger=q('[data-ledger]');
 if(ledger){
  const key='escapers-splits-'+root.dataset.owner,box=q('[data-payments]');
  let rows=[];
  try{const saved=JSON.parse(localStorage.getItem(key));if(Array.isArray(saved))rows=saved.filter(r=>Number.isSafeInteger(r?.gp)&&r.gp>=0&&Array.isArray(r.players)&&r.players.every(p=>typeof p?.name==="string"&&typeof p.paid==="boolean"))}catch{}
  function render(){
   box.replaceChildren();
   for(const row of rows){
    const block=el('section','');block.className='card';
    const total=row.players.filter(p=>!p.paid).length*row.gp;
    block.append(el('h3',row.drop+' · '+fmt(total)+' GP outstanding'));
    for(const p of row.players){
     const line=el('div','');
     line.append(button((p.paid?'Paid ✓ · ':'Mark paid · ')+p.name+' · '+fmt(row.gp)+' GP',()=>{p.paid=!p.paid;save()}));
     block.append(line);
    }
    block.append(button('Remove record',()=>{if(confirm('Remove this split record from this device?')){rows=rows.filter(v=>v!==row);save()}}));
    box.append(block);
   }
  }
  function save(){
   try{localStorage.setItem(key,JSON.stringify(rows));show('Saved on this device.')}catch{show('Storage unavailable. Changes will be lost when you leave.')}
   render();
  }
  if(q('[data-add-split]'))q('[data-add-split]').onclick=()=>{
   const names=q('[data-players]').value.split(',').map(s=>s.trim()).filter(Boolean),drop=q('[data-drop]').value.trim();
   if(!drop||names.length!==Number(ledger.dataset.count)||new Set(names.map(n=>n.toLowerCase())).size!==names.length)return show('Enter a drop and exactly '+ledger.dataset.count+' different player names.');
   rows.unshift({drop,gp:Number(ledger.dataset.gp),players:names.map(name=>({name,paid:false}))});save();q('[data-add-split]').disabled=true;
  };
  render();
 }
 const roll=q('[data-roll]');
 if(roll){
  const pool=roll.dataset.roll.split('|');
  const unit=kind==='skills'?' XP':' kills';
  const target=kind==='skills'?25000:5;
  const challenge=()=>q('[data-challenge]').textContent='Today · '+pool[day%pool.length]+' · '+fmt(target)+unit+'\nThis week · '+pool[Math.floor((day+3)/7)%pool.length]+' · '+fmt(target*5)+unit;
  challenge();
  roll.onclick=()=>q('[data-choice]').textContent=pick(pool)+' · '+fmt(target*pick([1,2,3]))+unit;
 }
 const calc=q('[data-calc]');
 if(calc){
  calc.onsubmit=e=>{
   e.preventDefault();
   const n=key=>Number(calc.elements[key].value);
   if(kind==='pvm'){
    const p=Math.exp(n('kc')*Math.log1p(-1/n('rate')));
    show('Chance of no drop after '+fmt(n('kc'))+' kills · '+(p>0&&p<0.0001?'<0.01':fmt(100*p))+'%\nNext kill · 1 in '+fmt(n('rate'))+' assuming independent rolls.');
   }else{
    let points=0;
    for(let l=1;l<n('level');l++)points+=Math.floor(l+300*2**(l/7));
    const left=Math.max(0,Math.floor(points/4)-n('xp')),actions=Math.ceil(left*10/Math.round(n('gain')*10));
    const units=actions*n('units'),cost=units*n('cost'),net=actions*n('sale')-cost;
    if(![cost,net,units].every(Number.isSafeInteger))return show('These totals are too large. Check your prices and supplies.');
    show(left===0?'Target reached. Choose a higher level.':fmt(left)+' XP left · '+fmt(actions)+' actions\n'+fmt(units)+' supplies · '+fmt(cost)+' GP cost\n'+fmt(net)+' GP net before fees · '+fmt(actions/n('speed'))+' hours\n'+fmt((n('sale')-n('cost')*n('units'))*n('speed'))+' GP per hour before fees');
   }
  };
 }
 if(kind==='trivia'){
  const bank=[
   ['Which skill lets you make runes?','Runecraft','Crafting','Magic'],
   ['What is the next level after 98?','99','100','97'],
   ['Which raid takes place in the desert?','Tombs of Amascut','Theatre of Blood','Chambers of Xeric'],
   ['What do you use to cut a gem?','Chisel','Pestle and mortar','Needle'],
   ['Which skill uses a tinderbox?','Firemaking','Fletching','Hunter'],
   ['Which skill trains with bones at an altar?','Prayer','Slayer','Construction'],
   ['What does NPC stand for?','Non-player character','New player clan','Next player challenge'],
   ['Which skill turns logs into arrow shafts?','Fletching','Woodcutting','Smithing'],
   ['Which skill uses a harpoon?','Fishing','Mining','Farming'],
   ['Which style uses a shortbow?','Ranged','Magic','Melee']
  ];
  let index=day%bank.length;
  function ask(){
   const [question,answer,...others]=bank[index],box=q('[data-answers]');
   q('h2').textContent=question;box.replaceChildren();show('Choose an answer.');
   others.splice(Math.floor(Math.random()*3),0,answer);
   for(const a of others)box.append(button(a,()=>{
    show(a===answer?'Correct!':'The answer is '+answer+'.');
    for(const b of box.children)b.disabled=true;
    box.append(button('Practise another',()=>{index=(index+1)%bank.length;ask()}));
   }));
  }
  ask();
 }
 if(kind==='tourney'){
  const form=q('form'),box=q('[data-rounds]'),key='escapers-bracket-v1-'+root.dataset.owner;
  let history=[];
  function draw(){
   box.replaceChildren();
   if(!history.length)return;
   const round=history.at(-1);
   box.append(el('h2',round.length===1?'Winner · '+round[0]:'Round '+history.length+' · select each winner'));
   if(round.length>1){
    const winners=[];
    const advance=button('Next round',()=>{history.push(winners);draw()});
    advance.disabled=true;
    for(let i=0;i<round.length;i+=2){
     const pair=round.slice(i,i+2),line=el('div','');
     if(pair.length===1){line.textContent=pair[0]+' advances automatically';winners[i/2]=pair[0]}
     else for(const p of pair)line.append(button(p,()=>{
      winners[i/2]=p;
      for(const b of line.children)b.setAttribute('aria-pressed',String(b.textContent===p));
      advance.disabled=winners.filter(Boolean).length!==Math.ceil(round.length/2);
     }));
     box.append(line);
    }
    box.append(advance);
   }
   if(history.length>1)box.append(button('Previous round',()=>{history.pop();draw()}));
   box.append(button('Clear bracket',()=>{if(confirm('Clear this saved bracket?')){history=[];try{localStorage.removeItem(key)}catch{}draw();show('Bracket cleared.')}}));
   try{localStorage.setItem(key,JSON.stringify(history));show('Completed rounds saved on this device.')}catch{show('Storage unavailable. Keep this tab open.')}
  }
  try{let saved=JSON.parse(localStorage.getItem(key));if(Array.isArray(saved)&&saved.length&&saved.length<=7&&saved.every(a=>Array.isArray(a)&&a.length<=64&&a.every(v=>typeof v==='string')))history=saved}catch{}
  draw();
  form.onsubmit=e=>{
   e.preventDefault();
   const names=form.elements.names.value.split(/[,\n]/).map(x=>x.trim()).filter(Boolean);
   const size=Number(form.elements.size.value);
   if(names.length<2||names.length>64||new Set(names.map(x=>x.toLowerCase())).size!==names.length||names.length<=size)return show('Enter 2–64 distinct players and choose a team size smaller than the player count.');
   if(history.length&&!confirm('Replace the saved bracket?'))return;
   for(let i=names.length-1;i;i--){const j=Math.floor(Math.random()*(i+1));[names[i],names[j]]=[names[j],names[i]]}
   const teams=Array.from({length:Math.ceil(names.length/size)},()=>[]);
   names.forEach((n,i)=>teams[i%teams.length].push(n));
   history=[teams.map(t=>t.join(' + '))];draw();
  };
 }
 // Local planners inherit the host page's feature switch. No saved clan data is changed.
 function planner(title,fields,run,caption='Calculate'){
  const details=el('details',''),form=el('form',''),result=el('output','');
  details.className='card';form.className='clan-extra-form';result.setAttribute('aria-live','polite');
  details.append(el('summary',title),form,result);
  const inputs=fields.map(([name,value,min=0,max=1000000000,step=1])=>{
   const label=el('label',name),field=el(value===null?'textarea':'input','');
   if(value===null){field.maxLength=1800;field.placeholder='Alex, Sam, Jo'}
   else{field.type='number';field.min=min;field.max=max;field.step=step;field.value=value}
   field.required=true;label.append(field);form.append(label);return field;
  });
  form.append(el('button',caption));
  form.oninput=()=>{result.textContent=''};
  form.onsubmit=e=>{
   e.preventDefault();
   if(!form.reportValidity())return;
   const answer=run(...inputs.map(i=>i.type==='number'?i.valueAsNumber:i.value));
   result.textContent=answer;
  };
  const list=q('[data-filter]')?.closest('label');
  if(list)list.before(details);else root.append(details);
 }
 const hours=['Hours per day',2,0.25,24,0.25],days=['Days left',7,1,3650];
 const speed=['Kills per hour',20,1,10000],rate=['Drop rate (1 in …)',128,1,10000000];
 if(kind==='pvm'){
  planner('Drop chance target',[rate,['Chance wanted (%)',90,1,99.99,0.01],speed],(n,p,h)=>{
   const kills=n===1?1:Math.ceil(Math.log1p(-p/100)/Math.log1p(-1/n));
   return fmt(kills)+' kills · '+fmt(kills/h)+' hours\nAssumes independent rolls. A drop is never guaranteed by a dry streak.';
  });
  planner('Trip supplies',[['Target kills',100,1,1000000],['Kills per trip',8,1,10000],['Supplies per trip',10,1,10000],['GP per supply',1000]],(k,t,s,g)=>{
   const trips=Math.ceil(k/t),units=trips*s;
   return fmt(trips)+' trips · '+fmt(units)+' supplies\n'+(Number.isSafeInteger(units*g)?fmt(units*g)+' GP for full trips':'Total cost too large. Reduce the target.');
  });
  planner('Boss profit per hour',[speed,['Average loot per kill (GP)',150000],['Cost per kill (GP)',20000],['Players splitting net profit',1,1,100]],(h,g,c,n)=>fmt((g-c)*h)+' GP net per hour · '+fmt((g-c)*h/n)+' GP per player per hour');
 }
 if(kind==='skills'){
  const left=['XP remaining',1000000,1,200000000],pace=['XP per hour',75000,1,200000000];
  planner('Daily XP target',[left,days,hours],(xp,d,h)=>fmt(Math.ceil(xp/d))+' XP per day · '+fmt(Math.ceil(xp/(d*h)))+' XP per hour needed');
  planner('Training schedule',[left,pace,hours],(xp,r,h)=>fmt(xp/r)+' hours · '+fmt(Math.ceil(xp/(r*h)))+' training days');
  planner('Compare training methods',[left,['Method A · XP per hour',50000,1,200000000],['Method A · GP per hour spent',0],['Method B · XP per hour',100000,1,200000000],['Method B · GP per hour spent',200000]],(xp,a,c,b,d)=>{
   const costA=xp/a*c,costB=xp/b*d;
   if(Math.max(costA,costB)>Number.MAX_SAFE_INTEGER)return 'Costs too large. Check both hourly rates.';
   return 'A · '+fmt(xp/a)+' hours · '+fmt(costA)+' GP\nB · '+fmt(xp/b)+' hours · '+fmt(costB)+' GP\nDifference · '+fmt(Math.abs(xp/a-xp/b))+' hours and '+fmt(Math.abs(costA-costB))+' GP';
  });
 }
 if(kind==='kills'||kind==='times'){
  if(kind==='kills')planner('Kill count target',[['Current kills',50],['Target kills',250],speed,days],(a,b,h,d)=>b<=a?'Target reached.':fmt(b-a)+' kills left · '+fmt((b-a)/h)+' hours · '+fmt(Math.ceil((b-a)/d))+' kills per day');
  else planner('Personal best comparison',[['Previous time (seconds)',120,0.01,86400,0.01],['New time (seconds)',110,0.01,86400,0.01]],(a,b)=>a===b?'Time matched.':fmt(Math.abs(a-b))+' seconds '+(a>b?'faster':'slower')+' · '+fmt(Math.abs(a-b)/a*100)+'%');
 }
 if(kind==='tourney'||kind==='nights'){
  planner('Round-robin fixtures',[['Players or teams (2–16), one per line or comma',null]],raw=>{
   const names=raw.split(/[,\n]/).map(x=>x.trim()).filter(Boolean);
   if(names.length<2||names.length>16||new Set(names.map(x=>x.toLowerCase())).size!==names.length)return 'Enter 2–16 distinct names.';
   if(names.length%2)names.push(null);
   const lines=[];
   for(let i=1;i<names.length;i++){
    lines.push('Round '+i);
    for(let j=0;j<names.length/2;j++){
     const a=names[j],b=names.at(-1-j);
     lines.push(a&&b?a+' vs '+b:(a||b)+' rests');
    }
    names.splice(1,0,names.pop());
   }
   return lines.join('\n');
  },'Build fixtures');
 }
 if(kind==='games'||kind==='suggestions'){
  const options=[...root.querySelectorAll('article[data-open] h2')].map(h=>h.textContent);
  if(options.length)planner('Random pick from open entries',[],()=>pick(options),'Pick one');
 }
}
