import fs from 'node:fs';

export function clanEvents({page,esc}) {
  let snapshot;
  try {
    snapshot = JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/events.json','utf8'));
  } catch {
    return page('<h1>Clan Events</h1><p>Waiting for the first events refresh.</p><a href="/">Back to dashboard</a>');
  }
  const now = Date.now();
  const dateTime = new Intl.DateTimeFormat('en-GB',{
    dateStyle:'medium', timeStyle:'short', timeZone:'Europe/London'
  });
  const cards = [['sotw','Skill of the Week'],['botw','Boss of the Week']].map(([kind,label]) => {
    const event = snapshot.events[kind];
    const missing = !snapshot.linked ? 'Link a Wise Old Man group in Discord to see events here.'
      : event?.unavailable ? 'Wise Old Man data is temporarily unavailable.'
      : 'No matching competition found.';
    if (!event || event.unavailable) return `<section class="card"><h2>${label}</h2><p>${missing}</p></section>`;
    const state = now < event.starts ? 'Upcoming' : now >= event.ends ? 'Finished' : 'In progress';
    const standings = event.standings.length ? `
      <table><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Gain</th></tr></thead>
      <tbody>${event.standings.map(({name,gain},index) => `<tr>
        <td>${index+1}</td><td>${esc(name)}</td>
        <td>${gain.toLocaleString('en-GB',{maximumFractionDigits:2})} ${esc(event.unit)}</td>
      </tr>`).join('')}</tbody></table>` : '<p>No ranked gains available yet.</p>';
    return `<section class="card"><h2>${label}</h2><h3>${esc(event.title)}</h3>
      <p>${state}${event.metric ? ' · ' + esc(event.metric) : ''}</p>
      <p>Starts ${dateTime.format(event.starts)}<br>Ends ${dateTime.format(event.ends)} (UK time)</p>
      ${standings}
      ${event.team ? '<p>Individual gains shown. See Wise Old Man for team standings.</p>' : ''}
      <p><a href="https://wiseoldman.net/competitions/${event.id}">Full standings</a></p></section>`;
  });
  return page(`<a href="/">Back to dashboard</a><h1>Clan Events</h1>
    <p>Wise Old Man snapshot from ${dateTime.format(snapshot.time)} (UK time).
    ${now-snapshot.time > 20*60_000 ? 'The snapshot is overdue for refresh.' : ''}
    ${snapshot.linked && !snapshot.enabled ? 'Discord event posts are paused.' : ''}</p>
    <div class="grid">${cards.join('')}</div>`);
}


const areas = [
  ['clan-events','Clan Events','Skill of the Week and Boss of the Week standings'],
  ['loot-tracker','Loot Tracker','Tracked drops, GP and top players'],
  ['recruitment','Recruitment','Application intake and recent applications'],
  ['giveaways','Giveaways','Active and recent Discord giveaways'],
  ['weekly-reports','Weekly Reports','Posting schedule and published reports'],
  ['settings','Settings','Bot mode, approved channels and event feeds'],
  ['audit-log','Audit Log','Recent bot administration activity'],
];

const theme = `<style>
:root{
  color-scheme:dark;
  --canvas:#101318;
  --surface:#191e26;
  --line:#303945;
  --ink:#f3f5f7;
  --muted:#b4bfcc;
  --gold:#ecc67d;
  --gold-text:#231906;
}
body{background:var(--canvas);color:var(--ink);font-family:system-ui,sans-serif}
body>header{
  color:var(--gold);background:#141820;border-color:var(--line);
  font-size:.83rem;letter-spacing:.12em;padding:1.15rem clamp(1rem,4vw,2.5rem)
}
main{max-width:1160px;padding:clamp(1.4rem,4vw,3rem) clamp(1rem,3vw,2rem)}
h1{font-size:clamp(1.9rem,4vw,2.65rem);letter-spacing:-.045em;line-height:1.12}
h2{font-size:1.15rem;letter-spacing:-.02em}
h3{font-size:1.05rem}
p{color:var(--muted)}
small{color:var(--gold);font-size:.76rem;letter-spacing:.06em}
.card{background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:clamp(1rem,2.6vw,1.5rem)}
a,button{
  border:1px solid #475366;background:#26303d;color:var(--ink);
  border-radius:8px;padding:.61rem .9rem;font:650 .88rem/1.3 system-ui,sans-serif
}
a:hover,button:hover{background:#313e4e;border-color:#64748b}
a:focus-visible,button:focus-visible{outline:3px solid var(--gold);outline-offset:3px}
a[href="/website-updates"]{background:var(--gold);border-color:var(--gold);color:var(--gold-text)}
a[href="/website-updates"]:hover{background:#f3d29a}
footer{border-top:1px solid var(--line);padding-top:1rem;color:var(--muted)}
main:has(#escapers-sections)>#bot-update,
main:has(#escapers-sections)>.grid:not(#escapers-sections),
main:has(#escapers-sections)>.grid:not(#escapers-sections)+p{display:none}
main:has(#escapers-sections)>p:has(>a[href="/website-updates"]){margin:1.35rem 0}
main:has(#escapers-sections)>form{margin-top:1.5rem}
#escapers-sections{grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:.85rem;margin-top:.65rem}
#escapers-sections .card{display:flex;flex-direction:column;align-items:flex-start;gap:.65rem}
#escapers-sections h3,#escapers-sections p{margin:0}
#escapers-sections p{font-size:.92rem;line-height:1.45;margin-bottom:.45rem}
#escapers-sections a{margin-top:auto;text-decoration:none}
#escapers-sections a span{margin-left:.35rem;color:var(--gold)}
#escapers-section-title{margin-top:1.8rem;margin-bottom:.6rem}
#clan-admin-data{overflow-x:auto}
#clan-admin-data a{padding:.4rem .55rem}
th,td{border-color:var(--line);padding:.62rem .45rem}
th{color:var(--muted);font-size:.81rem}
tbody tr:nth-child(odd){background:#ffffff04}
@media (max-width:520px){
  body>header{padding:.9rem 1rem}
  main{padding-top:1.25rem}
  #escapers-sections{gap:.65rem}
  th,td{padding:.5rem .3rem}
}

/* Escapers gold dashboard: shared, responsive feature shell */
:root{--canvas:#0c0c0e;--surface:#17171a;--line:#2e2c2a;--ink:#f4f1eb;--muted:#b7b1a8;--gold:#e1bb75;--gold-text:#241a0c}
body>header{background:#101012;border-color:var(--line);font-size:.92rem;letter-spacing:.17em}
main{max-width:1320px}
h1,h2,h3{color:var(--ink)}
.card{box-shadow:0 6px 24px #0002}
a,button{background:#232326;border-color:#413c33;color:var(--ink)}
a:hover,button:hover{background:#302b23;border-color:#8e7143}
a[href="/website-updates"]{background:var(--gold);color:var(--gold-text)}
.esc-shell{display:grid;grid-template-columns:minmax(168px,210px) minmax(0,1fr);gap:clamp(14px,2.5vw,30px);align-items:start;margin:1.4rem 0}
.esc-sidebar{position:sticky;top:1rem;border:1px solid var(--line);border-radius:14px;background:#141416;padding:12px}
.esc-sidebar summary{cursor:pointer;color:var(--gold);font-size:.76rem;letter-spacing:.11em;font-weight:800;padding:8px;list-style:none}
.esc-sidebar summary::-webkit-details-marker{display:none}
.esc-sidebar summary::after{content:"+";float:right}
.esc-sidebar[open] summary::after{content:"-"}
.esc-nav{display:flex;flex-direction:column;gap:4px;padding-top:6px}
.esc-nav a{display:flex;gap:10px;align-items:center;text-decoration:none;background:transparent;border:1px solid transparent;color:var(--muted);padding:10px 8px;font-size:.86rem;letter-spacing:0}
.esc-nav a:hover{color:var(--ink);background:#232124}
.esc-nav a[aria-current="page"]{background:#30271b;border-color:#624d2d;color:var(--gold)}
.esc-nav a[href="/website-updates"]{margin-top:8px;background:#2a241a;color:var(--gold);border-color:#4d4029}
.esc-nav-icon{width:17px;text-align:center;font-size:1rem;flex-shrink:0;color:var(--gold)}
.esc-content{min-width:0}
.esc-content>h1{margin-top:.55rem}
.esc-content>a[href="/"]{background:transparent;font-size:.78rem;padding:.5rem .75rem}
.esc-eyebrow{font-size:.72rem;font-weight:800;letter-spacing:.14em;color:var(--gold);text-transform:uppercase}
.esc-intro{border:1px solid #51412a;border-radius:16px;background:linear-gradient(125deg,#282116,#17171a 72%);padding:clamp(16px,3vw,26px)}
.esc-intro h2{font-size:clamp(1.35rem,3vw,2rem);margin:.45rem 0}
.esc-intro p{margin:0;max-width:62ch}
.esc-summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,135px),1fr));gap:10px;margin:14px 0 22px}
.esc-stat{border:1px solid var(--line);background:var(--surface);border-radius:12px;padding:14px;min-width:0}
.esc-stat span{display:block;font-size:.78rem;color:var(--muted);line-height:1.4}
.esc-stat strong{display:block;color:var(--gold);font-size:clamp(1rem,2.2vw,1.36rem);margin-top:.35rem;overflow-wrap:anywhere}
.esc-data-note{font-size:.78rem;margin:0 0 12px}
#escapers-sections{grid-template-columns:repeat(auto-fit,minmax(min(100%,205px),1fr))}
#escapers-sections .card{gap:.55rem;padding:1.15rem}
.esc-module-icon{display:grid;place-items:center;width:36px;height:36px;border-radius:10px;color:var(--gold);background:#30271b;font-size:1.1rem}
#escapers-sections a{border-color:#4b3c26;color:var(--gold);background:#29231b}
#escapers-sections a:hover{background:#3d3020}
#escapers-section-title{margin-top:1rem}
.esc-help{border-left:2px solid var(--gold);padding:10px 14px;margin-top:16px;background:#1c1914;border-radius:0 8px 8px 0;font-size:.87rem;color:var(--muted)}
.esc-help strong{color:var(--ink)}
.management-controls form{border-top:1px solid var(--line);padding-top:.9rem}
.management-controls input,.management-controls select{max-width:100%}
@media(max-width:740px){.esc-shell{grid-template-columns:minmax(0,1fr);gap:12px}.esc-sidebar{position:static}.esc-nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.esc-nav a{padding:8px 6px;font-size:.8rem}.esc-nav a[href="/website-updates"]{margin-top:0}.esc-content>h1{font-size:1.85rem}.esc-summary{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:340px){.esc-nav{grid-template-columns:1fr}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}

</style>`;


const sectionIcons = {
  'clan-events':'◆','loot-tracker':'◇',recruitment:'◎',giveaways:'★',
  'weekly-reports':'▤',settings:'⚙','audit-log':'≡'
};
function navigation(active) {
  const items=[['','Overview','▦'],...areas.map(([path,title])=>[path,title,sectionIcons[path]]),['website-updates','Software Updates','↻']];
  return '<details class="esc-sidebar" open><summary>WORKSPACE</summary><nav class="esc-nav" aria-label="Clan navigation">'+
    items.map(([path,title,icon])=>'<a href="/'+path+'"'+(active===path?' aria-current="page"':'')+'><span class="esc-nav-icon" aria-hidden="true">'+icon+'</span><span>'+title+'</span></a>').join('')+
    '</nav></details>';
}
function shell(active,content) {
  return '<div class="esc-shell">'+navigation(active)+'<div class="esc-content">'+content+'</div></div>';
}
function overviewSummary() {
  let data;
  try {
    data=JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/admin.json','utf8'));
    if(data.schema!==1||!Number.isFinite(data.generated)||!/^\d{17,20}$/.test(data.guild))throw Error();
  } catch { return '<p class="esc-data-note" role="status">Clan data is waiting for its first refresh. Existing management pages are still available.</p>'; }
  const fmt=n=>Number.isFinite(n)&&n>=0?new Intl.NumberFormat('en-GB').format(n):'Unavailable';
  const status=(obj)=>!obj?'Unconfigured':obj.enabled?'Enabled':'Paused';
  const stats=[['Tracked drops',fmt(data.loot?.drops)],['Pending applications',fmt(data.pending)],['Event posting',status(data.events)],['Weekly reports',status(data.weekly)]];
  const freshness=Date.now()-data.generated>120000?'Snapshot overdue for refresh':'Recent bot snapshot';
  return '<div class="esc-summary">'+stats.map(([label,value])=>'<div class="esc-stat"><span>'+label+'</span><strong>'+value+'</strong></div>').join('')+'</div><p class="esc-data-note">'+freshness+' · '+new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(data.generated)+' UK time. These are saved statistics, not a live connection check.</p>';
}
export function dashboard() {
  const content = '<section class="esc-intro"><span class="esc-eyebrow">Clan command centre</span><h2>Everything in one place.</h2><p>Manage your clan events, loot, recruitment and Discord settings. Select a section to get started.</p></section>'+
    overviewSummary()+
    '<h2 id="escapers-section-title">Clan management</h2><div class="grid" id="escapers-sections" aria-labelledby="escapers-section-title">'+areas.map(([path,title,desc])=>
      '<section class="card"><span class="esc-module-icon" aria-hidden="true">'+sectionIcons[path]+'</span><h3>'+title+'</h3><p>'+desc+'</p><a href="/'+path+'" aria-label="Open '+title+'">Open <span aria-hidden="true">→</span></a></section>'
    ).join('')+'</div><div class="esc-help"><strong>Updates:</strong> Open Software Updates in the navigation to use your existing updater. Your bot data stays in Discord and the existing database.</div>';
  return theme+shell('',content);
}

const date = new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'});
const number = new Intl.NumberFormat('en-GB');
const days = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];

function adminPage(key,{page,esc}) {
  const [,title] = areas.find(([route])=>route===key);
  const header = `<a href="/">Back to dashboard</a><h1>${title}</h1>`;
  let data;
  try {
    data=JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/admin.json','utf8'));
    if (data.schema !== 1 || !/^\d{17,20}$/.test(data.guild)) throw Error();
  } catch {
    return page(header+'<p>Waiting for the bot’s first dashboard refresh. Install bot v0.8.6 and wait a minute.</p>');
  }

  const id = value => /^\d{17,20}$/.test(value ?? '') ? value : null;
  const link = (channel,message) => id(channel)
    ? `<a href="https://discord.com/channels/${data.guild}/${channel}${id(message) ? '/'+message : ''}">${id(message) ? 'Open Discord post' : 'Open channel'}</a>`
    : 'Unconfigured';
  const txt = value => esc(value || '—');
  const stamp = value => Number.isFinite(value) ? date.format(value) : '—';
  const state = value => value ? 'Enabled' : 'Paused';
  const table = (head,rows,empty) => rows.length ? `<table><thead><tr>${head.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`
    : `<p>${empty}</p>`;
  const views = {
    'loot-tracker': () => `<p>${number.format(data.loot.drops)} drops · ${number.format(data.loot.valued)} with prices · ${number.format(data.loot.gp)} GP</p>
      ${table(['Player','Drops','Valued','GP'],data.ranking.map(row=>[txt(row.player),number.format(row.drops),number.format(row.valued),number.format(row.gp)]),'No loot recorded from approved sources.')}`,
    recruitment: () => `<p>${data.recruitment?.enabled ? 'Accepting applications' : 'Applications closed'} · ${number.format(data.pending)} awaiting review</p>
      <p>Application panel ${link(data.recruitment?.channel)} · Staff alerts ${link(data.recruitment?.review)}</p>
      ${table(['Application','Player','Account type','Status','Received'],data.applications.map(row=>['#'+row.id,txt(row.rsn),txt(row.account),txt(row.status),stamp(row.created)]),'No applications have been recorded.')}`,
    giveaways: () => table(['Prize','Status','Entrants','Winners to draw','Ends (UK)','Announcement'],data.giveaways.map(row=>[
      txt(row.prize),txt(row.status),number.format(row.entrants),number.format(row.winner_count),stamp(row.ends),link(row.channel,row.message)
    ]),'No giveaways have been created.'),
    'weekly-reports': () => `<p>${state(data.weekly?.enabled)} · ${txt(days[data.weekly?.weekday])} ${txt(data.weekly?.time)} (UK time)</p>
      <p>Report destination ${link(data.weekly?.channel)}</p>
      ${table(['Week beginning','Published (UK)','Report'],data.reports.map(row=>[txt(row.week),stamp(row.created),link(row.channel,row.message)]),'No weekly reports have been published.')}`,
    settings: () => `<p>Loot tracking mode <strong>${txt(data.settings.mode)}</strong></p>
      <p>Approved loot channels ${data.settings.channels.map(channel=>link(channel)).join(' ')||'None'}</p>
      <p>Wise Old Man ${data.events?.group_id ? state(data.events.enabled)+' · Refresh every '+number.format(data.events.minutes)+' minutes' : 'Group unlinked'}</p>
      ${table(['Event','Mode','Destination'],data.feeds.map(row=>[txt(row.kind.toUpperCase()),txt(row.mode),link(row.channel)]),'No event feeds are configured.')}`,
    'audit-log': () => table(['Time (UK)','Discord user ID','Action','Details'],data.audit.map(row=>[
      stamp(row.ts),txt(row.actor),txt(row.action),txt(row.details)
    ]),'No administration activity has been recorded.'),
  };
  return page(`${header}<p>Bot data refreshed ${stamp(data.generated)} (UK time).${Date.now()-data.generated > 120000 ? ' The latest refresh is overdue.' : ''}</p>
    <section class="card" id="clan-admin-data">${views[key]()}</section>`);
}

const manageStyles = `<style>
.management-controls {margin-top:1rem}
.management-controls form {display:flex;gap:.85rem;flex-wrap:wrap;align-items:end;margin:.9rem 0}
.management-controls label {display:grid;gap:.35rem;color:var(--muted);font-size:.88rem}
.management-controls input,.management-controls select {
  background:var(--canvas);color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:.6rem
}
.management-controls button {background:var(--gold);color:var(--gold-text);border-color:var(--gold)}
</style>`;

function managementPanel(key,{esc,management,csrf,notice}) {
  if (!['clan-events','settings','weekly-reports'].includes(key)) return '';
  const result = notice ? `<p role="status">${esc(notice.message)}</p>` : '';
  let data;
  try { data=JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/admin.json','utf8')); }
  catch { return result; }
  if (!management) return '<p>Management controls are waiting for the bot.</p>'+result;

  const options=(values,current)=>values.map(([value,caption])=>
    `<option value="${esc(value)}"${String(value)===String(current)?' selected':''}>${esc(caption)}</option>`
  ).join('');
  const toggle=value=>options([[1,'Enabled'],[0,'Paused']],value?1:0);
  const form=(action,fields,label)=>`<form method="post" action="/manage">
    <input type="hidden" name="csrf" value="${esc(csrf)}"><input type="hidden" name="action" value="${action}">
    ${fields}<button type="submit">${label}</button></form>`;
  const controls={
    settings:()=>form('loot-mode',`<label>Loot mode <select name="mode">${options([
      ['observe','Observe'],['replace','Replace approved loot posts']
    ],data.settings.mode)}</select></label>`,'Save loot mode'),
    'clan-events':()=>form('events-schedule',`<label>Discord event posts <select name="enabled">${toggle(data.events?.enabled??true)}</select></label>
      <label>Check for standings every <select name="minutes">${options([5,15,30,60].map(n=>[n,n+' minutes']),data.events?.minutes??15)}</select></label>`,'Save event schedule')
      +form('events-refresh','','Refresh Discord standings'),
    'weekly-reports':()=>form('report-schedule',`<label>Report schedule <select name="enabled">${toggle(data.weekly?.enabled)}</select></label>
      <label>Posting day <select name="weekday">${options(days.map((day,index)=>[index,day]),data.weekly?.weekday??0)}</select></label>
      <label>Posting time (UK) <input type="time" name="time" value="${esc(data.weekly?.time||'09:00')}" required></label>`,'Save report schedule')
  };
  return `${manageStyles}<section class="card management-controls"><h2>Manage</h2>${result}${controls[key]()}</section>`;
}


export const version = '0.1.5';
export const routes = Object.fromEntries(areas.map(([key])=>[
  '/'+key,context=>{
    const themed = {...context,page:(content,status)=>context.page(theme+shell(key,content+managementPanel(key,context)),status)};
    return key==='clan-events' ? clanEvents(themed) : adminPage(key,themed);
  }
]));

