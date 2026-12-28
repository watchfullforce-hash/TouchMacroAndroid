import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { inventoryLinks, renderInventory, lookupBingoItems } from './server-inventory.mjs';
import { controlLink, renderControls, sendControl, renderBingo, sendBingo, serveBingoItem, renderDiscordEditor } from './server-controls.mjs';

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
const bellMarkup=`<div class="admin-bell" data-admin-bell>
<button type="button" class="ab-trigger" aria-expanded="false" aria-label="Admin notifications" aria-controls="ab-panel" title="Admin notifications">
<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 9a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8M10 20a2.3 2.3 0 0 0 4 0M12 2v1"/></svg><b hidden></b></button>
<section hidden id="ab-panel" aria-label="Admin notifications">
<div class="ab-head"><strong>Notifications</strong><button type="button" data-close aria-label="Close notifications">×</button></div>
<p role="status">Checking for updates…</p><button hidden type="button" data-retry>Try again</button>
<div data-tasks></div>
<div class="ab-foot"><button type="button" data-sound aria-pressed="false">Sound off</button><a href="/notifications">System checks</a></div>
</section>
<aside hidden aria-live="polite"><a></a><button type="button" aria-label="Dismiss notification">×</button></aside>
</div>`;
const bellStyle=`
body.portal .portal-top .admin-bell{position:relative;flex:none;margin-left:auto;color:var(--ink);font:14px/1.4 system-ui;letter-spacing:normal;text-transform:none}
body.portal .portal-top .admin-bell+.portal-account{margin-left:0}
body.portal .portal-top .admin-bell [hidden],body.portal .portal-top .admin-bell[hidden]{display:none!important}
body.portal .portal-top .admin-bell :is(button,a){background:none;color:inherit;border:0;padding:9px 10px;margin:0;text-align:left;font:inherit;font-weight:600;min-height:38px;border-radius:10px;display:flex;align-items:center}
body.portal .portal-top .admin-bell :is(a,button):hover{background:var(--raised);color:var(--gold)}
body.portal .portal-top .admin-bell .ab-trigger{position:relative;justify-content:center;border:1px solid var(--line);width:40px;height:40px;padding:0;background:var(--surface)}
body.portal .portal-top .admin-bell .ab-trigger[aria-expanded=true]{color:var(--gold);border-color:var(--gold)}
.admin-bell b{padding:2px 6px;min-width:21px;line-height:17px;font-size:12px;text-align:center;background:var(--gold);color:var(--gold-text);border-radius:20px}
.admin-bell .ab-trigger b{position:absolute;top:-6px;right:-6px;color:white;background:#c33449;box-shadow:0 0 0 2px var(--canvas)}
body.portal .portal-top .admin-bell :is(section,aside){position:absolute;right:0;top:calc(100% + 12px);width:min(360px,calc(100vw - 24px));max-height:calc(100dvh - 150px);overflow:auto;overscroll-behavior:contain;background:var(--surface);border:1px solid var(--line);box-shadow:0 14px 45px #0007;border-radius:16px;padding:12px;z-index:50;white-space:normal;overflow-wrap:anywhere}
body.portal .portal-top .admin-bell :is(.ab-head,.ab-foot,aside,[data-tasks] a){display:flex;align-items:center;justify-content:space-between;gap:10px}
body.portal .portal-top .admin-bell aside{border-left:4px solid var(--gold);padding:7px}
.admin-bell .ab-head strong{font-size:18px;margin-left:8px}
body.portal .portal-top .admin-bell [aria-label*="notification"]:is([data-close],aside button){font-size:24px;padding:0 10px}
body.portal .portal-top .admin-bell p{margin:0 8px 10px;color:var(--muted);font-size:14px}
body.portal .portal-top .admin-bell small{display:block;color:var(--muted);font-weight:400;font-size:13px;margin-top:3px}
body.portal .portal-top .admin-bell .ab-foot{font-size:13px;color:var(--gold);border-top:1px solid var(--line);padding-top:8px;margin-top:8px}
body.portal .portal-top .admin-bell .ab-foot button{border:1px solid var(--line)}
@media(max-width:800px){body.portal .portal-top .admin-bell :is(section,aside){position:fixed;right:12px;top:calc(var(--portal-header-height,60px) + 6px)}}
@media(max-width:490px){body.portal .portal-top-inner:has(.admin-bell) .portal-brand span:nth-child(2){display:none}body.portal .portal-top-inner:has(.admin-bell) .portal-account{max-width:26%}}
@media(prefers-reduced-motion:no-preference){.admin-bell aside,.admin-bell .ab-trigger b{animation:ab-in .2s ease-out}@keyframes ab-in{from{opacity:0;transform:translateY(-5px)}}}
`;
function adminAttention(data,guild,now=Date.now()){
 if(data?.schema!==1||data.guild!==guild||!Number.isFinite(data.generated)||data.generated>now+30000||now-data.generated>180000||!Array.isArray(data.attention))return null;
 const rows=[];
 for(const task of data.attention){
  if(!task||!Number.isSafeInteger(task.count)||task.count<1||!/^[a-f0-9]{20}$/.test(task.revision))return null;
  const {type,event,count,revision}=task;
  if(type==='application'){
   rows.push({key:type,count,revision,title:'Clan recruitment',action:'Review applications',href:'/recruitment'});
   continue;
  }
  if(!/^[a-f0-9]{24}$/.test(event)||typeof task.title!=='string')return null;
  const link='/bingo?event='+event+'&step=';
  const item=type==='proof'?['Review screenshots','manage#review-drops']:type==='signup'?['Assign players','teams#waiting-players']:type==='sync'?['Check Discord sync','send#discord-status']:null;
  if(!item)return null;
  rows.push({key:type+event,count,revision,title:task.title.slice(0,80),action:item[0],href:link+item[1]});
 }
 return {rows:rows.sort((a,b)=>Number(b.key.startsWith('proof'))-Number(a.key.startsWith('proof')))};
}
function adminBell(){
 const box=document.querySelector('[data-admin-bell]');
 if(!box)return;
 const bell=box.querySelector('button'),badge=bell.querySelector('b'),panel=box.querySelector('section'),list=box.querySelector('[data-tasks]'),status=box.querySelector('[role=status]');
 const toast=box.querySelector('aside'),sound=box.querySelector('[data-sound]'),retry=box.querySelector('[data-retry]');
 const key='escapers.attention.'+document.documentElement.dataset.preference;
 let timer,busy=false,context,last='',stopped=false,known={};
 function read(name,fallback){try{return JSON.parse(localStorage.getItem(key+name))??fallback}catch{return fallback}}
 function save(name,value){try{localStorage.setItem(key+name,JSON.stringify(value))}catch{}}
 function tone(){
  if(!context||context.state!=='running')return;
  const osc=context.createOscillator(),gain=context.createGain(),now=context.currentTime;
  osc.frequency.value=740;gain.gain.value=.001;gain.gain.exponentialRampToValueAtTime(.07,now+.02);gain.gain.exponentialRampToValueAtTime(.001,now+.33);
  osc.connect(gain);gain.connect(context.destination);osc.start();osc.stop(now+.35);
 }
 function setSound(on){sound.setAttribute('aria-pressed',String(on));sound.textContent=on?'Sound on':'Sound off'}
 setSound(read('.sound',false)===true);
 async function unlock(){
  try{context??=new AudioContext();await context.resume()}catch{setSound(false);save('.sound',false);sound.textContent='Sound unavailable'}
 }
 document.addEventListener('pointerdown',()=>{if(read('.sound',false)&&context?.state!=='running')void unlock()},{passive:true});
 sound.onclick=async()=>{
  const on=sound.getAttribute('aria-pressed')!=='true';
  setSound(on);save('.sound',on);if(on){await unlock();tone()}
 };
 function close(){panel.hidden=true;bell.setAttribute('aria-expanded','false')}
 function hide(){toast.hidden=true;clearTimeout(timer)}
 function show(rows){
  const total=rows.reduce((sum,r)=>sum+r.count,0);
  const prior=read('.seen',known),updates=rows.filter(r=>!prior[r.key]||r.count>prior[r.key].count||r.count===prior[r.key].count&&r.revision!==prior[r.key].revision);
  known=Object.fromEntries(rows.map(r=>[r.key,{count:r.count,revision:r.revision}]));
  save('.seen',known);
  badge.hidden=!total;badge.textContent=total>99?'99+':String(total);
  bell.setAttribute('aria-label','Admin notifications, '+total+' pending');
  status.textContent=total?total+(total===1?' action needs attention':' actions need attention'):'You’re all caught up';
  retry.hidden=true;
  const signature=JSON.stringify(rows);
  if(signature!==last){
   last=signature;
   const links=rows.map(r=>{
    const a=document.createElement('a'),label=document.createElement('span'),title=document.createElement('small'),n=document.createElement('b');
    a.href=r.href;label.textContent=r.action;title.textContent=r.title;n.textContent=r.count;label.append(title);a.append(label,n);return a;
   });
   list.replaceChildren(...links);
   if(!toast.hidden&&!rows.some(r=>r.href===toast.querySelector('a').getAttribute('href')))hide();
  }
  if(updates.length&&panel.hidden&&!document.hidden){
   const r=updates[0],link=toast.querySelector('a');
   link.textContent=r.action+' · '+r.title+(updates.length>1?' +'+(updates.length-1)+' more':'');
   link.href=r.href;clearTimeout(timer);toast.hidden=false;timer=setTimeout(hide,7000);
   if(read('.sound',false))tone();
  }
 }
 async function check(){
  if(busy||stopped||document.hidden)return;
  busy=true;
  try{
   const response=await fetch('/api/admin-attention',{cache:'no-store',signal:AbortSignal.timeout(10000)});
   if(response.status===401||response.status===403){
    stopped=true;hide();close();box.hidden=true;list.replaceChildren();return;
   }
   if(!response.ok)throw Error();
   const {rows}=await response.json();
   if(!document.hidden)show(rows);
  }catch{
   status.textContent='Couldn’t check for updates. Showing last known actions.';
   retry.hidden=false;
   if(!last){badge.hidden=false;badge.textContent='!'}
  }finally{busy=false}
 }
 bell.onclick=()=>{
  if(!panel.hidden){close();return}
  hide();panel.hidden=false;bell.setAttribute('aria-expanded','true');
  document.querySelector('.portal-account')?.removeAttribute('open');
  check();
 };
 box.querySelector('[data-close]').onclick=()=>{close();bell.focus()};
 toast.querySelector('button').onclick=hide;retry.onclick=check;
 document.addEventListener('click',e=>{if(!box.contains(e.target))close()});
 document.addEventListener('focusin',e=>{if(!box.contains(e.target))close()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){close();bell.focus()}});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();else hide()});
 window.addEventListener('pageshow',e=>{if(e.persisted)check()});
 check();setInterval(check,30000);
}
function portalHeader(ctx){
 const brand='<a class="portal-brand" href="'+(ctx?.admin?'/':ctx?'/bingo':'/')+'"><span class="portal-mark">E</span><span>Escapers</span></a>';
 if(!ctx)return '<header class="portal-top"><div class="portal-top-inner">'+brand+'</div></header>';
 const menu=ctx.admin?'<button class="portal-menu-toggle" type="button" aria-label="Toggle navigation menu" aria-controls="portal-sidebar" aria-expanded="true">'+portalIcon('menu')+'<span>Menu</span></button>':'';
 return '<header class="portal-top"><div class="portal-top-inner">'+menu+brand+(ctx.admin?'<button type="button" class="portal-find-tool" aria-label="Find a tool" title="Find a tool (Ctrl+K)"><svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><span>Find a tool</span></button>':'')+'<span class="portal-server">'+esc(ctx.server||(ctx.admin?'Clan portal':'Bingo'))+'</span>'+(ctx.admin?bellMarkup:'')+'<details class="portal-account"><summary aria-label="Account menu">'+esc(ctx.name||'Account')+'</summary><div><small>'+(ctx.guest?'Bingo guest</small><a href="/bingo">My Bingo events</a>':esc(ctx.owner?'Server owner':ctx.admin?'Administrator':'Clan member')+'</small><a href="/my-profile">My clan profile</a>')+'<button type="button" data-appearance>Appearance</button><form method="post" action="/logout"><button type="submit">Sign out</button></form></div></details></div></header>';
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
const portalControlsScript="(()=>{\n const routine=new Set(['community-xp','community-birthday','community-tickets','expansion-economy','expansion-voice','expansion-invites','rule-save','profile-config','profile-claim','profile-osrs-config','profile-osrs-absence']);\n const numberNames=new Set(['threshold','raidCount','rewardLevel','daily','cooldown','points','inactiveDays','approvalDays','warning','inactive','days','slowmode','limit','position']);\n const discreteNames=new Set(['threshold','window','minutes']);\n const choiceNames=new Set(['size','teams','repeat','weekday']);\n const optionalFields={'community-xp':['channel','role','rewardLevel'],'community-birthday':['channel'],'community-tickets':['channel','category'],'expansion-economy':['daily'],'expansion-voice':['lobby'],'events-schedule':['minutes'],'report-schedule':['weekday','time'],'staff-events-schedule':['minutes'],'staff-report-schedule':['weekday','time'],'automation-welcome':['channel','message'],'automation-goodbye':['channel','message'],'automation-role':['role'],'automation-commands':['channel'],'automation-spam':['channel','threshold','window','mode']};\n const draftActions=new Set(['community-embed','community-schedule','community-poll','community-warn','automation-command-save','automation-reaction-save','profile-claim','staff-events-schedule','staff-report-schedule','bingo-tile','bingo-team','bingo-title','profile-osrs-absence']);\n const configActions=new Set(['events-schedule','report-schedule','loot-mode','automation-welcome','automation-goodbye','automation-role','automation-commands','automation-reaction-toggle','automation-spam','onboarding-save','community-moderation','community-xp','community-birthday','community-tickets','expansion-economy','expansion-voice','expansion-invites','rule-save','bingo-discord','profile-config','profile-osrs-config']);\n let controlId=0;const dirtyForms=new Set();\n const all=(root,q)=>[...root.querySelectorAll(q)];\n const make=(tag,cls)=>{const el=document.createElement(tag);if(cls)el.className=cls;return el};\n const openAncestors=el=>{for(let node=el;node;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true};\n let dirtyBar=null;\n function showDirty(){\n  if(!dirtyBar&&dirtyForms.size){const main=document.querySelector('main');if(!main)return;dirtyBar=make('div','portal-unsaved-summary');dirtyBar.setAttribute('role','status');const label=make('span'),button=make('button');label.setAttribute('data-dirty-count','');button.type='button';button.textContent='Review changes';button.addEventListener('click',()=>{const f=dirtyForms.values().next().value;if(!f)return;openAncestors(f);const note=f.querySelector('.portal-save-note')||f;note.tabIndex=-1;note.scrollIntoView?.({block:'center',behavior:'auto'});note.focus({preventScroll:true});});dirtyBar.append(label,button);const heading=main.querySelector('h1');if(heading)heading.after(dirtyBar);else main.prepend(dirtyBar);}\n  if(dirtyBar){dirtyBar.hidden=!dirtyForms.size;dirtyBar.querySelector('[data-dirty-count]').textContent=dirtyForms.size+' '+(dirtyForms.size===1?'form has':'forms have')+' unsaved changes';}\n }\n const modeBar=document.querySelector('.portal-mode-bar');\n let mode='simple';\n if(modeBar){try{if(localStorage.getItem('escapers-interface-mode')==='advanced')mode='advanced'}catch{}modeBar.hidden=false;}\n const modePanels=new Set();\n function applyMode(next,save=false){\n  mode=next==='advanced'?'advanced':'simple';\n  if(modeBar){document.body.dataset.portalMode=mode;for(const b of all(modeBar,'[data-portal-mode]'))b.setAttribute('aria-pressed',String(b.dataset.portalMode===mode));if(save)try{localStorage.setItem('escapers-interface-mode',mode)}catch{}}\n  for(const update of modePanels)update();\n }\n if(modeBar){for(const b of all(modeBar,'[data-portal-mode]'))b.addEventListener('click',()=>applyMode(b.dataset.portalMode,true));for(const panel of all(document,'details[data-advanced-panel]'))modePanels.add(()=>{panel.open=mode==='advanced'});applyMode(mode);}\n const guideSteps={\n  'automation-welcome':[['enabled','Enable or disable welcome messages'],['channel','Choose the destination channel'],['message','Write your welcome message']],\n  'automation-goodbye':[['enabled','Enable or disable goodbye messages'],['channel','Choose the destination channel'],['message','Write your goodbye message']],\n  'automation-role':[['enabled','Enable or disable automatic roles'],['role','Choose the role for new members']],\n  'community-birthday':[['enabled','Enable or disable birthdays'],['channel','Choose the announcement channel']],\n  'events-schedule':[['enabled','Enable or pause event updates'],['minutes','Choose the refresh interval']],\n  'report-schedule':[['enabled','Enable or pause reports'],['weekday','Choose a posting day'],['time','Choose the UK posting time']],\n  'profile-osrs-config':[['enabled','Enable or disable OSRS tracking'],['warning','Choose the low activity threshold'],['inactive','Choose the inactivity review threshold']]\n };\n function addGuide(form,action){\n  if(!modeBar||!guideSteps[action])return;\n  const steps=guideSteps[action].map(([name,title])=>({title,field:form.querySelector('[name=\"'+name+'\"]')})).filter(x=>x.field);\n  const submit=form.querySelector('button[type=\"submit\"]');if(!steps.length||!submit)return;\n  const launch=make('button','portal-guide-launch'),panel=make('div','portal-guide-panel'),heading=make('strong'),progress=make('progress'),text=make('p'),buttons=make('div','portal-guide-buttons'),back=make('button'),next=make('button'),exit=make('button');\n  launch.type=back.type=next.type=exit.type='button';launch.textContent='Guide me through setup';back.textContent='Back';exit.textContent='Close guide';progress.max=steps.length+1;progress.setAttribute('aria-label','Setup guide progress');panel.hidden=true;panel.setAttribute('aria-label','Guided setup');buttons.append(back,next,exit);panel.append(heading,progress,text,buttons);form.prepend(launch,panel);\n  let index=0,target=null;\n  function clear(){target?.classList.remove('portal-guided-target');target=null;}\n  function show(focus=false){clear();const final=index===steps.length;heading.textContent='Step '+(index+1)+' of '+(steps.length+1);progress.value=index+1;text.textContent=final?'Review your choices. Use the original Save button to apply them. Nothing has been saved yet.':steps[index].title;back.disabled=index===0;next.textContent=final?'Finish guide':'Next';const field=final?submit:steps[index].field;target=field.closest('label')||field;openAncestors(target);for(let p=target;p&&p!==form;p=p.parentElement)if(p.hidden&&p.matches('[data-profile-options],[data-osrs-thresholds]'))p.hidden=false;target.classList.add('portal-guided-target');if(focus){target.scrollIntoView?.({block:'center',behavior:'auto'});}}\n  function close(){clear();panel.hidden=true;launch.hidden=false;launch.focus();}\n  launch.addEventListener('click',()=>{index=0;launch.hidden=true;panel.hidden=false;show(true)});back.addEventListener('click',()=>{if(index>0){index--;show(true)}});next.addEventListener('click',()=>{if(index===steps.length){close();submit.focus();return}index++;show(true)});exit.addEventListener('click',close);form.addEventListener('reset',()=>{if(!panel.hidden)close()});\n }\n const errors=new WeakMap();\n function clearError(form){const msg=errors.get(form);if(msg){msg.hidden=true;msg.textContent='';} }\n function validationError(field){\n  const form=field.form;if(!form||!form.matches(formSelector))return;\n  openAncestors(field);const wrapper=field.closest('[hidden]');if(wrapper&&wrapper.matches('[data-osrs-thresholds],[data-profile-options]'))wrapper.hidden=false;\n  let msg=errors.get(form);if(!msg){msg=make('p','portal-validation-note');msg.setAttribute('role','alert');const submit=form.querySelector('button[type=\"submit\"]');if(submit)submit.before(msg);else form.append(msg);errors.set(form,msg);}\n  if(msg.hidden||!msg.textContent){const label=fieldLabel(field,field.name==='confirm'?'Confirmation':field.name||'Required setting');msg.textContent='Check '+label.replace(/:$/,'')+': '+(field.validationMessage||'Enter a valid value.');msg.hidden=false;}\n }\n\n const labelText=(el,fallback)=>{const l=el.closest('label');return l?[...l.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent.trim()).filter(Boolean).join(' ')||fallback:fallback};\n const fieldLabel=(el,fallback)=>el.getAttribute('aria-label')||labelText(el,fallback);\n const searchNames=new Set(['channel','role','user','member','category','source','lobby','guest','verified','clanmember','recruit','verifyChannel','applyChannel','review','staff','rewardRole','target','parent','targetRole','item','bit']);\n function addSelectSearch(select){\n  if(!searchNames.has(select.name)||select.disabled||select.multiple||select.options.length<9)return;\n  const wrap=make('div','portal-choice-search'),head=make('button','portal-choice-open'),panel=make('div','portal-choice-panel'),input=make('input'),results=make('div','portal-choice-results'),status=make('p','portal-choice-status');\n  head.type='button';head.textContent='Find '+fieldLabel(select,'an option').toLowerCase();head.setAttribute('aria-expanded','false');panel.hidden=true;\n  input.type='search';input.placeholder='Type a name…';input.setAttribute('aria-label','Search '+fieldLabel(select,'options'));input.autocomplete='off';input.maxLength=80;\n  status.setAttribute('role','status');panel.append(input,status,results);wrap.append(head,panel);\n  const label=select.closest('label');(label||select).after(wrap);\n  const render=()=>{results.replaceChildren();const q=input.value.trim().toLowerCase(),matches=[...select.options].filter(o=>o.value&&!o.disabled&&!o.parentElement?.disabled&&(!q||o.textContent.toLowerCase().includes(q)));status.textContent=matches.length?matches.length+' matching options'+(matches.length>8?' · showing first 8':''):'No matching options';for(const o of matches.slice(0,8)){const b=make('button');b.type='button';b.textContent=o.textContent;b.setAttribute('aria-pressed',String(o.selected));b.addEventListener('click',()=>{select.value=o.value;select.dispatchEvent(new Event('change',{bubbles:true}));panel.hidden=true;head.setAttribute('aria-expanded','false');head.focus();});results.append(b)}};\n  head.addEventListener('click',()=>{panel.hidden=!panel.hidden;head.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden){input.value='';render();input.focus()}});\n  input.addEventListener('input',render);input.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();if(e.key==='Escape'){panel.hidden=true;head.setAttribute('aria-expanded','false');head.focus()}});\n  select.addEventListener('change',()=>{if(!panel.hidden)render()});\n  select.form?.addEventListener('reset',()=>{panel.hidden=true;head.setAttribute('aria-expanded','false');input.value=''});\n }\n const enhanced=new WeakSet(),formSelector='main form[action=\"/manage\"],main form[action=\"/bingo\"],main form[action=\"/my-profile\"],main form[action=\"/staff-workspace\"],main form[action=\"/discord-controls\"]';\n function enhanceForm(form){\n  if(enhanced.has(form)||form.classList.contains('feature-switch-form'))return;enhanced.add(form);\n  const action=form.querySelector('input[name=\"action\"]')?.value;\n  const syncs=[];\n  for(const select of all(form,'select')){\n   if(select.disabled||select.multiple)continue;\n   addSelectSearch(select);\n   if(select.options.length>8)continue;\n   const options=[...select.options],values=options.map(o=>o.value);\n   if(['enabled','raid','track','announcements','activity','promotion','hoist','mentionable','nsfw'].includes(select.name)&&values.length===2&&values.includes('0')&&values.includes('1')&&['0','1'].includes(select.value)){\n    const wrap=make('span','portal-toggle-wrap'),check=make('input','portal-toggle-input'),track=make('span','portal-toggle-track'),state=make('span','portal-toggle-state');\n    check.type='checkbox';check.setAttribute('aria-label',fieldLabel(select,select.name));\n    const isSwitch=['enabled','activity','promotion'].includes(select.name);\n    if(isSwitch)check.setAttribute('role','switch');else wrap.classList.add('portal-checkbox-wrap');\n    track.setAttribute('aria-hidden','true');state.setAttribute('aria-hidden','true');\n    wrap.append(check,track,state);\n    select.after(wrap);select.hidden=true;\n    const label=select.closest('label');\n    if(label){do{check.id='portal-switch-'+(++controlId)}while(document.getElementById(check.id)!==check);label.htmlFor=check.id;}\n    else{track.addEventListener('click',()=>check.click());state.addEventListener('click',()=>check.click());}\n    const sync=()=>{check.checked=select.value==='1';state.textContent=check.checked?'On':'Off';wrap.classList.toggle('is-on',check.checked)};\n    check.addEventListener('change',()=>{select.value=check.checked?'1':'0';sync();select.dispatchEvent(new Event('change',{bubbles:true}))});\n    select.addEventListener('change',sync);sync();syncs.push(sync);\n   }else if(choiceNames.has(select.name)&&values.length>=2&&values.length<=7&&values.every(v=>v!=='' )&&options.every(o=>!o.disabled&&!o.parentElement?.disabled)&&!select.required&&select.selectedIndex>=0){\n    const choices=make('span','portal-choice-chips');choices.setAttribute('role','group');choices.setAttribute('aria-label',fieldLabel(select,select.name));\n    const buttons=options.map((o,i)=>{const b=make('button');b.type='button';b.textContent=o.textContent;b.addEventListener('click',()=>{select.selectedIndex=i;select.dispatchEvent(new Event('change',{bubbles:true}))});choices.append(b);return b;});\n    select.after(choices);select.hidden=true;\n    const sync=()=>buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===select.selectedIndex)));\n    select.addEventListener('change',sync);sync();syncs.push(sync);\n   }else if(discreteNames.has(select.name)&&values.length>=2&&values.length<=8&&values.every(v=>/^\\d+$/.test(v))&&select.selectedIndex>=0){\n    const wrap=make('span','portal-range-wrap'),range=make('input','portal-range'),out=make('output','portal-range-value');\n    range.type='range';range.min='0';range.max=String(values.length-1);range.step='1';range.setAttribute('aria-label',fieldLabel(select,select.name));\n    wrap.append(range,out);select.after(wrap);select.hidden=true;\n    const sync=()=>{range.value=String(select.selectedIndex);const label=select.options[select.selectedIndex]?.textContent||'';out.textContent=label;range.setAttribute('aria-valuetext',label)};\n    range.addEventListener('input',()=>{select.selectedIndex=Number(range.value);sync();select.dispatchEvent(new Event('change',{bubbles:true}))});\n    select.addEventListener('change',sync);sync();syncs.push(sync);\n   }\n  }\n  for(const input of all(form,'input[type=\"number\"]')){\n   if(input.disabled||!numberNames.has(input.name)||!input.hasAttribute('min')||!input.hasAttribute('max'))continue;\n   const min=Number(input.min),max=Number(input.max),v=Number(input.value);\n   if(!input.value||!Number.isSafeInteger(v)||!Number.isSafeInteger(min)||!Number.isSafeInteger(max)||max<=min||v<min||v>max||input.step==='any')continue;\n   const wrap=make('span','portal-range-wrap portal-compact-range'),range=make('input','portal-range');\n   range.type='range';range.min=input.min;range.max=input.max;range.step=input.step||'1';range.setAttribute('aria-label',fieldLabel(input,input.name)+' slider');\n   input.before(wrap);wrap.append(range,input);\n   const sync=()=>{if(input.value&&input.validity.valid&&Number(input.value)>=min&&Number(input.value)<=max)range.value=input.value;range.setAttribute('aria-valuetext',range.value)};\n   range.addEventListener('input',()=>{input.value=range.value;sync();input.dispatchEvent(new Event('input',{bubbles:true}))});\n   input.addEventListener('input',sync);input.addEventListener('change',sync);sync();syncs.push(sync);\n  }\n  for(const input of all(form,'input[list]')){\n   const list=document.getElementById(input.getAttribute('list'));if(!list||!list.options.length)continue;\n   const box=make('div','portal-choice-search'),head=make('button','portal-choice-open'),panel=make('div','portal-choice-panel'),q=make('input'),results=make('div','portal-choice-results'),status=make('p','portal-choice-status'),picked=make('small','portal-field-help');\n   head.type='button';head.textContent='Choose by name';head.setAttribute('aria-expanded','false');panel.hidden=true;q.type='search';q.placeholder='Search names…';q.setAttribute('aria-label','Search '+fieldLabel(input,'options'));q.maxLength=80;status.setAttribute('role','status');panel.append(q,status,results);box.append(head,picked,panel);(input.closest('label')||input).after(box);\n   const lookup=()=>{const selected=[...list.options].find(o=>o.value===input.value);picked.textContent=selected?(selected.label||selected.value):input.value?'ID entered manually':'No selection';};\n   const render=()=>{results.replaceChildren();const term=q.value.trim().toLowerCase(),matches=[...list.options].filter(o=>(o.label+' '+o.value).toLowerCase().includes(term));status.textContent=matches.length+' matches'+(matches.length>8?' · first 8 shown':'');for(const o of matches.slice(0,8)){const btn=make('button');btn.type='button';btn.textContent=o.label||o.value;btn.addEventListener('click',()=>{input.value=o.value;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));panel.hidden=true;head.setAttribute('aria-expanded','false');head.focus()});results.append(btn)}};\n   head.addEventListener('click',()=>{panel.hidden=!panel.hidden;head.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden){q.value='';render();q.focus()}});q.addEventListener('input',render);q.addEventListener('keydown',e=>{if(e.key==='Enter')e.preventDefault();if(e.key==='Escape'){panel.hidden=true;head.setAttribute('aria-expanded','false');head.focus()}});input.addEventListener('input',lookup);form.addEventListener('reset',()=>queueMicrotask(lookup));lookup();\n  }\n  if(action==='bingo-create'||action==='bingo-configure'){\n   const out=form.querySelector('[data-bingo-estimate]'),size=form.querySelector('[name=\"size\"]'),points=form.querySelector('[name=\"points\"]');\n   if(out&&size&&points){const update=()=>{const n=Number(size.value),p=Number(points.value);out.textContent=Number.isInteger(n)&&n>=3&&n<=7&&points.value&&points.validity.valid?n*n+' tiles · '+n*n*p+' possible points per team':'Enter valid board options.'};form.addEventListener('input',update);form.addEventListener('change',update);form.addEventListener('reset',()=>queueMicrotask(update));update();}\n  }\n  const helps={guest:'Given to new members when they join.',verified:'Granted after verification.',clanmember:'Main membership role given after acceptance.',recruit:'Additional recruit role given after acceptance.',verifyChannel:'Where the Verify button is published.',applyChannel:'Where members apply to join.',category:'Choose the category for private tickets or channels.',hoist:'Show this role separately in the Discord member list.',mentionable:'Allow members to mention the role; Discord permissions still apply.',nsfw:'Mark this channel as age restricted.',slowmode:'Delay between messages; zero disables it.',points:'Points awarded for a completed Bingo tile.',role:'Choose an existing Discord role. Protected roles are checked on the server.'};\n  for(const field of all(form,'select[name],input[name]')){if(field.type==='hidden'||!helps[field.name])continue;const label=field.closest('label');if(!label||label.querySelector('.portal-field-help'))continue;const note=make('small','portal-field-help');note.textContent=helps[field.name];label.append(note);}\n  // Collapse only known, independent optional settings. Native fields keep their\n  // names, validation and values, including when a feature is switched off.\n  if(optionalFields[action]){\n   const enabled=form.querySelector('select[name=\"enabled\"]'),labels=[...new Set(optionalFields[action].map(name=>form.querySelector('[name=\"'+name+'\"]')?.closest('label')).filter(Boolean))];\n   if(enabled&&labels.length&&labels.every(l=>l.parentElement===labels[0].parentElement&&!l.querySelector('[name=\"enabled\"]'))){\n    const panel=make('details','portal-optional-settings'),summary=make('summary');summary.textContent='Optional settings';panel.append(summary);labels[0].before(panel);\n    for(const label of labels){const picker=label.nextElementSibling?.classList.contains('portal-choice-search')?label.nextElementSibling:null;panel.append(label);if(picker)panel.append(picker);}\n    const sync=()=>{panel.open=mode==='advanced'||enabled.value==='1'||labels.some(l=>all(l,'input,select,textarea').some(el=>el.willValidate&&!el.validity.valid));summary.textContent=panel.open?'Feature settings':'Optional settings (saved values retained)'};\n    enabled.addEventListener('change',sync);form.addEventListener('reset',()=>queueMicrotask(sync));modePanels.add(sync);sync();\n   }\n  }\n  if(action==='profile-osrs-config'){\n   const enabled=form.querySelector('select[name=\"enabled\"]'),group=form.querySelector('[data-osrs-thresholds]'),warning=form.querySelector('[name=\"warning\"]'),inactive=form.querySelector('[name=\"inactive\"]'),message=form.querySelector('[data-osrs-threshold-message]');\n   if(enabled&&group&&warning&&inactive&&message){const update=()=>{group.hidden=mode!=='advanced'&&enabled.value!=='1';const bad=Number(warning.value)>=Number(inactive.value);inactive.setCustomValidity(bad?'Choose an inactivity threshold greater than the warning threshold.':'');message.textContent=bad?'Inactivity must be longer than the low activity threshold.':'Low activity after '+warning.value+' days · review after '+inactive.value+' days.';if(bad)group.hidden=false;};form.addEventListener('input',update);form.addEventListener('change',update);form.addEventListener('reset',()=>queueMicrotask(update));modePanels.add(update);update();}\n  }\n  if(action==='profile-osrs-absence'){\n   const presets=form.querySelector('[data-osrs-presets]'),days=form.querySelector('input[name=\"days\"][type=\"number\"]');\n   if(presets&&days){const buttons=all(presets,'button[data-days]'),update=()=>buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.days===days.value)));presets.hidden=false;for(const b of buttons)b.addEventListener('click',()=>{days.value=b.dataset.days;days.dispatchEvent(new Event('input',{bubbles:true}));days.dispatchEvent(new Event('change',{bubbles:true}));});days.addEventListener('input',update);days.addEventListener('change',update);form.addEventListener('reset',()=>queueMicrotask(update));update();}\n  }\n  if(action==='profile-config'){\n   const syncProfileOptions=()=>{for(const group of all(form,'[data-profile-options]')){const select=form.querySelector('select[name=\"'+group.dataset.profileOptions+'\"]');group.hidden=select?.value!=='1';}};\n   form.addEventListener('change',syncProfileOptions);form.addEventListener('reset',()=>queueMicrotask(syncProfileOptions));syncProfileOptions();\n  }\n  if(routine.has(action)){\n   const original=form.querySelector('input[name=\"confirm\"][pattern=\"CONFIRM\"]');\n   if(original&&!original.disabled){\n    const label=original.closest('label');\n    if(label){\n     const replacement=make('label','portal-acknowledge'),check=make('input'),text=make('span');\n     check.type='checkbox';check.required=true;text.textContent='I have checked these settings and want to save them.';\n     replacement.append(check,text);label.after(replacement);label.hidden=true;original.required=false;\n     const sync=()=>{original.value=check.checked?'CONFIRM':''};\n     check.addEventListener('change',sync);sync();syncs.push(sync);\n    }\n   }\n  }\n  if(configActions.has(action)||draftActions.has(action)){\n   const note=make('p','portal-save-note');note.textContent=draftActions.has(action)?'Nothing is sent or applied until you submit.':'Changes take effect only when you save.';note.setAttribute('role','status');\n   const button=form.querySelector('button[type=\"submit\"]');if(button)button.before(note);else form.append(note);\n   const originalValues=()=>JSON.stringify([...new FormData(form)].filter(([key])=>!['csrf','action','confirm'].includes(key)));\n   const baseline=originalValues(),undo=make('button','portal-undo');\n   const enabled=form.querySelector('select[name=\"enabled\"]'),panel=form.closest('details'),summary=panel?.querySelector(':scope > summary');\n   let draftStatus=null;\n   if(enabled&&summary&&configActions.has(action)&&['0','1'].includes(enabled.value)){draftStatus=make('small','portal-draft-state');draftStatus.hidden=true;summary.append(draftStatus);}\nundo.type='button';undo.textContent='Discard changes';undo.hidden=true;note.after(undo);\n   const changed=()=>{const dirty=originalValues()!==baseline;dirty?dirtyForms.add(form):dirtyForms.delete(form);note.textContent=dirty?(draftActions.has(action)?'Unsaved draft — review before submitting.':'Unsaved changes — save to apply.'):(draftActions.has(action)?'Nothing is sent or applied until you submit.':'Changes take effect only when you save.');note.classList.toggle('unsaved',dirty);undo.hidden=!dirty;form.classList.toggle('portal-form-dirty',dirty);if(draftStatus){draftStatus.hidden=!dirty;draftStatus.textContent='Unsaved · '+(enabled.value==='1'?'On':'Off')}showDirty()};\n   undo.addEventListener('click',()=>form.reset());\n   form.addEventListener('input',changed);form.addEventListener('change',changed);\n   form.addEventListener('submit',e=>{if(e.defaultPrevented)return;dirtyForms.delete(form);showDirty();note.textContent=draftActions.has(action)?'Submitting…':'Submitting settings…';note.classList.remove('unsaved');undo.hidden=true;form.classList.remove('portal-form-dirty');if(draftStatus){draftStatus.hidden=false;draftStatus.textContent='Saving…'}queueMicrotask(()=>{if(e.defaultPrevented)changed()})});\n   window.addEventListener('pageshow',changed);\n   form.addEventListener('reset',()=>queueMicrotask(()=>{syncs.forEach(fn=>fn());changed();for(const el of form.querySelectorAll('select,textarea'))el.dispatchEvent(new Event('change',{bubbles:true}));}));\n  }else if(syncs.length)form.addEventListener('reset',()=>queueMicrotask(()=>syncs.forEach(fn=>fn())));\n  addGuide(form,action);\n  if(action){form.addEventListener('input',()=>clearError(form));form.addEventListener('change',()=>clearError(form));form.addEventListener('reset',()=>clearError(form));}\n  if(action&&form.method==='post'){\n   let submitting=false;\n   form.addEventListener('submit',e=>{if(e.defaultPrevented)return;if(submitting){e.preventDefault();return;}submitting=true;form.classList.add('portal-submitting');const button=e.submitter||form.querySelector('button[type=\"submit\"]');if(button)button.setAttribute('aria-busy','true');queueMicrotask(()=>{if(e.defaultPrevented){submitting=false;form.classList.remove('portal-submitting');button?.removeAttribute('aria-busy')}});});\n   window.addEventListener('pageshow',()=>{submitting=false;form.classList.remove('portal-submitting');for(const b of all(form,'[aria-busy=\"true\"]'))b.removeAttribute('aria-busy')});\n  }\n  if(action){for(const input of all(form,'textarea[maxlength],input[type=\"text\"][maxlength],input:not([type])[maxlength]')){if(input.hidden||input.maxLength<1||input.maxLength>5000||!input.closest('label'))continue;const counter=make('small','portal-field-count');input.after(counter);const sync=()=>{counter.textContent=input.value.length+' / '+input.maxLength+' characters';counter.classList.toggle('at-limit',input.value.length>=input.maxLength);};input.addEventListener('input',sync);form.addEventListener('reset',()=>queueMicrotask(sync));sync();}}\n }\n\n const pendingForms=new Set(all(document,formSelector).filter(f=>!f.closest('[data-setup-ready]')));\n const visible=form=>{let d=form.closest('details');while(d){if(!d.open)return false;d=d.parentElement?.closest('details')}return true;};\n function activate(form){if(pendingForms.delete(form))enhanceForm(form)}\n function activateVisible(){for(const form of pendingForms)if(visible(form))activate(form)}\n // Keep native controls usable without JS; enhance only when the containing panel is opened.\n activateVisible();\n document.addEventListener('toggle',e=>{if(e.target.tagName==='DETAILS'&&e.target.open)activateVisible()},true);\n document.addEventListener('focusin',e=>{const f=e.target.closest?.('form');if(f&&visible(f))activate(f)},true);\n window.addEventListener('beforeunload',e=>{if(dirtyForms.size){e.preventDefault();e.returnValue='';}});\n document.addEventListener('invalid',e=>{validationError(e.target)},true);\n // Long pages expose jump buttons without moving forms or changing submission data.\n const content=document.querySelector('main .esc-content');\n if(content){\n  const candidates=[...content.querySelectorAll('details.cm-card,details.auto-card,details.rq-card,details.setup-card,section.cm-card,section.setup-card')].filter(el=>!el.parentElement.closest('details,form')&&el.querySelector(':scope > summary,:scope > h2'));\n  if(candidates.length>=4){const bar=make('details','portal-section-index'),summary=make('summary'),links=make('div','portal-section-buttons');summary.textContent='Jump to a section';bar.append(summary,links);for(const el of candidates.slice(0,24)){const label=el.querySelector(':scope > summary,:scope > h2');const button=make('button');button.type='button';button.textContent=(label.firstElementChild?.textContent||label.textContent).trim().slice(0,85);button.addEventListener('click',()=>{if(el.tagName==='DETAILS')el.open=true;el.scrollIntoView?.({block:'start',behavior:'auto'});label.tabIndex=-1;label.focus({preventScroll:true});});links.append(button)}const title=content.querySelector('h1');if(title)title.after(bar);else content.prepend(bar);}\n }\n for(const [selector,rowSelector,statusKey] of [['[data-bingo-filter]','[data-bingo-event]','bingoStatus'],['[data-application-filter]','[data-application-card]','applicationStatus']]){\n  const toolbar=document.querySelector(selector);if(!toolbar)continue;\n  const rows=all(document,rowSelector),q=toolbar.querySelector('input'),filter=toolbar.querySelector('select'),count=toolbar.querySelector('[data-filter-count]');\n  const apply=()=>{const term=q.value.trim().toLowerCase();for(const row of rows)row.hidden=!(filter.value==='all'||row.dataset[statusKey]===filter.value)||!row.querySelector('summary,h2')?.textContent.toLowerCase().includes(term);count.textContent=rows.filter(row=>!row.hidden).length+' of '+rows.length+' shown in this saved list';if(selector==='[data-application-filter]'&&(term||filter.value!=='all'))for(const row of rows.filter(row=>!row.hidden)){const outer=row.parentElement.closest('details');if(outer)outer.open=true;}};\n  toolbar.hidden=false;q.addEventListener('input',apply);filter.addEventListener('change',apply);apply();\n }\n const rosterSearch=document.getElementById('oa-player-search'),rosterSelect=document.getElementById('oa-player-select'),rosterCount=document.getElementById('oa-picker-count');\n if(rosterSearch&&rosterSelect&&rosterCount){\n  const options=all(rosterSelect,'option').filter(o=>o.value).map(o=>({id:o.value,name:o.textContent}));\n  rosterSearch.hidden=false;const apply=()=>{const previous=rosterSelect.value,q=rosterSearch.value.trim().toLowerCase(),matches=options.filter(o=>o.name.toLowerCase().includes(q));const placeholder=make('option');placeholder.value='';placeholder.textContent=matches.length?'Select a player…':'No matches';rosterSelect.replaceChildren(placeholder);for(const o of matches){const el=make('option');el.value=o.id;el.textContent=o.name;rosterSelect.append(el)}if(matches.some(o=>o.id===previous))rosterSelect.value=previous;else if(matches.length===1)rosterSelect.value=matches[0].id;rosterCount.textContent=matches.length+' of '+options.length+' players available';};rosterSearch.addEventListener('input',apply);rosterSearch.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();if(rosterSelect.value)rosterSelect.form?.requestSubmit()}});\n }\n const live=document.getElementById('dashboard-live');\n if(live){\n  const card=live.querySelector('.dash-live'),label=document.getElementById('dashboard-bot-label'),note=document.getElementById('dashboard-bot-note'),countNote=document.getElementById('dashboard-count-note');\n  let busy=false;\n  function show(h){\n   const state=['live','down'].includes(h?.state)?h.state:'unknown';\n   card.dataset.state=state;\n   label.textContent=state==='live'?'Bot online':state==='down'?'Bot down':'Bot status unknown';\n   note.textContent=state==='live'?'Discord gateway connected':state==='down'?(h.reason==='Discord gateway disconnected'?'Discord gateway disconnected':'Bot service unavailable'):'Could not verify the bot connection';\n   for(const el of live.querySelectorAll('[data-count]')){const value=h?.[el.dataset.count];el.textContent=Number.isSafeInteger(value)&&value>=0?value.toLocaleString('en-GB'):'—'}\n   countNote.textContent=Number.isSafeInteger(h?.countsAt)?'Presence estimate updated '+new Date(h.countsAt).toLocaleTimeString('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',second:'2-digit'})+' UK · invisible members appear offline.':'Online/offline estimates unavailable until Discord returns presence counts. Updates automatically.';\n  }\n  async function refresh(){\n   if(busy||document.hidden)return;busy=true;\n   const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);\n   try{const response=await fetch('/api/dashboard-status',{signal:controller.signal,cache:'no-store'});if(!response.ok)throw Error();show(await response.json())}catch{show({state:'unknown'})}finally{clearTimeout(timeout);busy=false}\n  }\n  setInterval(refresh,30000);document.addEventListener('visibilitychange',refresh);\n }\n\n\n for(const form of all(document,'main form[action=\"/manage\"]')){\n  const action=form.querySelector('[name=\"action\"]')?.value;\n  if(['community-embed','community-schedule'].includes(action)){\n   const title=form.querySelector('[name=\"title\"]'),body=form.querySelector('[name=\"body\"]'),color=form.querySelector('[name=\"color\"]'),channel=form.querySelector('[name=\"channel\"]');if(!title||!body||!color||!channel)continue;\n   const preview=make('div','builder-preview'),heading=make('strong'),message=make('p'),meta=make('small');\n   preview.setAttribute('aria-label','Discord message preview');preview.append(heading,message,meta);form.querySelector('button[type=\"submit\"]')?.before(preview);\n   const update=()=>{heading.textContent=title.value.trim()||'Announcement title';message.textContent=body.value||'Your message appears here';preview.style.borderLeftColor=/^#[0-9a-f]{6}$/i.test(color.value)?color.value:'#d5aa51';meta.textContent='Preview only · '+(channel.value?channel.selectedOptions[0]?.textContent:'No channel selected')+' · '+title.value.length+'/100 title · '+body.value.length+'/1800 message';};\n   form.addEventListener('input',update);form.addEventListener('change',update);update();\n  }\n  if(action==='rule-save'){\n   const trigger=form.querySelector('[name=\"trigger\"]'),source=form.querySelector('[name=\"source\"]'),keyword=form.querySelector('[name=\"keyword\"]'),channel=form.querySelector('[name=\"channel\"]'),body=form.querySelector('[name=\"body\"]');if(!trigger||!source||!keyword||!channel||!body)continue;\n   const preview=make('div','rule-preview');preview.setAttribute('aria-label','Automation rule preview');form.querySelector('button[type=\"submit\"]')?.before(preview);\n   const update=()=>{const phrase=trigger.value==='keyword';for(const el of [source,keyword]){const label=el.closest('label');if(label)label.hidden=!phrase;el.required=phrase}preview.textContent='WHEN: '+(trigger.selectedOptions[0]?.textContent||'Choose a trigger')+(phrase?' · '+(keyword.value||'Enter phrase'):'')+'\\nTHEN: Send to '+(channel.value?channel.selectedOptions[0]?.textContent:'choose a channel')+'\\n'+(body.value.replace(/\\{user\\}/g,'Example Member').replace(/\\{server\\}/g,'Example Server')||'Enter a message');};\n   form.addEventListener('input',update);form.addEventListener('change',update);update();\n  }\n }\n const pf=document.getElementById('profile-list-filter');\n if(pf){const rows=all(document,'[data-profile-row]'),toolbar=document.getElementById('profile-filter-toolbar'),empty=document.getElementById('profile-filter-empty');toolbar.hidden=false;const apply=()=>{for(const row of rows){const v=pf.value;row.hidden=!(v==='all'||v===row.dataset.profileState||v==='review'&&row.dataset.profileReview==='yes'||v==='ready'&&row.dataset.profileReady==='yes');}empty.hidden=!rows.length||rows.some(row=>!row.hidden);};pf.addEventListener('change',apply);apply();}\n const copy=document.getElementById('copy-production-diagnostics');if(copy){copy.addEventListener('click',async()=>{const field=document.getElementById('production-diagnostics'),result=document.getElementById('copy-production-result');try{await navigator.clipboard.writeText(field.value);result.textContent='Diagnostics copied.'}catch{field.focus();field.select();result.textContent='Select and copy the diagnostics manually.'}});}\n const filter=document.getElementById('feature-status-filter');\n if(filter){\n  let rows=all(document,'[data-feature-state]');const groups=all(document,'[data-feature-group]'),empty=document.getElementById('feature-status-empty');\n  const search=document.getElementById('feature-status-search'),count=document.getElementById('feature-status-count'),categories=all(document,'[data-feature-category-pick]');\n  let activeCategory='all';\n  for(const button of categories){button.hidden=false;button.addEventListener('click',()=>{activeCategory=button.dataset.featureCategoryPick;categories.forEach(item=>item.setAttribute('aria-pressed',String(item===button)));apply()})}\n  const pref='escapers.favourites.'+(document.documentElement.dataset.preference||'local');\n  let stars=new Set();\n  try{const ids=JSON.parse(localStorage.getItem(pref));if(Array.isArray(ids))stars=new Set(ids.filter(x=>typeof x==='string'))}catch{}\n  function apply(){\n   const v=filter.value,q=search?.value.trim().toLowerCase()||'';\n   for(const r of rows){\n    const selected=stars.has(r.dataset.featureKey),star=r.querySelector('[data-star]');\n    if(star){star.hidden=false;star.setAttribute('aria-pressed',String(selected));star.textContent=selected?'★':'☆'}\n    const matches=v==='all'||v===r.dataset.featureState||(v==='setup'&&r.hasAttribute('data-setup-required'))||(v==='favourites'&&selected);\n    r.hidden=(activeCategory!=='all'&&r.dataset.featureCategory!==activeCategory)||!matches||!!(q&&!r.textContent.toLowerCase().includes(q));\n   }\n   for(const g of groups)g.hidden=all(g,'[data-feature-state]').every(r=>r.hidden);\n   const visible=rows.filter(r=>!r.hidden).length;\n   if(empty)empty.hidden=visible>0;\n   if(count)count.textContent=visible+' of '+rows.length+' features';\n  }\n  document.addEventListener('click',e=>{\n   const star=e.target.closest('[data-star]');\n   if(star){\n    const key=star.closest('[data-feature-key]').dataset.featureKey;\n    if(stars.has(key))stars.delete(key);else stars.add(key);\n    try{localStorage.setItem(pref,JSON.stringify([...stars]))}catch{if(stars.has(key))stars.delete(key);else stars.add(key);if(count)count.textContent='Favourites unavailable in this browser.';return}\n    apply();if(star.closest('[hidden]'))filter.focus();\n   }\n  });\n  const clear=document.querySelector('[data-clear-features]');\n  if(clear){clear.hidden=false;clear.onclick=()=>{\n   filter.value='all';if(search)search.value='';activeCategory='all';\n   categories.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.featureCategoryPick==='all')));\n   apply();search?.focus();\n  }}\n  filter.hidden=false;filter.addEventListener('change',apply);if(search){search.hidden=false;search.addEventListener('input',apply)}apply();\n\n  const saveStatus=document.getElementById('feature-save-status');\n  if(saveStatus&&typeof window.fetch==='function'&&typeof window.DOMParser==='function'){\n   let saving=false,needsRefresh=false;\n   const announce=(message,tone='')=>{saveStatus.hidden=false;saveStatus.dataset.tone=tone;saveStatus.textContent=message};\n   const lock=on=>{for(const b of all(document,'.feature-switch-form button[role=\"switch\"]')){if(on)b.setAttribute('aria-disabled','true');else b.removeAttribute('aria-disabled')}};\n   const feedback=(key,message)=>{const card=rows.find(r=>r.dataset.featureKey===key);if(!card)return;card.querySelector('.feature-switch-feedback')?.remove();const p=make('p','feature-switch-feedback');p.textContent=message;card.append(p)};\n   function reconcile(cards,key){\n    if(!cards||typeof cards.html!=='string'||cards.html.length>750000||!Number.isFinite(cards.generated))return null;\n    const parsed=new DOMParser().parseFromString(cards.html,'text/html'),incoming=all(parsed,'[data-feature-key]'),nextByKey=new Map(incoming.map(r=>[r.dataset.featureKey,r]));\n    const keys=new Set(rows.map(r=>r.dataset.featureKey));\n    if(keys.has(undefined)||keys.size!==rows.length||nextByKey.size!==incoming.length||keys.size!==nextByKey.size||[...keys].some(k=>!nextByKey.has(k)))return null;\n    const focused=document.activeElement?.closest?.('[data-feature-key]')?.dataset.featureKey;\n    let focusTarget=null;\n    for(const old of rows){\n     const next=nextByKey.get(old.dataset.featureKey),oldCopy=old.cloneNode(true),newCopy=next.cloneNode(true);\n     for(const node of [oldCopy,newCopy]){\n      node.removeAttribute('hidden');node.removeAttribute('data-feature-saving');node.removeAttribute('aria-busy');\n      node.querySelector('.feature-switch-feedback')?.remove();\n      for(const d of all(node,'details'))d.removeAttribute('open');\n      for(const b of all(node,'[aria-disabled]'))b.removeAttribute('aria-disabled');\n     }\n     if(oldCopy.outerHTML===newCopy.outerHTML)continue;\n     const opens=all(old,'details').map(d=>d.open);\n     all(next,'details').forEach((d,i)=>{d.open=opens[i]===true});next.hidden=old.hidden;\n     const oldButton=old.querySelector('.feature-switch-form button'),newButton=next.querySelector('.feature-switch-form button');\n     oldCopy.removeAttribute('data-feature-state');newCopy.removeAttribute('data-feature-state');\n     oldCopy.querySelector('.fs-actions')?.remove();newCopy.querySelector('.fs-actions')?.remove();\n     if(oldButton&&newButton&&oldCopy.outerHTML===newCopy.outerHTML&&old.querySelector('.fs-actions>a')?.outerHTML===next.querySelector('.fs-actions>a')?.outerHTML){\n      oldButton.setAttribute('aria-checked',newButton.getAttribute('aria-checked'));oldButton.title=newButton.title;\n      oldButton.form.querySelector('[name=enabled]').value=newButton.form.querySelector('[name=enabled]').value;\n      old.querySelector('.fs-state').replaceWith(next.querySelector('.fs-state'));old.dataset.featureState=next.dataset.featureState;\n     }else{\n      old.replaceWith(next);\n      if(focused===next.dataset.featureKey)focusTarget=next.querySelector('.feature-switch-form button')||next.querySelector('.fs-actions>a');\n     }\n    }\n    rows=all(document,'[data-feature-state]');apply();\n    if(focusTarget&&!focusTarget.closest('[hidden]'))focusTarget.focus({preventScroll:true});\n    return rows.find(r=>r.dataset.featureKey===key)||null;\n   }\n   document.addEventListener('submit',async e=>{\n    const form=e.target;if(!form.matches?.('form.feature-switch-form[action=\"/manage\"]'))return;\n    e.preventDefault();if(saving||needsRefresh)return;\n    const card=form.closest('[data-feature-key]'),button=form.querySelector('button[role=\"switch\"]'),state=card?.querySelector('.fs-state');\n    if(!card||!button||!state)return;\n    const body=new URLSearchParams(new FormData(form)),desired=body.get('enabled'),key=card.dataset.featureKey;\n    if(desired!=='0'&&desired!=='1')return;\n    const label=button.getAttribute('aria-label')||'Feature',oldLabel=state.textContent;\n    saving=true;lock(true);card.setAttribute('data-feature-saving','');card.setAttribute('aria-busy','true');card.querySelector('.feature-switch-feedback')?.remove();\n    state.textContent='Saving…';announce(label+' · Saving…');\n    let reply=null,problem='';\n    try{\n     const response=await fetch('/manage',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body,credentials:'same-origin',redirect:'error',cache:'no-store'});\n     if(!response.headers?.get('content-type')?.includes('application/json'))throw Error('Unexpected response');\n     const data=await response.json();\n     if(typeof data.message!=='string'||(!response.ok&&data.ok===true))throw Error('Invalid response');\n     reply=data;\n    }catch{problem='Could not confirm the change. Refresh to check the saved state before retrying.';needsRefresh=true}\n    finally{\n     state.textContent=oldLabel;card.removeAttribute('data-feature-saving');card.removeAttribute('aria-busy');lock(false);\n     if(reply){\n      let current=null;try{current=reconcile(reply.cards,key)}catch{}\n      const fresh=current&&Number.isFinite(reply.started)&&reply.cards.generated>=reply.started;\n      const actual=current?.dataset.featureState,matches=desired==='1'?actual==='on':actual==='off'||actual==='setup';\n      if(reply.ok&&fresh&&matches){announce(label+' · '+(desired==='1'?'Enabled':'Disabled')+' · Saved','success')}\n      else{\n       problem=reply.message;\n       if(reply.uncertain||reply.ok&&(!current||!fresh)||reply.cards&&!current){needsRefresh=true;problem+=' Refresh to verify the saved state before retrying.'}\n       else if(reply.ok&&!matches)problem+=' Requested state not confirmed.';\n      }\n     }\n     if(problem){announce(label+' · '+problem,'error');feedback(key,problem)}\n     saving=false;lock(needsRefresh);\n    }\n   });\n  }\n\n }\n for(const panel of all(document,'[data-portal-template]')){\n  const input=panel.querySelector('textarea[name=message]'),output=panel.querySelector('[data-portal-template-preview]');\n  if(!input||!output)continue;\n  const render=()=>{output.textContent=input.value.replace(/\\{user\\}|\\{server\\}/g,key=>key==='{user}'?'Example Member':'Escapers')};\n  input.addEventListener('input',render);input.form?.addEventListener('reset',()=>setTimeout(render,0));\n }\n\n // Editor enhancements are progressive: forms work normally without JavaScript.\n const deToolbar=document.querySelector('[data-de-toolbar]');\n if(deToolbar){\n  deToolbar.hidden=false;\n  const input=deToolbar.querySelector('input'),items=all(document,'[data-de-item]'),cats=all(document,'.de-category'),count=deToolbar.querySelector('[data-de-count]');\n  let tag='All';const tags=document.querySelector('[data-de-template-filter]');\n  if(tags){tags.hidden=false;for(const btn of all(tags,'[data-de-tag-pick]'))btn.addEventListener('click',()=>{tag=btn.dataset.deTagPick;for(const other of all(tags,'[data-de-tag-pick]'))other.setAttribute('aria-pressed',String(other===btn));apply()})}\n  const apply=()=>{\n   const q=input.value.trim().toLowerCase();\n   for(const row of items){const group=row.closest('.de-category'),name=group?.querySelector(':scope > summary')?.textContent.toLowerCase()||'';row.hidden=(tag!=='All'&&row.dataset.deTag!==tag)||!!q&&!row.dataset.deSearch.toLowerCase().includes(q)&&!name.includes(q)}\n   for(const cat of cats){cat.hidden=!!q&&all(cat,'[data-de-item]').every(r=>r.hidden);if(q&&!cat.hidden)cat.open=true}\n   count.textContent=items.filter(r=>!r.hidden).length+' of '+items.length+' items shown';\n  };\n  input.addEventListener('input',apply);apply();\n  for(const button of all(deToolbar,'[data-de-expand]'))button.addEventListener('click',()=>{for(const cat of cats)if(!cat.hidden)cat.open=button.dataset.deExpand==='1'});\n }\n\n function initTemplateSelection(root=document){\n  for(const panel of all(root,'[data-de-selection]')){\n   if(panel.dataset.deInitialised)continue;panel.dataset.deInitialised='1';\n   const form=panel.closest('form'),choices=all(panel,'[data-de-choice]'),count=panel.querySelector('[data-de-plan-count]'),action=form.querySelector('[name=action]'),submit=form.querySelector('button[type=submit]');\n   if(!action||!submit||!choices.length)continue;\n   const field=make('input');field.type='hidden';field.name='selection';form.append(field);\n   action.value='editor-apply-selection';panel.hidden=false;\n   const normalise=()=>{for(const c of choices)if(c.disabled)c.checked=false;for(const c of choices)if(c.checked&&c.dataset.kind==='channel'){const parent=choices.find(p=>p.dataset.kind==='category'&&p.dataset.category===c.dataset.category);if(parent){if(parent.disabled)c.checked=false;else parent.checked=true}}};\n   const update=()=>{\n    normalise();const picked=choices.filter(c=>c.checked&&!c.disabled);\n    field.value=picked.map(c=>c.dataset.deChoice).join(',');\n    count.textContent=picked.length+' of '+choices.length+' additions selected';\n    submit.disabled=!picked.length;submit.textContent=picked.length?'Apply '+picked.length+' additions':'Select items to apply';\n   };\n   for(const box of choices)box.addEventListener('change',()=>{\n    if(box.dataset.kind==='category'&&!box.checked)for(const child of choices)if(child.dataset.kind==='channel'&&child.dataset.category===box.dataset.category)child.checked=false;\n    update();\n   });\n   for(const button of all(panel,'[data-de-pick]'))button.addEventListener('click',()=>{const mode=button.dataset.dePick;for(const box of choices)box.checked=!box.disabled&&(mode==='all'||mode==='roles'&&box.dataset.kind==='role'||mode==='channels'&&box.dataset.kind!=='role');update()});\n   for(const button of all(panel,'[data-de-group-pick]'))button.addEventListener('click',()=>{for(const box of all(button.closest('[data-de-group]'),'[data-de-choice]'))box.checked=!box.disabled&&button.dataset.deGroupPick==='1';update()});\n   update();\n  }\n }\n initTemplateSelection();\n const lastOrder=document.querySelector('[data-last-order]');\n if(lastOrder)try{\n  const saved=sessionStorage.getItem('escapers-builder-backup:'+lastOrder.dataset.lastOrder);\n  if(saved&&new Blob([saved]).size<=3500){\n   lastOrder.hidden=false;lastOrder.onclick=()=>{const field=document.querySelector('textarea[name=backup]');field.value=saved;field.focus();lastOrder.textContent='Loaded · choose Preview restore to check the order'};\n  }\n }catch{}\n const wizard=document.querySelector('[data-mix]');\n if(wizard){\n  const boxes=all(wizard,'input'),go=wizard.querySelector('button'),mix=()=>boxes.filter(x=>x.checked).map(x=>x.value).join('');\n  go.disabled=!mix();\n  wizard.onchange=()=>{\n   go.disabled=!mix();\n   const review=document.getElementById('template-review');\n   if(review?.querySelector('form')){\n    review.replaceChildren();const msg=make('p');msg.textContent='Your choices changed. Preview your server again before applying.';review.append(msg);\n   }\n  };\n  go.onclick=()=>{if(mix())location.assign('/discord-editor?tab=templates&template=mix'+mix()+'~'+all(document,'[data-de-variants] select').map(x=>x.value).join('~')+'#template-review')};\n }\n const accessForm=document.querySelector('.st-access');\n if(accessForm){\n  const mode=accessForm.elements.mode,role=accessForm.elements.role,confirm=accessForm.elements.confirm;\n  if(location.hash==='#new-access'&&Array.from(mode.options).some(o=>o.value==='custom')){\n   mode.value='custom';role.value='';\n  }\n  function explain(){\n   const publicOnly=mode.value==='public';\n   if(role.closest('label'))role.closest('label').hidden=publicOnly;\n   role.required=!publicOnly;confirm.checked=false;\n   const who=role.selectedOptions?.[0]?.textContent||'Selected role';\n   accessForm.querySelector('[data-access-note]').textContent=publicOnly?'Uses normal server permissions. No extra access granted.':!role.value?'Choose the exact role. Presets never assign a role to members.':mode.value==='announce'?'Everyone can read. '+who+' can post. Other members cannot send messages or create threads.':who+(mode.value==='voice'?' can view, join and speak.':' can see the channel. Posting follows server permissions.')+' Hidden from other non-admin members.';\n  }\n  mode.onchange=()=>{role.value='';explain()};role.onchange=explain;accessForm.elements.namedItem('name').oninput=()=>{confirm.checked=false};explain();\n }\n\n // Server-rendered previews stay authoritative. No client-side guesses about\n // existing channels, permissions or successful mutations.\n const reviewMessage=document.getElementById('de-review-message');\n if(reviewMessage&&typeof window.fetch==='function'&&typeof window.DOMParser==='function'){\n  let busy=false,uncertain=false;\n  const variantPanel=document.querySelector('[data-de-variants]');\n  const variants=variantPanel?all(variantPanel,'select'):[];\n  const updateVariantLinks=()=>{if(!variants.length)return;for(const a of all(document,'[data-de-preview-template]')){const base=a.dataset.dePreviewTemplate.split('~')[0],id=base+'~'+variants.map(s=>s.value).join('~');a.dataset.dePreviewTemplate=id;a.href='/discord-editor?tab=templates&template='+encodeURIComponent(id)+'#template-review'}};\n  if(variantPanel){variantPanel.hidden=false;updateVariantLinks();for(const s of variants)s.addEventListener('change',()=>{updateVariantLinks();uncertain=true;const review=document.getElementById('template-review');if(review){for(const f of all(review,'form'))f.remove();const p=make('p');p.textContent='Template options changed. Preview again to review the exact additions.';review.append(p)}announce('Choose a template to preview your new options.')})}\n  const announce=(message,tone='')=>{reviewMessage.hidden=false;reviewMessage.dataset.tone=tone;reviewMessage.textContent=message};\n  const setBusy=on=>{busy=on;const progress=document.querySelector('[data-adding]');if(progress)progress.hidden=!on;for(const s of variants)s.disabled=on;const review=document.getElementById('template-review');if(review){review.toggleAttribute('data-busy',on);review.setAttribute('aria-busy',String(on))}for(const a of all(document,'[data-de-preview-template]')){if(on)a.setAttribute('aria-disabled','true');else a.removeAttribute('aria-disabled')}};\n  async function refreshPreview(id){\n   const url='/discord-editor?tab=templates&template='+encodeURIComponent(id);\n   const response=await fetch(url,{credentials:'same-origin',cache:'no-store',redirect:'error'});\n   if(!response.ok)throw Error('Preview unavailable');\n   const html=await response.text(),doc=new DOMParser().parseFromString(html,'text/html'),next=doc.getElementById('template-review');\n   if(!next||next.dataset.deReviewTemplate!==id)throw Error('Preview unavailable');\n   document.getElementById('template-review').replaceWith(next);\n   initTemplateSelection(next);\n   for(const card of all(document,'[data-de-template]'))card.toggleAttribute('data-selected',card.dataset.deTemplate===id.split('~')[0]);\n   history.replaceState(null,'',url);\n   uncertain=false;\n   return next;\n  }\n  document.addEventListener('click',async e=>{\n   const a=e.target.closest?.('[data-de-preview-template]');\n   if(!a||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;\n   e.preventDefault();if(busy)return;setBusy(true);announce('Checking your current Discord layout…');\n   try{const next=await refreshPreview(a.dataset.dePreviewTemplate);announce('Preview ready. Choose what you want to add.','success');next.scrollIntoView?.({block:'start',behavior:'auto'})}\n   catch{announce('Could not load the live preview. Click the template again or refresh this page.','error')}\n   finally{setBusy(false)}\n  });\n  document.addEventListener('submit',async e=>{\n   const form=e.target;if(!form.closest?.('#template-review')||!['editor-apply','editor-apply-selection'].includes(form.querySelector('[name=action]')?.value))return;\n   e.preventDefault();if(busy)return;if(uncertain){announce('Refresh the template preview before applying again.','error');return}\n   const data=new URLSearchParams(new FormData(form)),id=data.get('template');\n   if(!id)return;setBusy(true);announce('Applying selected items to Discord… Keep this page open. Existing channels are not being deleted.');\n   try{\n    const r=await fetch('/discord-editor',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body:data,credentials:'same-origin',redirect:'error',cache:'no-store'});\n    if(!r.headers?.get('content-type')?.includes('application/json'))throw Error('Unconfirmed response');\n    const result=await r.json();if(typeof result.message!=='string'||!r.ok&&result.ok)throw Error('Unconfirmed response');\n    uncertain=true;\n    try{await refreshPreview(id);announce(result.message,result.ok?'success':'error')}\n    catch{announce(result.message+' Refresh the template preview to check the remaining items before retrying.',result.ok?'':'error')}\n   }catch{uncertain=true;announce('Could not confirm the Discord changes. Preview the live layout before retrying.','error')}\n   finally{setBusy(false)}\n  });\n }\n function initArrange(root=document){\n const arBoard=root.querySelector('[data-ar-board]'),arControls=root.querySelector('[data-ar-controls]');\n if(arBoard&&arControls){\n  const items=all(arBoard,'[data-ar-item]'),targets=all(arBoard,'[data-ar-target]'),src=root.querySelector('[data-ar-source-select]'),dest=root.querySelector('[data-ar-target-select]'),preview=root.querySelector('[data-ar-preview]'),undo=arControls.querySelector('[data-ar-undo]'),redo=arControls.querySelector('[data-ar-redo]'),reset=arControls.querySelector('[data-ar-reset]'),status=arControls.querySelector('[data-ar-status]'),form=arControls.querySelector('form'),save=form.querySelector('button[type=submit]');\n  let drag=null,history=[],future=[],submitting=false,locked=false;\n  const workspace=arBoard.closest('.ar-workspace'),builder=!!workspace.querySelector('[data-ar-model]');\n  let model=null;try{if(builder)model=JSON.parse(workspace.querySelector('[data-ar-model]').value)}catch{}\n  const currentEdits=()=>[...new Map(history.filter(h=>h.edit).map(h=>[h.edit[1],h.edit])).values()];\n  const currentMoves=()=>history.filter(h=>h.move).map(h=>h.move);\n  const draftKey=model?'escapers-builder-draft:'+model.guild:null;\n  let hasInput=()=>false,restoring=false,onUpdate=()=>{},onSelection=()=>{};\n  const itemIndex=new Map(items.map(x=>[x.dataset.arItem,x]));const item=id=>itemIndex.get(id);\n  const groupIndex=new Map(all(arBoard,'[data-ar-category]').map(x=>[x.dataset.arCategory,x]));const group=id=>groupIndex.get(id);\n  const parentOf=s=>s.dataset.arKind==='category'?'':s.closest('[data-ar-category]').dataset.arCategory;\n  const option=(value,label)=>{const o=document.createElement('option');o.value=value;o.textContent=label;return o};\n  const valid=(s,t)=>{\n   if(!s||!t||s.dataset.arMovable!=='1'||s.dataset.arKind!==t.dataset.arLane||s.dataset.arItem===t.dataset.arBefore)return false;\n   const p=t.dataset.arParent,old=parentOf(s);\n   if(old!==p&&(s.dataset.arAccess==='1'||group(old)?.dataset.arAccess==='1'||group(p)?.dataset.arAccess==='1'))return false;\n   return !(old!==p&&p&&group(p)?.querySelectorAll('.ar-row').length>=50);\n  };\n  function refreshTargets(){\n   for(const t of targets)if(t.dataset.arBefore&&t.dataset.arLane!=='category'){\n    const s=item(t.dataset.arBefore),p=parentOf(s);\n    t.dataset.arParent=p;t.dataset.arLabel='Before '+s.dataset.arName+' · '+(item(p)?.dataset.arName||'Uncategorised');\n   }\n  }\n  function choose(){\n   refreshTargets();dest.replaceChildren(option('','Choose a destination'));const s=item(src.value);\n   targets.forEach((t,i)=>{if(valid(s,t))dest.append(option(String(i),t.dataset.arLabel))});\n   dest.disabled=!s||submitting;preview.disabled=true;\n   for(const x of items)x.classList.toggle('ar-selected',x===s);\n  }\n  function update(){\n   const moves=currentMoves(),edits=currentEdits();\n   form.elements.moves.value=JSON.stringify(moves);if(builder)form.elements.edits.value=JSON.stringify(edits);\n   save.disabled=!history.length||submitting||locked;undo.disabled=!history.length||submitting||locked;redo.disabled=!future.length||submitting||locked;reset.disabled=(!history.length&&!future.length)||submitting||locked;\n   save.textContent=history.length?'Publish '+(builder?moves.length+edits.length:history.length)+' change'+(moves.length+edits.length===1?'':'s'):'Publish changes';\n   status.textContent=history.length?builder?'Draft saved in this tab · Discord is unchanged':moves.length+' moves · Review before publishing.':builder?'':'No unsaved changes.';\n   if(builder&&model){\n    const review=workspace.querySelector('[data-ar-review]');review.replaceChildren();\n    const title=make('strong');title.textContent=(moves.length+edits.length)+' change'+(moves.length+edits.length===1?'':'s')+' to review';review.append(title);\n    for(const ch of model.channels){const row=item(ch.id),edit=edits.find(e=>e[1]===ch.id);if(!row)continue;row.dataset.arName=edit?.[2]||ch.name;row.toggleAttribute('data-ar-edited',!!edit);const label=ch.type===4?row.querySelector('h3 [data-ar-display]'):row.querySelector('[data-ar-display]');if(label)label.textContent=(ch.type===4?'':ch.type===2?'◉ ':'# ')+row.dataset.arName+(ch.overwrites&&ch.type!==4?' · Custom access':'')}\n    if(!restoring&&!locked)try{if(history.length)sessionStorage.setItem(draftKey,JSON.stringify({fingerprint:model.fingerprint,operations:history.map(h=>h.move?{move:h.move}:{edit:h.edit})}));else sessionStorage.removeItem(draftKey)}catch{}\n   }\n   onUpdate();choose();\n  }\n  function clearHighlight(){for(const t of targets)t.classList.remove('ar-over','ar-valid');arBoard.removeAttribute('data-dragging');onUpdate()}\n  function highlight(s){for(const g of all(arBoard,'[data-ar-category]'))g.hidden=false;arBoard.setAttribute('data-dragging','');for(const t of targets)t.classList.toggle('ar-valid',valid(s,t))}\n  function stage(s,t,fromRedo=false){\n   if(submitting||locked||currentMoves().length>=30||!valid(s,t)){status.textContent='Choose a compatible destination, or publish the current draft (30 move limit).';return false}\n   const originalParent=s.parentNode,originalNext=s.nextSibling,anchor=t.dataset.arBefore?item(t.dataset.arBefore):t;\n   if(!anchor||anchor===s||s.contains(anchor))return false;\n   const move=[s.dataset.arItem,t.dataset.arParent,t.dataset.arBefore];\n   if(s.parentNode===anchor.parentNode&&s.nextSibling===anchor)return false;\n   anchor.parentNode.insertBefore(s,anchor);\n   if(!restoring&&s.animate&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)s.animate([{opacity:.55,transform:'translateY(-4px)'},{opacity:1,transform:'translateY(0)'}],{duration:150,easing:'ease-out'});\n   history.push({s,t,originalParent,originalNext,move});if(!fromRedo)future=[];\n   clearHighlight();update();return true;\n  }\n  function unstage(batch=false){const h=history.pop();if(!h)return;if(h.move)h.originalParent.insertBefore(h.s,h.originalNext);future.push(h);if(!batch)update()}\n  for(const x of items)if(x.dataset.arMovable==='1')src.append(option(x.dataset.arItem,x.dataset.arName+' · '+x.dataset.arKind));\n  src.addEventListener('change',choose);\n  dest.addEventListener('change',()=>{preview.disabled=dest.value===''||!valid(item(src.value),targets[Number(dest.value)])});\n  preview.addEventListener('click',()=>{if(dest.value!=='')stage(item(src.value),targets[Number(dest.value)])});\n  undo.addEventListener('click',()=>{if(!submitting)unstage()});\n  redo.addEventListener('click',()=>{if(submitting||locked||!future.length)return;const h=future.pop();if(h.edit)history.push(h);else if(!stage(h.s,h.t,true))future.push(h);update()});\n  reset.addEventListener('click',()=>{if(submitting)return;if(builder&&history.length){future=[];while(history.length)unstage(true);update();status.textContent='Draft cleared. Redo restores each change.';return}while(history.length)unstage(true);future=[];update()});\n  arBoard.addEventListener('dragstart',e=>{\n   tapSource=null;const h=e.target.closest?.('[data-ar-source]');if(!h||submitting||locked||currentMoves().length>=30){e.preventDefault();return}\n   drag=item(h.dataset.arSource);if(!drag){e.preventDefault();return}\n   e.dataTransfer?.setData('text/plain',h.dataset.arSource);if(e.dataTransfer)e.dataTransfer.effectAllowed='move';\n   highlight(drag);src.value=drag.dataset.arItem;choose();\n  });\n  arBoard.addEventListener('dragover',e=>{\n   if(drag&&Number.isFinite(e.clientY)){if(e.clientY<90)window.scrollBy?.(0,-15);else if(e.clientY>window.innerHeight-90)window.scrollBy?.(0,15)}\n   const t=e.target.closest?.('[data-ar-target]');if(!drag||!valid(drag,t))return;\n   e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='move';\n   for(const x of targets)x.classList.toggle('ar-over',x===t);\n  });\n  arBoard.addEventListener('drop',e=>{\n   if(!drag)return;e.preventDefault();const t=e.target.closest?.('[data-ar-target]');if(valid(drag,t))stage(drag,t);drag=null;clearHighlight();\n  });\n  arBoard.addEventListener('dragend',()=>{drag=null;clearHighlight()});\n  let tapSource=null;\n  arBoard.addEventListener('click',e=>{\n   const h=e.target.closest?.('[data-ar-source]');\n   if(h){e.preventDefault();if(submitting)return;const s=item(h.dataset.arSource);tapSource=tapSource===s?null:s;clearHighlight();if(tapSource){src.value=s.dataset.arItem;choose();highlight(s);status.textContent='Choose a highlighted destination for '+s.dataset.arName+'.'}else{src.value='';choose();update()}return}\n   const target=e.target.closest?.('[data-ar-target]');\n   if(tapSource&&target&&valid(tapSource,target)){e.preventDefault();stage(tapSource,target);tapSource=null;clearHighlight()}\n  });\n  if(builder&&model){\n   const inspector=workspace.querySelector('[data-ar-inspector]'),pick=inspector.querySelector('[data-ar-inspect]'),fields=inspector.querySelector('[data-ar-fields]'),name=inspector.querySelector('[data-ar-name-input]'),topic=inspector.querySelector('[data-ar-topic]'),color=inspector.querySelector('[data-ar-color]'),note=inspector.querySelector('[data-ar-inspector-note]'),feedback=inspector.querySelector('[data-ar-inspector-status]'),stageButton=inspector.querySelector('[data-ar-stage-edit]');\n   const allItems=[...model.channels.filter(c=>model.canChannels&&[0,2,4].includes(c.type)).map(c=>({...c,kind:'channel'})),...model.roles.filter(r=>r.editable&&model.canRoles).map(r=>({...r,kind:'role'}))];\n   for(const c of allItems)pick.append(option(c.id,(c.kind==='role'?'Role · ':c.type===4?'Category · ':'Channel · ')+c.name));\n   const show=()=>{const c=allItems.find(x=>x.id===pick.value);fields.hidden=!c;if(!c){onSelection();return}const e=currentEdits().find(x=>x[1]===c.id);name.value=e?.[2]||c.name;topic.value=c.kind==='channel'&&c.type===0?(e?.[3]??c.topic??''):'';color.value=c.kind==='role'?(e?.[3]||c.color):'#d6ac65';inspector.querySelector('[data-ar-topic-label]').hidden=c.kind!=='channel'||c.type!==0;inspector.querySelector('[data-ar-color-label]').hidden=c.kind!=='role';inspector.querySelector('[data-ar-colors]').hidden=c.kind!=='role';note.textContent='Only you can see this draft until you publish.';feedback.textContent='';onSelection()};\n   pick.addEventListener('change',show);\n   for(const [label,val] of [['Gold','#d6ae64'],['Green','#7ea889'],['Blue','#79aee4'],['Purple','#b18ae0'],['Pink','#e0a5b8']]){const btn=make('button');btn.type='button';btn.textContent=label;btn.addEventListener('click',()=>{color.value=val});inspector.querySelector('[data-ar-colors]').append(btn)}\n   stageButton.addEventListener('click',()=>{if(submitting||locked)return;const c=allItems.find(x=>x.id===pick.value),n=name.value.trim();if(!c||!n||n.length>100||/[\\x00-\\x1f\\x7f]/.test(n)||topic.value.length>1024){feedback.textContent='Enter a valid name and topic.';return}const e=[c.kind,c.id,n,c.kind==='role'?color.value:c.type===0?topic.value:''];const old=currentEdits().find(x=>x[1]===c.id);if(n===(old?.[2]||c.name)&&e[3]===(old?.[3]??(c.kind==='role'?c.color:c.type===0?c.topic||'':''))){feedback.textContent='No changes to save.';return}if(history.length>=60||(!currentEdits().some(x=>x[1]===c.id)&&currentEdits().length>=12)){feedback.textContent='Publish or undo the current draft first (12 appearance items).';return}history.push({edit:e});future=[];update();feedback.textContent='Saved to draft. Choose Review changes to publish.'});\n   const inspect=e=>{const label=e.target.closest?.('[data-ar-display]');if(!label||e.defaultPrevented&&e.type==='click'||tapSource||drag||submitting||locked)return;const row=label.closest('[data-ar-item]');if(!allItems.some(c=>c.id===row?.dataset.arItem))return;pick.value=row.dataset.arItem;show();if(window.innerWidth<=1050)sideScroll()};\n   arBoard.addEventListener('click',inspect);arBoard.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('[data-ar-display]'))inspect(e)});\n   function sideScroll(){workspace.querySelector('.st-side')?.scrollIntoView?.({block:'start'})}\n   if(workspace.classList.contains('studio')){\n    const one=s=>workspace.querySelector(s),search=one('[data-st-search]'),filter=one('[data-st-type]'),fold=one('[data-st-fold]'),roles=one('[data-st-roles]'),list=one('[data-role-list]');\n    const mobileReview=one('[data-mobile-review]'),reviewButton=one('[data-st-review]'),dialog=one('[data-review-dialog]'),create=one('[data-st-create]'),add=one('[data-st-add]'),type=one('[data-create-kind]');\n    const motion=one('.st-motion'),up=one('[data-up]'),down=one('[data-down]'),category=one('[data-category]'),relocate=one('[data-move]'),side=one('.st-side');\n    const groups=all(arBoard,'[data-ar-category]'),isSmall=()=>window.innerWidth<=1050;\n    const close=d=>d.close?d.close():d.removeAttribute('open'),open=d=>d.showModal?d.showModal():d.setAttribute('open','');\n    for(const b of all(workspace,'[data-st-close]'))b.onclick=()=>close(b.closest('dialog'));\n    function button(label){const b=make('button');b.type='button';b.textContent=label;return b}\n    function collapse(g,state){\n     g.toggleAttribute('data-folded',state);const b=g.querySelector('[data-fold]');b.textContent=state?'›':'⌄';b.setAttribute('aria-expanded',String(!state));\n    }\n    for(const g of groups){\n     const head=g.querySelector('h3'),b=button('⌄');b.dataset.fold='';b.setAttribute('aria-label','Toggle '+(g.dataset.arName||'Uncategorised'));head.prepend(b);\n     b.onclick=e=>{e.stopPropagation();collapse(g,!g.hasAttribute('data-folded'));syncFold()};\n     collapse(g,false);\n    }\n    function syncFold(){fold.textContent=groups.every(g=>g.hasAttribute('data-folded'))?'Expand all':'Collapse all'}\n    fold.onclick=()=>{const state=groups.some(g=>!g.hasAttribute('data-folded'));groups.forEach(g=>collapse(g,state));syncFold()};\n    for(const r of model.roles){\n     const b=button(r.name);b.dataset.roleId=r.id;b.disabled=!r.editable||!model.canRoles;\n     b.onclick=()=>{pick.value=r.id;show();if(isSmall())side.scrollIntoView?.({block:'start'})};list.append(b);\n    }\n    const labelFor=id=>item(id)?.dataset.arName||'Uncategorised';\n    const menu=one('[data-menu]'),copy=one('[data-st-copy]'),panel=one('[data-connect-panel]'),connect=one('.st-connect');\n    function canSwitch(){\n     if(hasInput()){feedback.textContent='Save or cancel your edits first.';name.focus();return false}\n     return !locked&&!submitting&&!tapSource&&!drag;\n    }\n    function direct(){\n     if(!canSwitch())return false;\n     if(history.length){status.textContent='Review or discard your draft first.';status.scrollIntoView?.({block:'center'});return false}\n     return true;\n    }\n    function linkPreview(){\n     const feature=connect.elements.feature.value,old=model.links?.[feature];\n     one('[data-link-preview]').textContent=(old?(old.enabled?'On':'Off')+' · '+(item(old.channel)?'#'+labelFor(old.channel):old.channel?'Missing channel':'No channel'):'Check current settings in Automation')+' → #'+labelFor(pick.value);\n     connect.elements.confirm.checked=false;\n    }\n    connect.elements.feature.onchange=linkPreview;\n    connect.addEventListener('submit',e=>{if(!direct()||connect.elements.channel.value!==pick.value)e.preventDefault()});\n    copy.querySelector('form').addEventListener('submit',e=>{if(!direct())e.preventDefault()});\n    function selectRow(id){if(!canSwitch()||!allItems.some(x=>x.id===id))return false;pick.value=id;show();return true}\n    function inlineRename(row){\n     if(!row||!selectRow(row.dataset.arItem))return;\n     if(window.matchMedia?.(\"(max-width:1050px)\").matches){sideScroll();name.focus();name.select();return}\n     const label=row.querySelector('[data-ar-display]'),input=make('input');\n     if(!label||label.hidden)return;\n     input.value=name.value;input.maxLength=100;input.setAttribute('aria-label','Rename in draft');\n     label.hidden=true;label.after(input);input.focus();input.select();\n     const finish=()=>{input.onblur=null;label.hidden=false;input.remove()};\n     input.onblur=finish;\n     input.onkeydown=e=>{\n      if(e.isComposing||!['Enter','Escape'].includes(e.key))return;\n      e.preventDefault();e.stopPropagation();\n      if(e.key==='Enter'){name.value=input.value;stageButton.click()}\n      finish();label.focus();\n     };\n    }\n    function actionsFor(id){\n     if(!selectRow(id))return;\n     const row=item(id),c=allItems.find(v=>v.id===id),box=menu.querySelector('div');\n     menu.querySelector('h2').textContent=c.name;box.replaceChildren();\n     function action(text,fn){const b=button(text);b.onclick=()=>{close(menu);fn()};box.append(b)}\n     action('Edit settings',()=>{sideScroll();name.focus()});\n     if(row){\n      action('Rename in draft',()=>inlineRename(row));\n      if(c.type===4)action('Add channel here',()=>add.click());\n      if(!c.overwrites&&!c.nsfw)action('Duplicate…',()=>{\n       if(!direct())return;\n       const f=copy.querySelector('form');f.reset();f.elements.channel.value=id;f.elements.namedItem('name').value=(c.name.slice(0,95)+'-copy');open(copy);\n      });\n      if(c.type!==4){\n       action('Move to category…',()=>{motion.closest('details').open=true;sideScroll();category.focus()});\n       const archive=groups.filter(g=>/^archives?$/i.test(g.dataset.arName||''));\n       if(!archive.length&&!c.overwrites)action('Set up Archive category…',()=>{\n         if(!direct())return;\n         add.click();type.value='4';createType();cf.elements.namedItem('name').value='Archive';\n         one('[data-create-note]').textContent='Create this category first. Then choose Move to Archive on the channel. This groups channels without hiding or locking them.';\n        });\n        if(archive.length===1&&parentOf(row)!==archive[0].dataset.arCategory){\n        action('Move to Archive · keeps access',()=>{\n         const target=targets.find(t=>t.dataset.arParent===archive[0].dataset.arCategory&&!t.dataset.arBefore&&valid(row,t));\n         if(target)stage(row,target);else status.textContent='Cannot move across custom permissions or into a full category.';\n        });\n       }\n       if(c.type===0&&!c.nsfw)action('Connect a bot feature…',()=>{panel.open=true;sideScroll();connect.elements.feature.focus()});\n      }\n     }\n     open(menu);\n    }\n    one('[data-st-context]').onclick=()=>actionsFor(pick.value);\n    for(const g of groups){\n     const plus=button('+');plus.setAttribute('aria-label','Add channel to '+labelFor(g.dataset.arCategory));\n     plus.onclick=()=>{if(!direct())return;add.click();startParent=cf.elements.parent.value=g.dataset.arCategory;type.value='0';createType();createPage('choose')};\n     g.querySelector('h3').append(plus);\n    }\n    const multi=button('Select multiple'),batch=make('div','st-batch'),checks=[],targetList=make('select'),prefix=make('input'),massMove=button('Move'),massEdit=button('Add prefix');\n    targetList.setAttribute('aria-label','Move selected channels to');prefix.placeholder='Name prefix';prefix.maxLength=20;prefix.setAttribute('aria-label','Name prefix');\n    for(const g of groups)targetList.append(option(g.dataset.arCategory,labelFor(g.dataset.arCategory)));\n    one('[data-st-fold]').before(multi);multi.dataset.multiToggle='';batch.hidden=true;batch.append(targetList,massMove,prefix,massEdit);arBoard.before(batch);\n    const chosen=()=>checks.filter(x=>x.checked).map(x=>x.closest('.ar-row'));\n    function countSelected(){multi.textContent=batch.hidden?'Select multiple':'Done ('+chosen().length+')';massMove.disabled=massEdit.disabled=!chosen().length}\n    multi.onclick=()=>{if(!canSwitch())return;batch.hidden=!batch.hidden;for(const x of checks){x.hidden=batch.hidden;x.checked=false}countSelected()};\n    for(const row of items){\n     const id=row.dataset.arItem;if(!allItems.some(x=>x.id===id))continue;\n     const line=row.matches('.ar-row')?row:row.querySelector('h3');\n     const more=button('•••');more.dataset.stMore='';more.setAttribute('aria-label','Actions for '+labelFor(id));\n     more.onclick=()=>actionsFor(id);line.append(more);\n     line.oncontextmenu=e=>{if(e.target.matches('input'))return;e.preventDefault();actionsFor(id)};\n     line.ondblclick=e=>{if(!e.target.closest('button,input')&&batch.hidden)inlineRename(row)};\n     line.addEventListener('click',e=>{\n      if(e.target.closest('button,input')||tapSource)return;\n      if(!batch.hidden&&line===row){e.stopPropagation();line.querySelector('[data-multi-row]').click();return}\n      if(!e.target.closest('[data-ar-display]')&&selectRow(id)&&isSmall())sideScroll();\n     });\n     if(line===row){\n      const x=make('input');x.type='checkbox';x.dataset.multiRow='';x.hidden=true;x.setAttribute('aria-label','Select '+labelFor(id));x.onchange=countSelected;line.prepend(x);checks.push(x);\n     }\n    }\n    countSelected();\n    massMove.onclick=()=>{\n     if(!canSwitch())return;\n     const rows=chosen().filter(x=>parentOf(x)!==targetList.value);\n     const pairs=rows.map(x=>[x,targets.find(t=>t.dataset.arParent===targetList.value&&!t.dataset.arBefore&&valid(x,t))]);\n     if(!rows.length||pairs.some(([,t])=>!t)||currentMoves().length+rows.length>30||history.length+rows.length>60||(targetList.value&&group(targetList.value).querySelectorAll('.ar-row').length+rows.length>50)){\n      status.textContent='Choose a different category. Check private access, capacity and the 30 move limit.';return\n     }\n     for(const [row,t] of pairs)stage(row,t);\n     multi.click();\n    };\n    massEdit.onclick=()=>{\n     if(!canSwitch())return;\n     const edits=currentEdits(),rows=chosen(),p=prefix.value.trim();\n     if(!p||rows.some(r=>(p+r.dataset.arName).length>100)||new Set([...edits.map(x=>x[1]),...rows.map(x=>x.dataset.arItem)]).size>12||history.length+rows.length>60){status.textContent='Enter a short prefix. A draft supports up to 12 edited items.';return}\n     for(const row of rows){\n      const id=row.dataset.arItem,c=allItems.find(x=>x.id===id);\n      history.push({edit:['channel',id,p+row.dataset.arName,edits.find(e=>e[1]===id)?.[3]??(c.type===0?c.topic||'':'')]});\n     }\n     future=[];update();show();multi.click();\n    };\n    const icons=make('details'),title=make('summary'),query=make('input'),palette=make('div','st-picker');\n    title.textContent='More icons';query.type='search';query.placeholder='Search icons';query.setAttribute('aria-label','Search icons');\n    icons.append(title,query,palette);one('[data-st-emoji]').after(icons);\n    for(const entry of '⚔️:pvm 🛡️:staff 🏹:ranged 💎:loot 🎁:giveaways 🎟️:tickets 📢:news 🔒:private ✅:verify 🪓:woodcutting ⛏️:mining 🎣:fishing 🧙:magic 🪙:coins 🐉:boss 🤝:recruitment 📊:scores 🏅:bingo 🗓️:calendar 🌍:public 🎵:music 🧰:tools 👋:welcome 🎬:stream'.split(' ')){\n     const [icon,key]=entry.split(':'),b=button(icon);b.title=key;b.setAttribute('aria-label',key);\n     b.onclick=()=>{if(name.value.length+icon.length+1<=100){name.value=icon+'-'+name.value;previewName();name.focus()}};palette.append(b);\n    }\n    query.oninput=()=>{for(const b of palette.children)b.hidden=!b.title.includes(query.value.trim().toLowerCase())};\n\n    function filterTree(){\n     const term=search.value.trim().toLowerCase(),kind=filter.value;\n     let count=0,rc=0;\n     const changed=new Set(history.map(h=>h.move?.[0]||h.edit?.[1]));\n     for(const g of groups){\n      const hit=labelFor(g.dataset.arCategory).toLowerCase().includes(term);\n      let n=0;\n      for(const row of all(g,'.ar-row')){\n       const match=(kind==='all'||kind===row.dataset.arKind||kind==='edited'&&changed.has(row.dataset.arItem))&&(hit||row.dataset.arName.toLowerCase().includes(term));\n       row.hidden=!match;if(match)n++;\n      }\n      g.hidden=!n&&!(hit&&(kind==='all'||kind==='edited'&&changed.has(g.dataset.arCategory))&&(g.dataset.arCategory||arBoard.hasAttribute('data-dragging')));\n      if(!g.hidden)count+=n+Number(!!g.dataset.arCategory);\n     }\n     for(const b of list.children){\n      const match=(kind==='role'||kind==='all'||kind==='edited'&&changed.has(b.dataset.roleId))&&b.textContent.toLowerCase().includes(term);\n      b.hidden=!match;if(match)rc++;\n     }\n     roles.hidden=!rc;if(term||kind==='role'||kind==='edited')roles.open=true;\n     fold.hidden=!count;one('[data-st-count]').textContent=term||kind!=='all'?(count+rc)+' matches':'';one('[data-st-none]').hidden=!!(count+rc);\n    }\n    workspace.addEventListener('keydown',e=>{if(e.key==='Escape'&&tapSource){tapSource=null;src.value='';clearHighlight();update()}});\n    function runFilter(){if(search.value||filter.value!=='all')groups.forEach(g=>collapse(g,false));syncFold();filterTree()}\n    search.oninput=filter.onchange=runFilter;\n    one('[data-st-clear]').onclick=()=>{search.value='';filter.value='all';runFilter()};\n    function step(dir){\n     const s=item(pick.value);if(!s)return;\n     const peers=Array.from(s.parentNode.children).filter(x=>x.dataset.arKind===s.dataset.arKind);\n     const i=peers.indexOf(s);if(!peers[i+dir])return;\n     const before=peers[dir<0?i-1:i+2]?.dataset.arItem||'';\n     return targets.find(t=>t.dataset.arParent===parentOf(s)&&t.dataset.arBefore===before&&valid(s,t));\n    }\n    function moveTo(){const s=item(pick.value);return s&&targets.find(t=>t.dataset.arParent===category.value&&!t.dataset.arBefore&&valid(s,t))}\n    up.onclick=()=>stage(item(pick.value),step(-1));down.onclick=()=>stage(item(pick.value),step(1));\n    category.onchange=()=>{relocate.disabled=!moveTo()||category.value===parentOf(item(pick.value))};\n    relocate.onclick=()=>{if(!relocate.disabled)stage(item(pick.value),moveTo())};\n    let editing='';\n    hasInput=()=>{\n     const c=allItems.find(v=>v.id===editing);if(!c)return false;\n     const old=currentEdits().find(e=>e[1]===editing);\n     return name.value!==(old?.[2]||c.name)||(c.type===0&&topic.value!==(old?.[3]??c.topic??''))||(c.kind==='role'&&color.value.toLowerCase()!==(old?.[3]||c.color||'#000000').toLowerCase());\n    };\n    function keepInput(e){\n     if(!hasInput())return;\n     e.preventDefault();e.stopImmediatePropagation();pick.value=editing;\n     feedback.textContent='Save to draft or cancel your edits before switching items.';name.focus();\n    }\n    const cancel=button('Reset');stageButton.after(cancel);cancel.onclick=show;\n    pick.addEventListener('change',keepInput,true);\n    arBoard.addEventListener('click',e=>{if(!tapSource&&e.target.closest('[data-ar-display]'))keepInput(e)},true);\n    arBoard.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.closest('[data-ar-display]'))keepInput(e)},true);\n    for(const b of [list,reviewButton,add,undo,redo,reset])b.addEventListener('click',keepInput,true);\n    function previewName(){\n     const c=allItems.find(x=>x.id===pick.value);if(!c)return;\n     const box=one('[data-st-preview]');box.textContent=(c.kind==='role'?'● ':c.type===0?'# ':c.type===2?'◉ ':'▾ ')+(name.value.trim()||c.name)+(c.type===0&&topic.value?'\\n'+topic.value:'');\n     box.style.color=c.kind==='role'?color.value:'';\n    }\n    for(const [icon,title] of [['💬','Chat'],['📌','Notice'],['📜','Rules'],['🎮','Gaming'],['🏆','Events'],['🎙️','Voice']]){\n     const b=button(icon);b.title=title;b.setAttribute('aria-label','Toggle '+title+' icon');\n     b.onclick=()=>{const prefix=icon+'-';const next=name.value.startsWith(prefix)?name.value.slice(prefix.length):prefix+name.value;if(next.length<=100){name.value=next;previewName();name.focus()}};\n     one('[data-st-emoji]').append(b);\n    }\n    for(const f of [name,color,topic])f.addEventListener('input',previewName);\n    one('[data-ar-colors]').addEventListener('click',previewName);\n    const back=one('[data-mobile-back]');\n    const moveBlock=motion.closest('details');\n    moveBlock.addEventListener('toggle',()=>{\n     if(moveBlock.open&&hasInput()){moveBlock.open=false;feedback.textContent='Save or reset your edits first.';name.focus()}\n    });\n    fields.before(moveBlock);\n    for(const b of [up,down,relocate,preview,multi,massMove,massEdit])b.addEventListener('click',keepInput,true);\n    arBoard.addEventListener('dragstart',keepInput,true);\n    arBoard.addEventListener('click',e=>{if(e.target.closest('[data-ar-source]')||tapSource)keepInput(e)},true);\n    back.addEventListener('click',keepInput,true);\n    back.onclick=()=>{\n     const s=item(pick.value),target=s?.querySelector('[data-ar-display]')||Array.from(list.children).find(b=>b.dataset.roleId===pick.value);\n     pick.value='';show();\n     const focus=target&&!target.closest('[hidden],[data-folded],details:not([open])')?target:search;\n     focus.focus({preventScroll:true});focus.scrollIntoView?.({block:'nearest'});\n    };\n    side.addEventListener('keydown',e=>{if(e.key==='Escape')back.click()});\n    name.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();stageButton.click()}});\n    let task='',lastItem='';\n    function selected(){\n     editing=pick.value;\n     side.hidden=!editing;workspace.toggleAttribute('data-editing',!!editing);\n     motion.closest('details').hidden=!item(editing);\n     const c=allItems.find(x=>x.id===pick.value),s=item(pick.value);\n     for(const row of items)row.toggleAttribute('data-current',row===s);\n     one('[data-st-hint]').hidden=!!c;one('[data-st-heading]').textContent=!c?'Edit an item':c.kind==='role'?'Edit role':c.type===4?'Edit category':c.type===2?'Edit voice channel':'Edit text channel';\n     if(lastItem!==editing){\n      lastItem=editing;\n      motion.closest('details').open=task==='move'&&!!s;\n      if(c)guide('');\n      side.scrollTop=0;\n      for(const more of fields.querySelectorAll('details'))more.open=false;\n     }\n     panel.hidden=c?.type!==0||!!c?.nsfw;\n     if(!panel.hidden){\n      connect.elements.channel.value=c.id;\n      if(connect.dataset.selected!==c.id){\n       panel.open=false;connect.dataset.selected=c.id;\n       const existing=Object.entries(model.links||{}).filter(([,v])=>v.channel===c.id).map(([key])=>key);\n       one('[data-current-link]').textContent=existing.length?'Linked to '+existing.join(', '):'Choose a purpose for #'+c.name+'.';\n       connect.elements.feature.value=existing[0]||(/weekly|report/.test(c.name)?'weekly':/bye|leave/.test(c.name)?'goodbye':/command/.test(c.name)?'commands':'welcome');\n       linkPreview();\n      }\n     }\n     motion.hidden=!s;previewName();\n     if(!s)return;\n     const siblings=Array.from(s.parentNode.children).filter(x=>x.dataset.arKind===s.dataset.arKind);\n     one('[data-motion-result]').textContent=(s.dataset.arKind==='category'?'Category':labelFor(parentOf(s)))+' · '+(siblings.indexOf(s)+1)+' of '+siblings.length;\n     up.disabled=!step(-1);down.disabled=!step(1);\n     category.closest('label').hidden=relocate.hidden=s.dataset.arKind==='category';\n     category.replaceChildren();\n     const allowedParents=new Set(targets.filter(t=>!t.dataset.arBefore&&valid(s,t)).map(t=>t.dataset.arParent));\n     for(const g of groups){\n      const id=g.dataset.arCategory;\n      if(id===parentOf(s)||allowedParents.has(id))category.append(option(id,labelFor(id)));\n     }\n     category.value=parentOf(s);relocate.disabled=true;\n     one('[data-move-note]').textContent=s.dataset.arKind!=='category'&&(s.dataset.arAccess==='1'||group(parentOf(s))?.dataset.arAccess==='1')?'Custom permissions keep this channel in its current category.':'';\n    }\n    onSelection=selected;\n    function syncStudio(){\n     const edits=currentEdits(),moves=currentMoves(),n=edits.length+moves.length;\n     workspace.toggleAttribute('data-draft',!!history.length||!!future.length);mobileReview.hidden=save.disabled;mobileReview.onclick=()=>reviewButton.click();reviewButton.disabled=save.disabled;reviewButton.textContent=n?'Review changes ('+n+')':'Review changes';\n     add.disabled=submitting||locked;\n     one('[data-publishing]').hidden=!submitting;\n     for(const b of list.children){\n      const r=model.roles.find(x=>x.id===b.dataset.roleId),e=edits.find(x=>x[1]===r.id);\n      b.textContent='● '+(e?.[2]||r.name)+(b.disabled?' · Read only':'');b.style.borderLeft='5px solid '+(e?.[3]||r.color||'#888');\n     }\n     for(const o of [...pick.options,...src.options]){\n      const c=allItems.find(c=>c.id===o.value);if(!c)continue;\n      const display=edits.find(e=>e[1]===c.id)?.[2]||c.name;\n      o.textContent=(c.kind==='role'?'Role':c.type===4?'Category':c.type===2?'Voice':'Text')+' · '+display;\n     }\n     for(const t of targets)if(t.dataset.arBefore&&t.dataset.arLane==='category')t.dataset.arLabel='Before category '+labelFor(t.dataset.arBefore);else if(!t.dataset.arBefore)t.dataset.arLabel=t.dataset.arLane==='category'?'End of categories':'End of '+labelFor(t.dataset.arParent)+' · '+t.dataset.arLane;\n     filterTree();selected();\n    }\n    onUpdate=syncStudio;\n    reviewButton.onclick=()=>{\n     const box=one('[data-st-summary]');box.replaceChildren();\n     function line(value){const p=make('p');p.textContent=value;box.append(p)}\n     \n     for(const [id,parent,before] of currentMoves())line('Move '+labelFor(id)+(item(id).dataset.arKind==='category'?'':' into '+labelFor(parent))+(before?' before '+labelFor(before):' to the end'));\n     for(const [kind,id,n,v] of currentEdits()){\n      const c=allItems.find(c=>c.id===id);\n      line((kind==='role'?'Role · ':'')+c.name+(c.name!==n?' → '+n:'')+(kind==='role'&&v!==c.color?' · '+v:c.type===0&&v!==(c.topic||'')?'\\nTopic → '+(v||'Remove topic'):''));\n     }\n     open(dialog);\n    };\n    const cf=one('.st-channel'),rf=one('.st-role');\n    const choices=one('[data-choices]'),check=one('[data-create-check]'),yes=one('[data-create-yes]'),goBack=one('[data-create-back]');\n    const kinds={'0':['#','Text channel','Chat, announcements or drops'],'2':['◉','Voice channel','A place to talk together'],'4':['▤','Category','A folder for related channels'],role:['◎','Role','A name and colour for a group of members']};\n    let page,approved=false,startParent='',pendingForm=null;\n    function taskButton(el,icon,label,hint){\n     const mark=make('i'),text=make('span'),sub=make('small');\n     mark.setAttribute('aria-hidden','true');mark.textContent=icon;text.textContent=label;sub.textContent=hint;\n     text.append(sub);el.append(mark,text);\n    }\n    for(const opt of type.options){\n     const b=button('');taskButton(b,...kinds[opt.value]);b.dataset.kind=opt.value;\n     b.onclick=()=>{type.value=opt.value;createType();(type.value==='role'?rf:cf).elements.namedItem('name').focus()};\n     choices.append(b);\n    }\n    const privateLink=make('a');privateLink.href='/discord-editor?tab=access#new-access';taskButton(privateLink,'◇','Private channel','Choose who can see it');if(model.privateReady)choices.append(privateLink);\n    function createPage(next){\n     page=next;approved=false;yes.disabled=false;yes.textContent='Create in Discord';\n     choices.hidden=next!=='choose';check.hidden=next!=='review';goBack.hidden=next==='choose';\n     cf.hidden=next!=='details'||type.value==='role';if(rf)rf.hidden=next!=='details'||type.value!=='role';\n     one('[data-create-heading]').textContent=next==='choose'?'What would you like to add?':next==='details'?'New '+kinds[type.value][1].toLowerCase():'Check before creating';\n     if(next==='choose')for(const f of [cf,rf].filter(Boolean))f.elements.namedItem('name').setCustomValidity('');\n     create.scrollTop=0;\n    }\n    goBack.onclick=()=>{if(page==='details'){createPage('choose');choices.querySelector('button').focus()}else{createPage('details');pendingForm.elements.namedItem('name').focus()}};\n    function checkCreation(f){\n     pendingForm=f;\n     const summary=one('[data-create-summary]'),n=f.elements.namedItem('name').value.trim(),parent=cf.elements.parent.value;\n     summary.replaceChildren();\n     const line=(key,value)=>{const p=make('div'),label=make('small'),strong=make('strong');label.textContent=key;strong.textContent=value;p.append(label,strong);summary.append(p)};\n     line(kinds[type.value][1],n);\n     line('Server',one('.st-tree h2').textContent);\n     if(f===rf)line('Colour',rf.elements.color.value);\n     else if(type.value!=='4')line('Category',parent?labelFor(parent):'No category');\n     const duplicate=(f===rf?model.roles:model.channels.filter(x=>x.type===Number(type.value))).some(x=>x.name.toLowerCase()===n.toLowerCase());\n     one('[data-create-note]').textContent=(duplicate?'This name is already in use. ':'')+(f===rf?'This role starts without extra permissions.':type.value==='4'?'This category uses the server’s default access.':parent?'Channel access follows the selected category.':'This channel uses the server’s default access.')+' Creating it changes Discord immediately.';\n     createPage('review');goBack.focus();\n    }\n    yes.onclick=()=>{\n     if(page!=='review'||!pendingForm||submitting||locked||history.length)return;\n     if(pendingForm.elements.namedItem('name').value.trim()!==one('[data-create-summary] strong').textContent){createPage('details');return}\n     approved=true;pendingForm.hidden=false;\n     try{pendingForm.requestSubmit()}finally{approved=false;pendingForm.hidden=true}\n    };\n    one('[data-task=add]').onclick=()=>add.click();\n    const moveTask=one('[data-task=move]'),roleTask=one('[data-task=roles]'),how=one('[data-how]');\n    const defaultHint=how.textContent;\n    const guideExit=button('Cancel');guideExit.hidden=true;how.after(guideExit);\n    guideExit.onclick=()=>one('[data-st-clear]').click();\n    moveTask.hidden=!items.some(x=>x.dataset.arMovable==='1');\n    roleTask.hidden=!model.roles.length;\n    function guide(next){\n     task=next;\n     how.textContent=next==='move'?'Choose a channel or category, then use the arrows to move it.':next==='roles'?'Choose a role below to edit its name or colour.':defaultHint;\n     workspace.toggleAttribute('data-guiding',!!task);guideExit.hidden=!task;\n    }\n    for(const [el,key] of [[moveTask,'move'],[roleTask,'roles']])el.onclick=()=>{\n     if(!canSwitch())return;\n     if(!batch.hidden)multi.click();\n     search.value='';filter.value=key==='roles'?'role':'all';\n     groups.forEach(g=>collapse(g,false));runFilter();guide(key);\n     const target=key==='roles'?list.querySelector('button:not(:disabled)')||roles:arBoard.querySelector('.ar-row [data-ar-display]')||arBoard.querySelector('[data-ar-display]');\n     target?.focus({preventScroll:true});one('.st-tree').scrollIntoView?.({block:'start'});\n    };\n    filter.addEventListener('change',()=>guide(''));\n    one('[data-st-clear]').addEventListener('click',()=>guide(''));\n    const help=one('[data-guide-toggle]');\n    help.onclick=()=>{const active=workspace.toggleAttribute('data-guides');help.setAttribute('aria-expanded',String(active));help.textContent=active?'Close guide':'Quick guide'};\n    for(const b of [roleTask,moveTask,one('[data-task=add]')])b.addEventListener('click',()=>{if(workspace.hasAttribute('data-guides'))help.click()});\n\n    function createType(){\n     const role=type.value==='role',cat=type.value==='4';\n     cf.hidden=role;if(rf)rf.hidden=!role;\n     cf.elements.namedItem('type').value=role?'0':type.value;\n     if(cat)cf.elements.parent.value='';cf.elements.parent.closest('label').hidden=cat;\n     createPage('details');\n     cf.querySelector('[type=submit]').textContent=cat?'Review category →':'Review channel →';\n     cf.elements.namedItem('name').placeholder=cat?'e.g. Clan events':type.value==='2'?'e.g. Raid lounge':'e.g. raid-planning';\n     if(!cat&&startParent&&cf.elements.parent.value==='')cf.elements.parent.value=startParent;\n    }\n    type.onchange=createType;\n    add.onclick=()=>{\n     if(history.length){status.textContent='Finish your draft first. Review changes to publish, or discard the draft to start over.';status.scrollIntoView?.({block:'center'});return}\n     cf.reset();rf?.reset();startParent='';\n     const s=item(pick.value);type.value=filter.value==='role'&&rf?'role':filter.value==='voice'?'2':'0';\n     cf.elements.parent.value=s?(s.dataset.arKind==='category'?s.dataset.arItem:parentOf(s)):'';\n     startParent=cf.elements.parent.value;createType();createPage('choose');open(create);\n    };\n    for(const f of [cf,rf].filter(Boolean))f.onsubmit=e=>{\n     if(submitting||history.length||locked||f.hidden){e.preventDefault();return}\n     const input=f.elements.namedItem('name');\n     if(!input.value.trim()){e.preventDefault();input.setCustomValidity('Enter a name first.');input.reportValidity();input.oninput=()=>input.setCustomValidity('');return}\n     if(!approved){e.preventDefault();checkCreation(f);return}\n     approved=false;submitting=true;yes.disabled=true;yes.textContent='Creating…';f.querySelector('[type=submit]').disabled=true;\n    };\n    for(const b of [undo,redo,reset])b.addEventListener('click',show);\n    form.addEventListener('submit',e=>{if(!dialog.open){e.preventDefault();e.stopImmediatePropagation();reviewButton.click()}else close(dialog)},true);\n    syncStudio();\n   }\n   const backup=workspace.querySelector('[data-ar-backup]');backup.addEventListener('click',()=>{const json=JSON.stringify({schema:1,kind:'layout-order',guild:model.guild,channels:model.channels.map(c=>[c.id,c.type,c.parent,c.position])});if(typeof URL.createObjectURL!=='function'){status.textContent='Open My designs & backups to copy the starting layout.';return}const url=URL.createObjectURL(new Blob([json],{type:'application/json'}));const a=make('a');a.href=url;a.download='escapers-starting-layout.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});\n   const previous=workspace.querySelector('[data-ar-previous-backup]');let previousJSON=null;try{previousJSON=sessionStorage.getItem('escapers-builder-backup:'+model.guild)}catch{}\n   if(previous&&previousJSON){previous.hidden=false;previous.addEventListener('click',()=>{if(typeof URL.createObjectURL!=='function')return;const url=URL.createObjectURL(new Blob([previousJSON],{type:'application/json'})),a=make('a');a.href=url;a.download='escapers-pre-publish-layout.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)})}\n   let stored=null;try{stored=JSON.parse(sessionStorage.getItem(draftKey)||'null')}catch{}\n   if(stored?.fingerprint===model.fingerprint&&Array.isArray(stored.operations)&&stored.operations.length<=60){\n    restoring=true;let ok=true;\n    for(const h of stored.operations){if(h.move){const [id,parent,before]=h.move;refreshTargets();const t=targets.find(t=>t.dataset.arParent===parent&&t.dataset.arBefore===before&&valid(item(id),t));if(!t||!stage(item(id),t)){ok=false;break}}\n     else if(Array.isArray(h.edit)&&h.edit.length===4&&allItems.some(c=>c.id===h.edit[1]&&c.kind===h.edit[0])&&typeof h.edit[2]==='string'&&typeof h.edit[3]==='string')history.push({edit:h.edit});else{ok=false;break}}\n    if(!ok){while(history.length)unstage(true);future=[]}restoring=false;update();\n    if(ok&&history.length)status.textContent='Unpublished draft restored from this browser tab.';\n   }else if(stored){try{sessionStorage.removeItem(draftKey)}catch{}status.textContent='A previous draft was not restored because the live server changed.'}\n  }\n  const keyboard=e=>{if(!workspace.isConnected||submitting||locked||e.target.matches?.('input,textarea,select')||!(e.ctrlKey||e.metaKey))return;if(e.key.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?redo:undo).click()}else if(e.key.toLowerCase()==='y'){e.preventDefault();redo.click()}};\n  workspace.addEventListener('keydown',keyboard);\n  form.addEventListener('submit',async e=>{\n   if(!history.length||submitting||locked){e.preventDefault();return}\n   if(!builder||typeof window.fetch!=='function'){submitting=true;update();src.disabled=true;status.textContent='Publishing layout to Discord…';return}\n   e.preventDefault();const body=new URLSearchParams(new FormData(form));try{sessionStorage.setItem('escapers-builder-backup:'+model.guild,JSON.stringify({schema:1,kind:'layout-order',guild:model.guild,channels:model.channels.map(c=>[c.id,c.type,c.parent,c.position])}))}catch{}submitting=true;update();src.disabled=true;status.textContent='Publishing reviewed draft to Discord…';\n   try{\n    const r=await fetch('/discord-editor',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body,credentials:'same-origin',redirect:'error',cache:'no-store'});\n    if(!r.headers?.get('content-type')?.includes('application/json'))throw Error('Unconfirmed response');\n    const result=await r.json();if(typeof result.message!=='string')throw Error('Unconfirmed response');\n    if(!r.ok||!result.ok||result.data?.partial){locked=true;status.textContent=result.message+' Refresh the live layout before another publish.';return}\n    try{sessionStorage.removeItem(draftKey)}catch{}\n    history=[];future=[];\n    const response=await fetch('/discord-editor?tab=builder',{credentials:'same-origin',cache:'no-store',redirect:'error'});if(!response.ok)throw Error('Refresh failed');\n    const doc=new DOMParser().parseFromString(await response.text(),'text/html'),next=doc.querySelector('.de-builder-workspace');if(!next)throw Error('Refresh failed');\n    workspace.replaceWith(next);window.removeEventListener('beforeunload',beforeLeave);initArrange(next);next.querySelector('[data-ar-status]').textContent=result.message;\n   }catch{locked=true;status.textContent='Could not refresh or confirm the result. Review the live server before retrying.'}\n   finally{if(workspace.isConnected){submitting=false;if(locked){\n     const links=make('div','st-shortcuts');\n     for(const [title,tab] of [['Check live layout','builder'],['Review backup','designs']]){\n      const a=make('a');a.href='/discord-editor?tab='+tab;a.textContent=title;links.append(a);\n     }\n     status.after(links);\n     workspace.setAttribute('data-locked','');for(const b of all(workspace,'button'))b.disabled=true;save.disabled=true;undo.disabled=true;redo.disabled=true;reset.disabled=true;src.disabled=true;dest.disabled=true;preview.disabled=true}}}\n  });\n  function beforeLeave(e){if(workspace.isConnected&&(history.length||hasInput())&&!submitting){e.preventDefault();e.returnValue=''}}\n  window.addEventListener('beforeunload',beforeLeave);\n  arControls.hidden=false;arBoard.setAttribute('data-ready','');if(!builder||!history.length)update();\n }\n }\n initArrange();\n const toolMenu=document.querySelector('.focus-editor details');\n if(toolMenu){\n  document.addEventListener('click',e=>{if(!toolMenu.contains(e.target))toolMenu.open=false});\n  toolMenu.addEventListener('keydown',e=>{if(e.key==='Escape'){toolMenu.open=false;toolMenu.querySelector('summary').focus()}});\n }\n\n for(const button of all(document,'[data-de-download]')){\n  const area=document.getElementById(button.dataset.deDownload);\n  if(!area||typeof URL.createObjectURL!=='function')continue;\n  button.hidden=false;button.addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([area.value],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=area.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});\n }\n for(const form of all(document,'form[action=\"/discord-editor\"]')){\n  const action=form.querySelector('[name=action]')?.value;\n  const color=form.querySelector('input[type=color][name=color]'),name=form.querySelector('input[name=name]');\n  if(color&&['role-create','role-edit'].includes(action)){\n   const panel=make('div','de-preset-buttons');\n   for(const [label,value] of [['Gold','#d6ae64'],['Green','#7ea889'],['Blue','#79aee4'],['Purple','#b18ae0'],['Pink','#e0a5b8'],['Grey','#9299a8']]){\n    const button=make('button');button.type='button';button.textContent=label;button.dataset.deColor=value;button.style.setProperty('--preset',value);button.addEventListener('click',()=>{color.value=value;color.dispatchEvent(new Event('input',{bubbles:true}));color.dispatchEvent(new Event('change',{bubbles:true}))});panel.append(button);\n   }\n   color.closest('label').after(panel);\n  }\n  if(name&&!form.matches('.st-channel')&&['channel-create','channel-edit','channel-rename','voice-edit'].includes(action)){\n   const panel=make('div','de-preset-buttons');\n   for(const [label,emoji] of [['Welcome','👋'],['Rules','📜'],['Chat','💬'],['Events','📅'],['PvM','⚔️'],['Loot','💰'],['Voice','🎙️']]){\n    const button=make('button');button.type='button';button.textContent=emoji;button.title=label;button.setAttribute('aria-label','Add '+label+' emoji');button.dataset.deEmoji=emoji;button.addEventListener('click',()=>{if(name.value.startsWith(emoji))return;if((emoji+'-'+name.value).length>100)return;name.value=emoji+'-'+name.value;name.dispatchEvent(new Event('input',{bubbles:true}));name.focus()});panel.append(button);\n   }\n   name.closest('label').after(panel);\n  }\n }\n\n const messageForm=document.querySelector('.de-message-form');\n if(messageForm){\n  const p=document.querySelector('[data-de-message-preview]'),note=document.querySelector('[data-de-message-status]'),submit=messageForm.querySelector('button[type=submit]'),f=messageForm.elements;\n  const update=()=>{p.querySelector('[data-de-message-title]').textContent=f.title.value;p.querySelector('[data-de-message-body]').textContent=f.body.value;p.style.borderLeftColor=f.color.value;f.confirm.checked=false};\n  messageForm.addEventListener('input',e=>{if(e.target!==f.confirm)update()});\n  for(const btn of all(document,'[data-de-message-starter]'))btn.addEventListener('click',()=>{f.title.value=btn.dataset.title;f.body.value=btn.dataset.body;update()});\n  if(typeof window.fetch==='function')messageForm.addEventListener('submit',async e=>{\n   e.preventDefault();if(submit.disabled||!f.confirm.checked)return;\n   const body=new URLSearchParams(new FormData(messageForm));submit.disabled=true;note.textContent='Posting to Discord…';\n   try{\n    const r=await fetch('/discord-editor',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded'},body,credentials:'same-origin',redirect:'error',cache:'no-store'});\n    if(!r.headers?.get('content-type')?.includes('application/json'))throw Error('Unknown result');\n    const result=await r.json();if(typeof result.message!=='string')throw Error('Unknown result');note.textContent=result.message;\n    if(r.ok&&result.ok){f.confirm.checked=false;submit.disabled=false}else{note.textContent+=' Check the selected Discord channel before retrying.';submit.disabled=true}\n   }catch{note.textContent='Posting could not be confirmed. Check Discord and reload this page before retrying.'}\n  });\n }\n})();\n\n{const field=document.querySelector('#feature-status-search'),term=new URLSearchParams(location.search).get('find');if(field&&term){field.value=term.slice(0,80);field.dispatchEvent(new Event('input',{bubbles:true}))}}";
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
 root.addEventListener('error',ev=>{if(ev.target.matches?.('.bl-drops img'))ev.target.hidden=true},true);
 if(root.hasAttribute('data-preview')){
  for(const el of all('form button, form input, form select'))el.disabled=true;
  root.addEventListener('submit',evt=>evt.preventDefault(),true);
  for(const link of all('a[href^="/bingo?"]'))link.removeAttribute('href');
  return;
 }
 const valueBox=q('[data-value]');
 if(valueBox&&typeof fetch==='function'){
  const id=q('[data-live-board]').dataset.event;
  const fetchValue=async()=>{
   try{
    const response=await fetch('/bingo?event='+id+'&award=1',{cache:'no-store',signal:AbortSignal.timeout(12000)});
    const {award}=await response.json();
    valueBox.textContent=award?'Most valuable · '+award.name+' · ~'+Number(award.gp).toLocaleString()+' GP':'No recent trade prices available.';
   }catch{valueBox.textContent='Prices unavailable.'}
  };
  void fetchValue();
 }
 const pinList=all('[data-pin]');
 if(pinList.length){
  const key='escapers.templates.'+document.documentElement.dataset.preference;
  let pins=[];
  try{const list=JSON.parse(localStorage.getItem(key));if(Array.isArray(list))pins=list}catch{}
  const paint=()=>{
   for(const el of pinList){
    const saved=pins.includes(el.dataset.pin);
    el.textContent=saved?'★ Favourite':'☆ Favourite';el.setAttribute('aria-pressed',String(saved));
   }
   const box=q('[data-bingo-event]').parentElement;
   for(const el of [...pinList].sort((a,b)=>Number(pins.includes(b.dataset.pin))-Number(pins.includes(a.dataset.pin))))box.insertBefore(el.closest('[data-bingo-event]'),box.querySelector(':scope > .b-credits'));
  };
  for(const el of pinList)el.onclick=()=>{
   pins=pins.includes(el.dataset.pin)?pins.filter(x=>x!==el.dataset.pin):[...pins,el.dataset.pin];
   try{localStorage.setItem(key,JSON.stringify(pins))}catch{}
   paint();el.focus();
  };
  paint();
 }
 const connection=document.createElement('p');
 connection.className='b-feedback';connection.setAttribute('role','status');connection.hidden=true;root.prepend(connection);
 const disconnected=()=>{connection.hidden=false;connection.textContent='Offline · Waiting to reconnect. Unsaved actions have not been sent.'};
 const connected=()=>{connection.hidden=false;connection.textContent='Back online · Check your changes before retrying.';setTimeout(()=>connection.hidden=true,5000)};
 if(navigator.onLine===false)disconnected();
 window.addEventListener('online',connected);window.addEventListener('offline',disconnected);
 root.addEventListener('bingo-dispose',()=>{window.removeEventListener('online',connected);window.removeEventListener('offline',disconnected)},{once:true});
 const normal=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
 const waiting=q('[data-lobby]');
 function notifyPlayer(){
  const current=q('[data-personal]')||q('[data-lobby]'),note=q('[data-player-notice]');
  if(!current||!note||q('form [value="bingo-register"]'))return;
  const id=current.dataset.lobby||q('[data-live-board]')?.dataset.event;
  const key='escapers.bingo.player.'+document.documentElement.dataset.preference+'.'+id;
  let last;
  try{last=JSON.parse(localStorage.getItem(key))}catch{}
  const team=current.dataset.team,shown=!!q('[data-personal]'),alerts=[];
  if(team&&last?.team!==team)alerts.push('Your team is '+team+'.');
  if(!team&&last?.team)alerts.push('You’re back on the waiting list.');
  if(shown&&last?.shown===false)alerts.push('The board is now visible.');
  const decisions=[];
  for(const item of all('[data-decision]')){
   const {decision,when,index}=item.dataset;
   if(!['approved','rejected'].includes(decision))continue;
   const token=decision+':'+index+':'+when;
   decisions.push(token);
   if(last?.decisions&&!last.decisions.includes(token))alerts.push(item.querySelector('strong').textContent+' '+decision+'.');
  }
  try{localStorage.setItem(key,JSON.stringify({team,shown,decisions}))}catch{}
  if(alerts.length){
   note.textContent=alerts.slice(0,3).join(' ')+(alerts.length>3?' See My drops for more.':'');
   note.hidden=false;
   setTimeout(()=>note.hidden=true,10000);
  }
 }
 notifyPlayer();
 if(waiting&&!q('form [value="bingo-register"]')){
  let busy=false;
  const checkLobby=async()=>{
   if(document.hidden||busy||!root.isConnected)return;
   busy=true;
   try{
    const url=new URL('/bingo',location.origin);
    url.searchParams.set('event',waiting.dataset.lobby);url.searchParams.set('lobby','1');
    const r=await fetch(url.href,{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(r.status===403){location.replace(url.href);return}
    if(!r.ok||r.redirected)return;
    const next=new DOMParser().parseFromString(await r.text(),'text/html');
    const lobby=next.querySelector('[data-lobby]');
    if(!lobby||lobby.dataset.lobby!==waiting.dataset.lobby||!root.isConnected)return;
    const old=waiting.cloneNode(true),fresh=lobby.cloneNode(true);
    for(const el of [old,lobby])el.querySelectorAll('[data-bingo-time],[data-player-notice]').forEach(n=>n.remove());
    const clock=waiting.querySelector('[data-bingo-time]'),nextClock=fresh.querySelector('[data-bingo-time]');
    if(nextClock&&clock?.dataset.bingoTime!==nextClock.dataset.bingoTime){location.replace(url.href);return}
    if(old.innerHTML!==lobby.innerHTML||!!clock!==!!nextClock||waiting.dataset.team!==fresh.dataset.team){
     if(nextClock)nextClock.replaceWith(clock);
     const focused=waiting.contains(document.activeElement)?document.activeElement.closest('button,a'):null;
     waiting.dataset.team=fresh.dataset.team;waiting.dataset.covered=fresh.dataset.covered;
     waiting.replaceChildren(...fresh.childNodes);
     if(focused)waiting.querySelector('form button,.bl-entry a')?.focus({preventScroll:true});
     notifyPlayer();
    }
   }catch{}finally{busy=false}
  };
  setInterval(checkLobby,15000);
  document.addEventListener('visibilitychange',checkLobby);
 }
 const board=q('[data-live-board]'),tools=q('[data-tools]');
 const skin=q('[data-board-theme]'),statsSkin=q('[data-stats-theme]');
 function chooseSkin(value,save){
  const name=['raids','wilderness'].includes(value)?value:'';
  if(board)board.dataset.skin=name||'winter';
  if(skin)skin.value=name;
  if(statsSkin)statsSkin.value=name;
  if(save)try{localStorage.setItem('bingoRivalsTheme',name)}catch{}
 }
 if(skin){
  let initial='';
  try{initial=localStorage.getItem('bingoRivalsTheme')}catch{}
  chooseSkin(initial,false);skin.hidden=false;
  skin.onchange=()=>{chooseSkin(skin.value,true);skin.blur()};
 }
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
   const gif=file.type==='image/gif';
   img.classList.remove('zoom');
   img.onclick=gif?()=>img.classList.toggle('zoom'):null;
   if(gif)img.alt='Animated Bingo stats. Tap to zoom.';
   
   get('save').textContent=gif?'Save GIF':'Save PNG';
   get('send').textContent=gif?'Share GIF':expected===1?'Share image':i?'Share page':'Share overview';
   get('png').hidden=gif||!(window.ClipboardItem&&navigator.clipboard?.write);
   get('png').textContent=expected===1?'Copy image':'Copy';
   get('actions').hidden=false;
  }
  get('back').onclick=()=>showPage(current-1);
  get('forward').onclick=()=>showPage(current+1);
  async function renderCard(){
   clearImage();
   if(!snapshot||!dialog.open||!picker.value)return;
   const gif=get('gif').checked,type=gif?'image/gif':'image/png';
   get('presetrow').hidden=!gif;
   const n=revision,base='bingo-'+board.dataset.event.slice(-6);
   const path='/bingo?event='+board.dataset.event+'&version='+snapshot.version+'&dropImage='+picker.value+(gif?'&gif=1'+(get('preset').value==='cinematic'?'':'&preset='+get('preset').value):'')+(get('theme').value?'&theme='+get('theme').value:'')+(get('labels').checked?'&names=1':'');
   controller=new AbortController();
   hint.textContent=gif?'Creating animation…':'Loading confirmed drops…';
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
     if(blob.type!==type)throw Error();
     files.push(new File([blob],gif?base+'-stats.gif':base+'-'+String(i+1).padStart(2,'0')+(i||total===1?'-drops':'-overview')+'.png',{type}));
     urls.push(URL.createObjectURL(blob));
     if(!i)showPage(0);
     else get('forward').disabled=current+1>=files.length;
    }
    hint.textContent=gif?'Tap the preview to zoom. Save the GIF to attach it in Discord.':'';
   }catch{
    if(n===revision){
     clearImage();hint.textContent=gif?'Animation unavailable. Refresh scores or switch off Animated GIF.':'Could not load the full set. Refresh scores and try again.';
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
  statsSkin.onchange=()=>{chooseSkin(statsSkin.value,true);return renderCard()};
  picker.onchange=get('labels').onchange=get('gif').onchange=renderCard;
  get('preset').onchange=renderCard;
  dialog.onclose=()=>{serial++;switchView('gallery');clearImage()};
  async function sendPages(list){
   const n=revision;
   try{await navigator.share({files:list})}catch(err){
    if(n===revision&&err.name!=='AbortError')hint.textContent=list.length>1?'Try sharing one page at a time.':'Save the file and attach it in Discord.';
   }
  }
  get('send').onclick=()=>sendPages([file]);
  get('shareall').onclick=()=>sendPages(files);
  get('png').onclick=async()=>{try{await navigator.clipboard.write([new ClipboardItem({'image/png':file})]);hint.textContent='Image copied. Paste it into Discord.'}catch{hint.textContent='Save the file and attach it in Discord.'}};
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
  const feedback=document.createElement('div');
  feedback.className='b-found';
  feedback.innerHTML='<span role="status"></span><button type="button">Clear filters</button>';
  tools.after(feedback);
  feedback.lastElementChild.onclick=()=>q('[data-clear]').click();
  const hint=document.createElement('small');
  if(grid.hasAttribute('data-large')){
   hint.className='b-scrollhint';hint.textContent='Scroll sideways for more columns or choose List view.';
   grid.after(hint);
  }
  const render=()=>{
   const term=normal(search.value);
   const list=view==='list'||term!==''||filter?.value&&filter.value!=='all';
   grid.classList.toggle('list',!!list);
   layout.textContent=list?'Grid view':'List view';
   let count=0;
   for(const tile of tiles){
    const state=filter?.value||'all';
    tile.hidden=!(state==='all'||tile.dataset.state===state||state==='mine'&&tile.hasAttribute('data-mine'))||!normal(tile.dataset.search).includes(term);
    if(!tile.hidden)count++;
   }
   q('[data-none]').hidden=!!count;
   feedback.hidden=!count||(!term&&(!filter||filter.value==='all'));
   feedback.firstElementChild.textContent=count+' of '+tiles.length+' tiles';
   hint.hidden=list||grid.scrollWidth<=grid.clientWidth;
  };
  if(grid.hasAttribute('data-large')&&window.ResizeObserver){
   const resizeHint=new ResizeObserver(()=>{hint.hidden=grid.classList.contains('list')||grid.scrollWidth<=grid.clientWidth});
   resizeHint.observe(grid);
   root.addEventListener('bingo-dispose',()=>resizeHint.disconnect(),{once:true});
  }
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
  if(['bingo-create','bingo-discord','bingo-rules','bingo-team','bingo-tile','bingo-assign','bingo-configure','bingo-teams','bingo-title'].includes(action)){
   form.addEventListener('input',()=>dirty.add(form));
   form.addEventListener('change',()=>dirty.add(form));
  }
 }
 root.addEventListener('submit',e=>{
  const f=e.target;
  if([...dirty].some(x=>x!==f)){e.preventDefault();e.stopImmediatePropagation();const first=[...dirty].find(x=>x!==f);for(let parent=first;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true;
   if(confirm('There are unsaved changes in another section. Continue and discard those changes?')){dirty.clear();f.requestSubmit()}else first.scrollIntoView({block:'center'});return}
  const act=f.elements.namedItem('action')?.value;
  if(act==='bingo-start'&&!confirm((f.elements.namedItem('early').value?'Start early and override the planned time? ':'Start Bingo now? ')+'Assigned players will see the tiles and can submit drops immediately.')){e.preventDefault();return}
  if(act==='bingo-cover'&&f.elements.namedItem('mode')?.value==='show'&&!confirm('Show the board to players now? This publishes a draft and locks its setup.')){e.preventDefault();return}
  if(act==='bingo-configure'&&!confirm('Replace unlocked tiles using a '+f.elements.size.value+' × '+f.elements.size.value+' '+f.elements.tier.value+' board? Custom edits will be lost. Teams and rules stay the same.')){e.preventDefault();e.stopImmediatePropagation();return}
  if(!root.dataset.setupReady)dirty.clear();
 },true);
 root.addEventListener('click',e=>{if(e.target.closest('a[href]')&&dirty.size&&!confirm('Leave without saving your changes?'))e.preventDefault()});
 if(q('[data-board-link]'))q('[data-board-link]').onclick=()=>{q('[data-board-link]').closest('details').open=true};
 const playerFilter=q('[data-player-filter]');
 if(playerFilter){
  playerFilter.hidden=false;
  playerFilter.oninput=()=>{
   const term=playerFilter.value.trim().toLowerCase();
   let found=0;
   for(const team of all('[data-roster-team]')){
    let count=0;
    for(const row of team.querySelectorAll('[data-player-search]')){
     row.hidden=!row.dataset.playerSearch.toLowerCase().includes(term);
     if(!row.hidden)count++;
    }
    team.hidden=!!term&&!count;
    if(term&&count)team.open=true;
    found+=count;
   }
   q('[data-roster-empty]').hidden=!term||!!found;
  };
 }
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
   if(n<=0&&waiting){el.textContent='Start time reached · Waiting for the board to open';return}
   el.textContent=label+' · '+new Date(ms).toLocaleString()+' · '+(n>0?Math.floor(n/86400)+'d '+Math.floor(n/3600)%24+'h '+Math.floor(n/60)%60+'m '+n%60+'s':'Refresh board');
  };tick();clocks.push(setInterval(tick,1000));
 }
 if(root.hasAttribute('data-setup')&&typeof window.fetch==='function'){
  root.dataset.setupReady='';
  const status=q('[data-save-state]');
  let saving=false,pending=false,timeout;
  function say(message,kind=''){
   clearTimeout(timeout);
   status.className=kind;status.textContent=message;status.hidden=false;
   if(kind!=='ba-busy')timeout=setTimeout(()=>status.hidden=true,kind?8500:3000);
  }
  const dismiss=()=>{if(!saving)status.hidden=true};
  root.addEventListener('pointerdown',dismiss);
  root.addEventListener('keydown',dismiss);
  const act=f=>f.elements.namedItem('action')?.value;
  const payload=f=>new URLSearchParams(new FormData(f));
  function guard(){
   if(saving||pending){say('Please wait for the current save.');return false}
   return true;
  }
  async function post(data){
   const res=await fetch('/bingo',{method:'POST',headers:{'X-Bingo-Setup':'1'},body:data,signal:AbortSignal.timeout(30000)});
   if(res.status===401||res.status===403||res.redirected)throw Error('Check your Discord sign-in and admin access, then refresh.');
   if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Save unconfirmed. Refresh and check before retrying.');
   const reply=await res.json();
   if(!res.ok||!reply.ok)throw Error(reply.message||'Could not save these settings.');
   return reply;
  }
  function message(err){return err.name==='Error'?err.message:'Save unconfirmed. Check your connection and refresh before retrying.'}
  for(const el of all('[data-bingo-estimate]')){
   const f=el.closest('form'),size=f.elements.namedItem('size'),points=f.elements.namedItem('points');
   const refresh=()=>{const n=Number(size.value)**2;el.textContent=points.value&&points.validity.valid?n+' tiles · '+n*Number(points.value)+' possible points per team':'Choose valid points per tile.'};
   f.addEventListener('input',refresh);f.addEventListener('change',refresh);refresh();
  }
  for(const select of all('select[data-setting]')){
   const wrap=document.createElement('span'),control=document.createElement('input'),state=document.createElement('b');
   wrap.className='ba-end';control.type='checkbox';control.setAttribute('role','switch');
   control.setAttribute('aria-label',select.dataset.setting);state.setAttribute('aria-hidden','true');
   select.hidden=true;select.after(wrap);wrap.append(control,state);
   const update=()=>{control.checked=select.value==='1';state.textContent=control.checked?'On':'Off'};
   select.addEventListener('change',update);update();
   control.onchange=()=>{select.value=control.checked?'1':'0';select.dispatchEvent(new Event('change',{bubbles:true}))};
   select.closest('label').htmlFor=control.id='bingo-setting-'+select.name;
  }
  const access=q('[value="bingo-access"]')?.form;
  if(access){
   access.classList.add('ba-auto');
   const note=document.createElement('small');note.dataset.autoState='';note.setAttribute('role','status');access.prepend(note);
   const selectors=[...access.querySelectorAll('[data-setting]')];
   let saved=payload(access);
   function summary(){
    for(const s of selectors){
     const tag=q('[data-rule="'+s.name+'"]');if(tag)tag.hidden=saved.get(s.name)!=='1';
    }
    const empty=q('[data-empty-teams]');
    if(empty)empty.textContent=saved.get('join')==='1'?'Empty teams can fill through Discord self-registration.':'You can finish now and assign players after signup.';
   }
   note.textContent='Switches save automatically';
   async function save(){
    if(pending||saving)return;
    pending=true;note.textContent='Saving…';
    try{
     while(payload(access).toString()!==saved.toString()){
      const next=payload(access);
      const reply=await post(next);
      if(Number.isInteger(reply.edit)){
       for(const el of all('input[name=edit]'))el.value=String(reply.edit);
       next.set('edit',String(reply.edit));
       for(const form of dirty)form.dispatchEvent(new Event('input'));
      }
      saved=next;summary();
     }
     note.textContent='✓ Saved';
    }catch(err){
     for(const s of selectors){s.value=saved.get(s.name);s.dispatchEvent(new Event('change'))}
     note.textContent=message(err);
    }finally{pending=false}
   }
   access.addEventListener('change',ev=>{if(ev.target.matches('select[data-setting]'))save()});
  }
  function key(panel){
   const team=panel.closest('[data-roster-team]');
   const player=panel.closest('[data-player-search]')?.querySelector('[name=member]')?.value;
   return [team?.dataset.rosterTeam,player,panel===team?'team':panel.querySelector('summary')?.textContent.split(' · ')[0]].join('|');
  }
  async function loadSetup(url,notice='',push=false){
   const dest=new URL(url,location.href);
   if(dest.origin!==location.origin||dest.pathname!=='/bingo')throw Error('Unexpected page. Refresh Bingo.');
   const r=await fetch(dest.href,{cache:'no-store',signal:AbortSignal.timeout(20000)});
   if(!r.ok||r.redirected)throw Error('Cannot open setup. Refresh to check your access.');
   const doc=new DOMParser().parseFromString(await r.text(),'text/html');
   const next=doc.querySelector('.b-wrap[data-setup]');
   if(!next||next.dataset.event!==(dest.searchParams.get('event')||''))throw Error('Setup unavailable. Refresh to check your changes.');
   const same=root.dataset.event===next.dataset.event&&root.dataset.setup===next.dataset.setup&&new URL(currentURL).searchParams.get('move')===dest.searchParams.get('move');
   const pos=window.scrollY,grid=q('.b-grid')?.scrollLeft||0;
   const filters=['[data-player-filter]','[data-find]'];
   const values=filters.map(selector=>q(selector)?.value);
   const opened=new Set(all('details[open]').map(key));
   if(same)for(const panel of next.querySelectorAll('details'))panel.open=opened.has(key(panel));
   if(push&&dest.href!==location.href)history.pushState({setup:true},'',dest.href);
   else history.replaceState(history.state,'',dest.href);
   clearTimeout(timeout);dirty.clear();root.dispatchEvent(new Event('bingo-dispose'));
   root.replaceWith(next);bingoClient();
   if(same){
    filters.forEach((selector,i)=>{
     const field=next.querySelector(selector);
     if(field&&values[i]){field.value=values[i];field.dispatchEvent(new Event('input',{bubbles:true}))}
    });
    const tiles=next.querySelector('.b-grid');if(tiles)tiles.scrollLeft=grid;
   }
   const anchor=dest.hash&&document.getElementById(dest.hash.slice(1));
   if(anchor)anchor.scrollIntoView({block:'start'});
   else window.scrollTo(0,same?pos:0);
   if(notice){
    const out=next.querySelector('[data-save-state]');out.textContent=notice;out.hidden=false;
    setTimeout(()=>{if(out.textContent===notice)out.hidden=true},3200);
   }
  }
  async function run(f,url,push){
   saving=true;root.setAttribute('aria-busy','true');
   say(f?'Saving…':'Opening…','ba-busy');
   const data=f&&payload(f);
   let saved=false;
   try{
    root.inert=true;
    if(f){
     const result=await post(data);saved=true;
     clearDraft(f);
     url=result.target;
     if(act(f)==='bingo-review')url+='#review-drops';
     if(['bingo-lock','bingo-reroll','bingo-tile'].includes(act(f)))url+='#tile-editor';
     await loadSetup(url,result.message||'Saved',push);
    }else await loadSetup(url,'',push);
   }catch(err){
    say(saved?'Saved. Refresh to see the latest changes.':f?message(err):'Couldn’t open setup. Check your connection and try again.','ba-error');
    if(saved){dirty.clear();root.dataset.stale='1'}else if(!f&&location.href!==currentURL)history.replaceState(history.state,'',currentURL);
   }finally{saving=false;root.inert=false;root.removeAttribute('aria-busy')}
  }
  root.addEventListener('submit',ev=>{
   if(ev.defaultPrevented)return;
   const f=ev.target;
   if(!guard()||root.dataset.stale){ev.preventDefault();if(root.dataset.stale)say('Refresh before making another change.','ba-error');return}
   if(f===access){ev.preventDefault();return}
   if(f.method==='get'&&f.querySelector('[name=q]')){
    ev.preventDefault();run(null,'/bingo?'+payload(f),false);return;
   }
   const action=act(f);
   if(!action||['bingo-start','bingo-publish','bingo-publish-discord','bingo-delete','bingo-close','bingo-copy'].includes(action)||action==='bingo-cover'&&f.elements.namedItem('mode').value==='show')return;
   ev.preventDefault();run(f,null,action==='bingo-create');
  });
  root.addEventListener('click',ev=>{
   const link=ev.target.closest('a[href]');
   if(!link||ev.defaultPrevented||ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey||ev.button||link.target||link.pathname!=='/bingo'||link.origin!==location.origin)return;
   if(!guard()){ev.preventDefault();return}
   const url=new URL(link.href);
   if(!url.searchParams.has('step')||url.searchParams.get('event')!==root.dataset.event)return;
   ev.preventDefault();run(null,url.href,true);
  });
  const back=()=>{
   if(!root.isConnected||location.pathname!=='/bingo')return;
   if(saving||pending||dirty.size&&!confirm('Leave without saving your changes?')){
    history.pushState({setup:true},'',currentURL);
    say('Finish saving or discard your edits before leaving.','ba-error');
    return;
   }
   if(location.href.split('#')[0]!==currentURL.split('#')[0]){
    run(null,location.href,false);
   }
  };
  const currentURL=location.href;
  const cacheKeys=new Map();
  function clearDraft(form){
   const k=cacheKeys.get(form);if(k)try{localStorage.removeItem(k)}catch{}
  }
  for(const f of all('form[method=post]')){
   if(!['bingo-create','bingo-rules','bingo-team','bingo-title','bingo-banner','bingo-configure','bingo-tile'].includes(act(f)))continue;
   const initial=payload(f);
   const fields=[...f.elements].filter(x=>x.name&&x.type!=='hidden'&&!x.readOnly);
   const key=['escapers.draft',document.documentElement.dataset.preference,root.dataset.event,act(f),initial.get('team'),initial.get('tile'),f.closest('[data-custom-item]')?'alt':''].join('.');
   cacheKeys.set(f,key);
   const note=document.createElement('small');note.dataset.bxSave='';note.setAttribute('role','status');
   f.append(note);
   function store(){
    const changes=Object.fromEntries(fields.filter(x=>x.type!=='radio'||x.checked).map(x=>[x.name,x.value]).filter(([name,value])=>initial.get(name)!==value));
    if(!Object.keys(changes).length){clearDraft(f);dirty.delete(f);note.replaceChildren();return}
    try{
     localStorage.setItem(key,JSON.stringify({changes,time:Date.now(),edit:f.elements.namedItem('edit')?.value??null}));
     note.textContent='Draft saved on this device · Submit to apply.';
     const discard=document.createElement('button');discard.type='button';discard.textContent='Discard';
     discard.onclick=()=>{clearDraft(f);dirty.delete(f);note.replaceChildren();f.reset();f.dispatchEvent(new Event('change'));dirty.delete(f)};
     note.append(discard);
    }catch{note.textContent='Local storage unavailable. Submit before leaving.'}
   }
   try{
    const copy=JSON.parse(localStorage.getItem(key));
    if(copy&&Date.now()-copy.time<86400000&&copy.edit===initial.get('edit')){
     for(const field of fields)if(Object.hasOwn(copy.changes,field.name)){
      const v=copy.changes[field.name];
      if(field.type==='radio')field.checked=field.value===v;
      else if(field.tagName!=='SELECT'||[...field.options].some(o=>o.value===v))field.value=v;
     }
     f.dispatchEvent(new Event('input'));store();
    }else clearDraft(f);
   }catch{}
   f.addEventListener('input',store);f.addEventListener('change',store);
  }
  const proof=q('[data-proof-zoom]');
  if(proof){
   const form=q('[value="bingo-review"]').form;
   const reason=form.elements.namedItem('reason'),decision=form.elements.namedItem('decision');
   const update=()=>{reason.disabled=decision.value!=='reject';reason.required=!reason.disabled;reason.closest('label').hidden=reason.disabled};
   update();decision.onchange=update;
   proof.onclick=ev=>{
    if(typeof HTMLDialogElement==='undefined'||!HTMLDialogElement.prototype.showModal)return;
    ev.preventDefault();
    const modal=document.createElement('dialog');modal.className='bx-zoom';
    modal.innerHTML='<button type="button">Close</button> <button type="button">Zoom</button> <button type="button">Full screen</button><div><img alt="Screenshot evidence"></div>';
    const [close,zoom,full]=modal.querySelectorAll('button'),img=modal.querySelector('img');
    img.src=proof.href;zoom.onclick=img.onclick=()=>img.classList.toggle('bx-big');
    full.hidden=!modal.requestFullscreen;full.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await modal.requestFullscreen()}catch{window.open(proof.href,'_blank','noopener')}};
    close.onclick=()=>modal.close();modal.onclose=()=>modal.remove();root.append(modal);modal.showModal();
   };
  }
  let source;
  for(const row of all('[data-player-search]')){
   const f=row.querySelector('[value="bingo-move"]')?.form;if(!f)continue;
   row.draggable=true;
   row.ondragstart=ev=>{source=f;ev.dataTransfer.setData('text/plain','Bingo player');ev.dataTransfer.effectAllowed='move'};
   row.ondragend=()=>{source=null;for(const t of all('.bx-drop'))t.classList.remove('bx-drop')};
  }
  for(const team of all('[data-roster-team]')){
   team.ondragover=ev=>{if(source){ev.preventDefault();team.classList.add('bx-drop')}};
   team.ondragleave=()=>team.classList.remove('bx-drop');
   team.ondrop=ev=>{
    if(!source)return;
    ev.preventDefault();team.classList.remove('bx-drop');
    const f=source;source=null;
    const id=team.dataset.rosterTeam,select=f.elements.namedItem('team');
    if(![...select.options].some(x=>x.value===id)){say('Choose a different team with no conflicting drops.','ba-error');return}
    select.value=id;
    const player=f.closest('[data-player-search]').querySelector('strong').textContent;
    if(f.elements.namedItem('transfer')){
     f.scrollIntoView({block:'center'});say('Confirm the transfer of drops and evidence before moving.');return;
    }
    if(confirm('Move '+player+' to '+select.selectedOptions[0].text+'?'))f.requestSubmit();
   };
  }
  const item=q('[data-custom-item] [name=item]');
  if(item){
   const used=all('.b-grid .b-tile:not(.selected) strong:first-of-type').map(x=>x.textContent.trim().toLowerCase());
   item.addEventListener('input',()=>item.setCustomValidity(used.includes(item.value.trim().toLowerCase())?'This item already has a tile.':''));
  }

  window.addEventListener('popstate',back);
  root.addEventListener('bingo-dispose',()=>{window.removeEventListener('popstate',back);for(const clock of clocks)clearInterval(clock)},{once:true});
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
  const select=q('select[name=item]'),items=[...select.options],form=select.form;
  const save=form.querySelector('button[type=submit]'),info=q('[data-item-count]');
  const source=form.elements.namedItem('source'),original=source.value;
  const picks=document.createElement('div');picks.className='bx-picks';info.after(picks);
  const sync=()=>{
   source.value=select.selectedOptions[0]?.dataset.extra?'Any source':original;
   for(const button of picks.children)button.setAttribute('aria-pressed',String(select.value===button.value));
  };
  select.addEventListener('change',sync);
  const index=items.map(o=>[o,normal(o.text+' '+o.dataset.terms)]);
  const known=new Set([...items.map(o=>o.value),...all('.b-grid .b-tile strong:first-of-type').map(x=>x.textContent.trim())].map(x=>x.toLowerCase()));
  let timer,request;
  function render(matches){
   const current=select.value;
   select.replaceChildren(...matches);
   if(matches.some(o=>o.value===current))select.value=current;
   picks.replaceChildren();
   if(filter.value.trim())for(const option of matches.slice(0,6)){
    const button=document.createElement('button'),small=document.createElement('small');
    button.type='button';button.value=button.textContent=option.value;
    small.textContent=option.text.split(' · ').slice(1).join(' · ');button.append(small);
    button.onclick=()=>{select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}))};
    picks.append(button);
   }
   picks.hidden=!picks.children.length;
   save.disabled=!matches.length;sync();
   info.textContent=matches.length?matches.length+' matches · Choose an item below':'No unused matches. Clear filters or enter a custom drop below.';
  }
  for(const f of all('[name=difficulty],[name=content]'))f.onchange=()=>filter.oninput();
  filter.oninput=()=>{
   clearTimeout(timer);request?.abort();
   const text=filter.value.trim(),term=normal(text);
   const level=q('select[name=difficulty]').value,kind=q('select[name=content]').value;
   const matches=index.filter(([o,key])=>key.includes(term)&&(level==='any'||level===o.dataset.rank)&&(kind==='any'||kind===o.dataset.kind)).map(([o])=>o);
   render(matches);
   if(term.length<3||text.length>60||level!=='any'||kind!=='any')return;
   if(!matches.length)info.textContent='Searching more items…';
   const controller=request=new AbortController();
   timer=setTimeout(async()=>{
    try{
     const r=await fetch('/bingo?catalogue=1&lookup='+encodeURIComponent(text),{signal:controller.signal});
     if(!r.ok)throw Error();
     const names=await r.json();
     if(controller!==request||controller.signal.aborted||!root.isConnected)return;
     const more=names.filter(n=>!known.has(n.toLowerCase())).map(name=>{
      const option=new Option(name+' · Any source',name);option.dataset.extra='1';return option;
     });
     const merged=[...matches,...more].sort((a,b)=>Number(normal(b.value)===term)-Number(normal(a.value)===term));
     render(merged);
    }catch{if(controller===request&&!matches.length)info.textContent='Extra items unavailable. Try a custom drop below.'}
   },180);
  };
  root.addEventListener('bingo-dispose',()=>{clearTimeout(timer);request?.abort()},{once:true});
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
   if(!form&&(dialog?.open||skin===document.activeElement||reading||document.hidden||q('input[type=file]')||q('[data-show]')===document.activeElement))return;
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
    if(r.ok&&next.querySelector('[data-lobby]')){location.reload();return}
    if(!updated||!r.ok||updated.dataset.event!==board.dataset.event)throw Error();
    if(!form&&updated.dataset.version===board.dataset.version&&!!updated.querySelector('[data-pos] form,.b-select-tile')===!!q('[data-pos] form,.b-select-tile')){auto.textContent='Checked at '+new Date().toLocaleTimeString();return}
    if(!form&&(dialog?.open||skin===document.activeElement||q('input[type=file]')||q('[data-show]')===document.activeElement))return;
    const nextRoot=updated.closest('.b-wrap');
    const find=q('[data-find]').value,filter=q('[data-show]').value;
    const cursor=!form&&q('[data-find]')===document.activeElement?[q('[data-find]').selectionStart,q('[data-find]').selectionEnd]:null;
    const panels=all('.b-side,#rules,#my-drops,#bx-results').map(el=>[el.id,el.open,el.scrollTop]);
    const newsY=q('.b-news').scrollTop;
    observer?.disconnect();
    root.dispatchEvent(new Event('bingo-dispose'));
    clearInterval(timer);for(const clock of clocks)clearInterval(clock);
    root.replaceWith(nextRoot);
    if(form)history.replaceState(null,'','/bingo?event='+board.dataset.event);
    bingoClient();
    for(const [id,open,y] of panels){
     const panel=nextRoot.querySelector('#'+id);if(!panel)continue;panel.open=open;panel.scrollTop=y;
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
  const online=()=>{if(root.isConnected&& !busy)load()};
  window.addEventListener('online',online);
  root.addEventListener('bingo-dispose',()=>window.removeEventListener('online',online),{once:true});
 }

}

const portalAssetVersions={'/admin-bell.js':'bell1','/bingo-tools.js':'bingo27',"/appearance.js":"f44bf601c85906b366c2","/portal.css":"bell1css","/portal-controls.js":"bingo19controls","/portal-nav.js":"e84bf3e7328218cc9c61"};
const portalAssetUrl=path=>path+'?v='+portalAssetVersions[path];
const boardSkins={"/bingo-rivals/winter.webp": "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", "/bingo-rivals/wilderness.webp": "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", "/bingo-rivals/raids.webp": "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"};
function servePortalAsset(req,res,url){
 if(Object.hasOwn(boardSkins,url.pathname)){
  res.writeHead(200,{'Content-Type':'image/webp','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'});
  res.end(Buffer.from(boardSkins[url.pathname],'base64'));return true;
 }
 const path=url.pathname;if(!Object.hasOwn(portalAssetVersions,path))return false;
 const version=portalAssetVersions[path],etag='"'+version+'"';
 const body=path==='/admin-bell.js'?'('+adminBell.toString()+')()':path==='/bingo-tools.js'?'('+bingoClient.toString()+')()':path==='/appearance.js'?appearanceScript:path==='/portal.css'?themeStyles([portalCss,portalSidebarCss,portalControlsCss,portalDesignCss].map(s=>s.replace(/^<style>/,'').replace(/<\/style>$/,'')).join('\n'))+appearanceCss+bellStyle:path==='/portal-nav.js'?portalMenuScript:portalControlsScript;
 const headers={'Content-Type':path==='/portal.css'?'text/css; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':url.searchParams.get('v')===version?'public, max-age=31536000, immutable':'no-cache',ETag:etag};
 if(req.headers['if-none-match']===etag){res.writeHead(304,headers);res.end();return true}
 res.writeHead(200,headers);res.end(body);return true;
}

const portalPageHelp={...{"/pvm-hub": "Open Raid teams for roles or PvM mentors for lessons. Boss records are entered by players.", "/skilling-hub": "Open the Player Hub to check progress, then use the calculator to plan a level.", "/gaming-hub": "Choose Looking for group for a short session, or Game nights to plan ahead.", "/reward-shop": "Spend clan coins on permanent dashboard badges. Use the member dashboard to return to your other enabled tools.", "/player-hub": "See skills, XP to 99 and boss kills for your approved RuneScape name. Use the Feature library to pause or enable this tool.", "/pvm-planner": "Roll a boss, check dry odds or plan a daily or weekly challenge. Use the Feature library to pause or enable this tool.", "/raid-teams": "Choose a raid and reserve a role. The organiser runs the team. Use the member dashboard to return to your other enabled tools.", "/pvm-mentors": "Offer a lesson or sign up as a learner. Use the member dashboard to return to your other enabled tools.", "/boss-records": "Compare personal best times by boss in seconds. Only staff can create entries. Members enter their own scores.", "/kill-counts": "Compare recorded boss kills by encounter. Only staff can create entries. Members enter their own scores.", "/collection-race": "Compete for the most new slots before the deadline. Only staff can create entries. Members enter their own scores.", "/skill-planner": "Plan levels, supplies, cost, profit and time or roll a skill. Use the Feature library to pause or enable this tool.", "/skill-races": "Race for the most XP gained in a skill. Only staff can create entries. Members enter their own scores.", "/personal-goals": "Track private goals and update progress at your own pace. Use the member dashboard to return to your other enabled tools.", "/gaming-groups": "Find players by game, platform and start time. Use the member dashboard to return to your other enabled tools.", "/game-nights": "Plan a game night and reserve a place. Use the member dashboard to return to your other enabled tools.", "/game-votes": "Suggest games and upvote your favourites. Use the member dashboard to return to your other enabled tools.", "/gaming-profiles": "Share a gaming handle, games and availability with members. Use the member dashboard to return to your other enabled tools.", "/tournaments": "Draw teams and run a single-elimination bracket. Use the Feature library to pause or enable this tool.", "/gaming-challenges": "Compete for the highest score in any game. Only staff can create entries. Members enter their own scores.", "/game-releases": "Share upcoming releases with the server. Dates are entered by staff. Use the member dashboard to return to your other enabled tools.", "/game-news": "Read updates curated by server staff. Use the member dashboard to return to your other enabled tools.", "/reputation": "Thank members for their help by endorsing their profile. Use the member dashboard to return to your other enabled tools.", "/daily-trivia": "Try the daily quiz or practise with another question. Use the Feature library to pause or enable this tool."},"/discord-editor":"Select a name to edit or move it. Save to draft, review the changes, then publish. Create adds one live item immediately. More tools contains backups and permission previews.",...{"/bossing-groups":"Create a group with a date and available places. Members reserve or leave their own place; organisers and administrators close groups.","/event-signups":"Administrators create dated events. Members reserve or release places. Dates are entered in UTC and shown in UK time.","/loot-split":"Enter total loot, shared costs and the number of players. The calculator shows each whole-GP share and the remainder.","/clan-goals":"Administrators set a target and enter verified progress manually. No in-game XP is estimated.","/clan-challenges":"Administrators create dated challenges; members join or leave. A signup does not prove completion.","/suggestions":"Create an idea, vote once or remove your vote. The author or administrator may close an entry.","/hall-of-fame":"Administrators curate exceptional achievements and drops. Recorded entries are retained when closed.","/personal-reminders":"Create a private reminder in UTC. The bot attempts a Discord DM at or after the selected time. Cancel queued reminders here.","/member-dashboard":"Review your own linked name, recorded Discord XP, approved-source loot and sign-ups. Link a name under My profile.","/clan-achievements":"View badges derived from recorded loot, Discord XP and sign-ups. They are not live OSRS achievement records.","/monthly-recap":"View current UTC month recorded drops and known GP totals. This is not an automatic Discord report.","/feature-presets":"Preview recommended features and review their individual switches in the Feature library. Existing settings are not overwritten."},"/clan-hub":"Start with member profiles or Check player. Recruitment manages joining; analytics shows recorded clan and Discord activity.","/member-profiles":"Search a username or choose a filter, then open the member to review their link. The owner can enable profiles and set promotion requirements. Approval is not proof of account ownership.","/osrs-activity":"Choose a clan player from the WOM list, then select Check player. Change the gains period to see recorded progression. Unknown means data is missing or stale, not that someone is inactive.","/recruitment":"Set the Guest, Verified, Clanmember and Recruit roles first. Choose channels, save, then publish the panels. Open a pending application to review it. Role changes require confirmation.","/clan-analytics":"Review recorded loot, recruitment and Discord activity. These statistics do not measure hours played in OSRS.","/events-hub":"Open Bingo for boards, the calendar for upcoming recorded events, or SOTW / BOTW for competition posting.","/bingo":"Create a draft, choose teams, generate or edit tiles, then review and send. A draft is not live. Members can submit claims on live boards they are permitted to use.","/event-calendar":"Browse recorded upcoming competitions, giveaways and scheduled messages. Open the original tool to edit an event.","/clan-events":"Set the update interval and save. Use Discord /admin to link a Wise Old Man group or change competition channels.","/giveaways":"Check recorded giveaways here. Create, cancel or redraw using Discord /admin or the giveaway controls in Discord.","/loot-tracker":"Only drops recorded by approved sources count here. Open Bot settings to choose the tracking mode. Source approvals are in Discord /admin.","/member-insights":"This is a loot leaderboard, not the clan roster. Use OSRS player activity to check any member of the linked WOM clan.","/weekly-reports":"Enable the schedule, choose a weekday and UK time, then save. The Discord admin menu provides previews and manual publishing.","/discord-hub":"Choose Members, Roles or Channels to find what you want. Owner-only server controls provide additional live management actions.","/discord-members":"Search a name and open the member to see available actions. Protected members cannot be edited through the website.","/discord-roles":"Find a role and open its settings. Protected or managed roles cannot be edited. Higher-risk permission changes require explicit confirmation.","/discord-channels":"Search a channel and open its available settings. Changes affect Discord; channel deletion and access overrides remain in Discord.","/discord-controls":"Choose the action, select the relevant member, role or channel, review the fields, then submit. Changes affect Discord immediately when accepted.","/community-hub":"Choose messages, tickets, community rewards, voice tools or server statistics. Enable only the features you want to use.","/announcements":"Open the message, poll or scheduled message form. Choose the destination, review the preview where available, and explicitly submit.","/support-tickets":"Set the panel channel and ticket category, save, then publish the panel. Closing a ticket makes it read-only rather than deleting it.","/community-tools":"Enable the optional levels, birthdays or coin features individually, then save. Disabled features keep their existing records.","/voice-tools":"Choose a voice lobby and enable temporary rooms. Voice time tracking is a separate option. No audio is recorded.","/server-statistics":"View recorded server activity and invite statistics. Invite attribution can be uncertain.","/automation-hub":"Choose welcome messages, automatic roles, rules or moderation. Test settings in an appropriate channel before relying on them.","/automation":"Open one feature at a time. Enable it, choose the channel or role, edit any template, then save. Existing settings are retained when turned off.","/automation-rules":"Choose a trigger, destination and message, review the rule and save. Start with a test channel.","/moderation-tools":"Review the current safety settings, warning thresholds and raid alerts. Stronger moderation changes require confirmation.","/discord-moderation":"Search members and review their status. Only authorised actions are available; timeouts, kicks and bans require typed confirmation.","/administration-hub":"Use Feature library to find switches and settings, and Setup assistant to review missing configuration. Staff access is managed separately.","/feature-status":"Search by feature name, category or saved status. Use available switches for quick changes, or open Settings to configure a feature.","/setup-assistant":"Resolve Action needed items first. Optional disabled features do not have to be enabled. Test the features you choose.","/settings":"Observe records approved loot without replacing original posts. Replace may remove approved original posts after successful replacement; choose carefully.","/bot-managers":"Choose an administrator, check their Discord username and confirm access. Remove access here to cancel a grant permanently. Losing Administrator permission suspends access until that permission returns.","/staff-permissions":"Expand a permission group, choose its role, and save with confirmation. Existing administrator restrictions still apply except for the explicitly delegated staff workspace.","/maintenance-hub":"Open notifications for current checks, diagnostics for problems, and the owner-only backup or update tools when needed.","/notifications":"Review errors, warnings and unverified checks. Select Open to go to the related tool. Unknown does not mean a service is definitely broken.","/system-health":"Check Discord gateway status and process metrics. Host automatic restart is not verified here.","/diagnostics":"Review recorded problems and copy the sanitized diagnostics if you need troubleshooting help.","/feature-tests":"Preview examples before publishing a labelled test message to a selected channel. Tests do not perform actual recruitment or verification.","/backups":"Create or download a backup, and validate a selected file before offline recovery. This page does not overwrite the live database.","/audit-log":"Read recorded administration actions. This page does not change or delete records.","/website-updates":"Review component versions and choose the available update action. Use Update Everything for the coordinated update; avoid repeated clicks.","/my-profile":"Link your own RuneScape username, then wait for staff approval. You can change or remove your link.","/staff-workspace":"Review the delegated event and report schedules. Your assigned role controls what you can change."};
function portalHelp(ctx,status){if(status!==200||!ctx?.path)return '';const path=ctx.path.startsWith('/bingo/')?'/bingo':ctx.path;const message=portalPageHelp[path];return message?'<details class="portal-page-help"><summary>How to use this page</summary><p>'+esc(message)+'</p></details>':'';}
function inviteWelcome(event,invite,guild){
 let heading='Join Escapers Bingo',art='',info='';
 try{
  const snapshot=JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/admin.json','utf8'));
  const digest=crypto.createHash('sha256').update(invite).digest('hex');
  const row=snapshot.guild===guild&&snapshot.schema===1&&Math.abs(Date.now()-snapshot.generated)<180000&&snapshot.bingoInvites?.find(x=>x.event===event&&x.digest===digest&&(!x.end||x.end>Date.now()));
  if(row){
   heading=esc(row.title);
   if(['chest','tavern','castle'].includes(row.cover))art='<img style="width:100%;height:auto;border-radius:14px" width="640" height="427" src="/bingo-items/christmas-'+row.cover+'.webp" alt="Escapers Christmas Bingo — Board coming soon">';
   info='<strong style="color:var(--gold)">'+Number(row.count)+' registered</strong>';
  }
 }catch{}
 return '<section style="max-width:680px;margin:20px auto;text-align:center;overflow-wrap:anywhere">'+art+'<h1>'+heading+'</h1>'+info+'<p>Sign in with Discord, enter your RuneScape name and the organiser will assign your team. You do not need to join another server.</p><a href="/login?bingo='+event+'&amp;invite='+invite+'" style="display:inline-block;padding:14px 24px;border-radius:10px;background:#4853c6;color:white;font-weight:bold">Sign in with Discord</a><p>Use this link again to check your team and play.</p></section>';
}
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
  <main id="portal-main" tabindex="-1">${['/discord-editor','/bingo'].includes(res.portal?.path)?'':portalModeBar(res.portal,status)+portalHelp(res.portal,status)}${res.portal?.path==='/settings'?'<button type="button" data-appearance>Appearance</button>':''}${content}<footer>Escapers · Clan management</footer></main>${themed?appearanceDialog():''}${portalMobileNav(res.portal)}<link rel="stylesheet" href="${portalAssetUrl('/portal.css')}">${res.portal?.admin?'<script src="'+portalAssetUrl('/admin-bell.js')+'" defer></script><script src="'+portalAssetUrl('/portal-nav.js')+'" defer></script><script src="'+portalAssetUrl('/portal-controls.js')+'" defer></script>':['/my-profile','/staff-workspace'].includes(res.portal?.path)?'<script src="'+portalAssetUrl('/portal-controls.js')+'" defer></script>':''}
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
const bingoPlayerWrites=new Set(['bingo-ready','bingo-register','bingo-join','bingo-claim','bingo-undo']);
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
    if(req.method==='GET'&&url.pathname.startsWith('/bingo-items/')&&serveBingoItem(url.pathname,res))return;
    if(req.method==='GET'&&servePortalAsset(req,res,url))return;
    if (req.method === 'GET' && url.pathname === '/website-update.js') {
      res.writeHead(200, {'Content-Type':'text/javascript; charset=utf-8'});
      return res.end(websiteScript);
    }
    if (req.method === 'GET' && url.pathname === '/update.js') {
      res.writeHead(200, {'Content-Type':'text/javascript; charset=utf-8'});
      return res.end(panelScript);
    }

    const attentionApi=url.pathname==='/api/admin-attention';
    const dashboardApi=attentionApi||url.pathname==='/api/dashboard-status';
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
       if(/^[a-f0-9]{24}$/.test(event||'')&&/^[a-f0-9]{48}$/.test(invite||''))return page(res,inviteWelcome(event,invite,guildId));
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
        if(url.searchParams.get('catalogue')==='1')return json(res,200,lookupBingoItems(term));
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
        if(!['bingo-finish','bingo-start','bingo-ready','bingo-banner','bingo-history','bingo-lock','bingo-reroll','bingo-balance','bingo-schedule','bingo-cover','bingo-move','bingo-invite','bingo-register','bingo-dismiss','bingo-access','bingo-captain','bingo-swap','bingo-copy','bingo-shuffle','bingo-review','bingo-join','bingo-rules','bingo-create','bingo-random','bingo-tile','bingo-team','bingo-assign','bingo-remove','bingo-publish','bingo-claim','bingo-undo','bingo-correct','bingo-close','bingo-delete','bingo-discord','bingo-sync','bingo-publish-discord','bingo-title','bingo-teams','bingo-configure'].includes(action))return page(res,'Invalid bingo action.',400);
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
        const setup=req.headers['x-bingo-setup']==='1'&&!bingoPlayerWrites.has(action);
        if(!setup)session.bingoNotice=result.message;
        if(action==='bingo-register'&&!result.ok&&/^[a-f0-9]{24}$/.test(fields.event||'')&&/^[a-f0-9]{48}$/.test(fields.invite||''))return redirect(res,'/bingo?event='+fields.event+'&invite='+fields.invite);
        const event=result.ok&&action==='bingo-delete'?'':result.data?.event||fields.event;
        let step=['teams','board','send','manage','delete'].includes(returnStep)?returnStep:'';
        if(['bingo-create','bingo-copy'].includes(action)&&result.ok)step='teams';
        if(result.ok&&action==='bingo-finish')step='board';
        if((['bingo-start','bingo-publish-discord','bingo-publish'].includes(action)||action==='bingo-cover'&&fields.mode==='show')&&result.ok)step='';
        const anchor=result.ok&&action==='bingo-finish'?'#finished-board':(['bingo-move','bingo-remove'].includes(action)||action==='bingo-dismiss'&&fields.roster==='1')&&step==='teams'?'&move=1':action==='bingo-dismiss'?'#waiting-players':result.ok&&action==='bingo-invite'&&fields.mode==='generate'?'#invite-preview':'';
        const tile=step==='board'&&action!=='bingo-configure'&&/^\d{1,2}$/.test(returnTile||'')?'&tile='+returnTile:'';
        const target=/^[a-f0-9]{24}$/.test(event||'')?'/bingo?event='+event+(['bingo-register','bingo-ready'].includes(action)?'&lobby=1':'')+(step?'&step='+step:'')+tile+anchor:action==='bingo-create'&&!result.ok?'/bingo?new=1':'/bingo';
        if(setup)return json(res,result.ok?200:409,{ok:!!result.ok,message:result.message,target,edit:result.data?.edit});
        return redirect(res,target);
      }
      if(req.method!=='GET')return page(res,'Method not allowed.',405);
      const event=url.searchParams.get('event');
      if(event&&!/^[a-f0-9]{24}$/.test(event))return page(res,'Invalid event link.',400);
      if(url.searchParams.has('dropImage')){
       const team=url.searchParams.get('dropImage'),version=url.searchParams.get('version'),player=url.searchParams.get('player')||'';
       if(!event||!/^(all|[0-3])$/.test(team)||!/^\d{1,16}$/.test(version||'')||player&&!/^\d{17,20}$/.test(player))return json(res,400,{});
       const sheet=url.searchParams.get('sheet')||'0';
       if(!/^[0-9]{1,3}$/.test(sheet))return json(res,400,{});
       const gif=url.searchParams.get('gif')==='1';
       const r=await sendBingo(session.token,'bingo-drop-image',{event,team,player,version,page:sheet,gif:gif?(['classic','victory'].includes(url.searchParams.get('preset'))?url.searchParams.get('preset'):'1'):'0',theme:['raids','wilderness'].includes(url.searchParams.get('theme'))?url.searchParams.get('theme'):'winter',names:url.searchParams.get('names')==='1'?'1':'0'});
       if(!r.ok||!r.data?.image||!!r.data.gif!==gif||r.data.event!==event||r.data.version!==version||(r.data.page??0)!==Number(sheet))return json(res,409,{});
       res.writeHead(200,{'Content-Type':gif?'image/gif':'image/png','X-Bingo-Pages':String(r.data.pages||1),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
       return res.end(Buffer.from(r.data.image,'base64'));
      }
      let result;
      if(event&&url.searchParams.get('award')==='1'){
        const value=await sendBingo(session.token,'bingo-view',{event,award:'1'});
        return json(res,value.ok?200:403,{award:value.data?.award||null});
      }
      const invite=url.searchParams.get('invite');
      try{result=await sendBingo(session.token,event?'bingo-view':'bingo-list',event?{event,...(url.searchParams.get('lobby')==='1'||invite?{lobby:'1'}:{}),...(/^[a-f0-9]{48}$/.test(invite||'')?{invite}:{})}:{})}catch{result={ok:false,message:'Bingo is temporarily unavailable.'}}
      if(url.searchParams.get('stats')==='1'){
       const data=result.ok&&result.data?.data;
       if(!event||data?.event?.id!==event||data.owner!==true||!['live','closed'].includes(data.event.status))return json(res,403,{error:'Bingo administrator required.'});
       return json(res,200,bingoStats(data));
      }
      const notice=session.bingoNotice;delete session.bingoNotice;
      res.portal={guest:!result.ok||result.data?.data?.external===true,bingoEvent:!!result.data?.data?.event||!!result.data?.data?.registration||!result.ok||result.data?.data?.external===true,admin:result.ok&&result.data?.data?.owner===true,owner:result.ok&&result.data?.data?.owner===true&&session.user.id===ownerId,path:'/bingo',name:session.user.global_name||session.user.username};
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
      if(attentionApi){
        try{
          const data=JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/admin.json','utf8'));
          const result=adminAttention(data,guildId);
          if(result)return json(res,200,result);
        }catch{}
        return json(res,503,{error:'Admin actions are temporarily unavailable.'});
      }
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
