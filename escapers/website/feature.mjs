import fs from 'node:fs';
import http from 'node:http';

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
  if (!snapshot || !Number.isFinite(snapshot.time) || !snapshot.events || typeof snapshot.events !== 'object') return page('<h1>Clan Events</h1><p>Event snapshot is invalid or incomplete. Wait for a fresh bot snapshot.</p><a href="/">Back to dashboard</a>');
  const cards = [['sotw','Skill of the Week'],['botw','Boss of the Week']].map(([kind,label]) => {
    const event = snapshot.events[kind];
    const missing = !snapshot.linked ? 'Link a Wise Old Man group in Discord to see events here.'
      : event?.unavailable ? 'Wise Old Man data is temporarily unavailable.'
      : 'No matching competition found.';
    if (!event || event.unavailable) return `<section class="card"><h2>${label}</h2><p>${missing}</p></section>`;
    if (!Number.isFinite(event.starts) || !Number.isFinite(event.ends) || event.ends <= event.starts || !Array.isArray(event.standings)) return `<section class="card"><h2>${label}</h2><p>Competition data is incomplete. Wait for the next refresh.</p></section>`;
    const state = now < event.starts ? 'Upcoming' : now >= event.ends ? 'Finished' : 'In progress';
    const duration = event.ends-event.starts;
    const percent = Math.min(100,Math.max(0,Math.floor(100*(now-event.starts)/duration)));
    const ranked = event.standings.filter(row=>row && typeof row.name==='string' && Number.isFinite(row.gain));
    const standings = ranked.length ? `
      <table><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Gain</th></tr></thead>
      <tbody>${ranked.map(({name,gain},index) => `<tr>
        <td>${index+1}</td><td>${esc(name)}</td>
        <td>${gain.toLocaleString('en-GB',{maximumFractionDigits:2})} ${esc(event.unit)}</td>
      </tr>`).join('')}</tbody></table>` : '<p>No ranked gains available yet.</p>';
    return `<section class="card"><h2>${label}</h2><h3>${esc(event.title)}</h3>
      <p>${state}${event.metric ? ' · ' + esc(event.metric) : ''}</p>
      <p>Starts ${dateTime.format(event.starts)}<br>Ends ${dateTime.format(event.ends)} (UK time)</p>
      <div class="esc-event-progress"><label>Competition time elapsed: ${percent}% <progress max="100" value="${percent}">${percent}%</progress></label></div>
      ${standings}
      ${event.team ? '<p>Individual gains shown. See Wise Old Man for team standings.</p>' : ''}
      ${/^\d+$/.test(String(event.id)) ? `<p><a href="https://wiseoldman.net/competitions/${event.id}">Full standings</a></p>` : '<p>Full standings link unavailable.</p>'}</section>`;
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
  ['recruitment','Recruitment & Verification','Guest, verification and clan applications'],
  ['giveaways','Giveaways','Active and recent Discord giveaways'],
  ['weekly-reports','Weekly Reports','Posting schedule and published reports'],
  ['settings','Settings','Bot mode, approved channels and event feeds'],
  ['audit-log','Audit Log','Recent bot administration activity'],
  ['member-insights','Loot Rankings','Players with loot recorded through approved Discord sources'],
  ['system-health','System Health','Data freshness and safe diagnostic summary'],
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
#escapers-sections h3,#escapers-section-title{margin-top:1.8rem;margin-bottom:.6rem}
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
.esc-event-progress{margin:1rem 0;color:var(--muted);font-size:.85rem}.esc-event-progress label{display:grid;gap:.5rem}progress{width:100%;height:12px;accent-color:var(--gold)}
.esc-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr));gap:10px;margin:0 0 20px}.esc-metrics .esc-stat{padding:12px}
.esc-table-wrap{overflow-x:auto;max-width:100%;margin:1rem 0}table{width:100%;border-collapse:collapse}th{text-align:left}td{overflow-wrap:anywhere}th,td{border-bottom:1px solid var(--line)}
.esc-page-help{margin:1rem 0;padding:14px 16px;border:1px solid #51412a;border-radius:10px;background:#1c1914}.esc-page-help summary{cursor:pointer;color:var(--gold);font-weight:700}.esc-page-help p{margin:.65rem 0 .2rem;font-size:.9rem}.esc-note{font-size:.85rem;color:var(--muted)}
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
.esc-module-icon{display:grid;place-items:center;width:36px;height:36px;border-radius:10px;color:var(--gold);background:#30271b;font-size:1.1rem}
#escapers-section-title{margin-top:1rem}
.esc-help{border-left:2px solid var(--gold);padding:10px 14px;margin-top:16px;background:#1c1914;border-radius:0 8px 8px 0;font-size:.87rem;color:var(--muted)}
.esc-help strong{color:var(--ink)}
.management-controls form{border-top:1px solid var(--line);padding-top:.9rem}
.management-controls input,.management-controls select{max-width:100%}
@media(max-width:740px){.esc-shell{grid-template-columns:minmax(0,1fr);gap:12px}.esc-sidebar{position:static}.esc-nav{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.esc-nav a{padding:8px 6px;font-size:.8rem}.esc-nav a[href="/website-updates"]{margin-top:0}.esc-content>h1{font-size:1.85rem}.esc-summary{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:340px){.esc-nav{grid-template-columns:1fr}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}

.esc-primary{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;border:1px solid #302e2b;background:#141416;border-radius:12px;padding:6px;margin:0 0 18px}.esc-primary a{display:block;text-align:center;text-decoration:none;background:transparent;color:#b7b1a8;border:1px solid transparent;border-radius:8px;padding:12px 6px;font:650 .9rem/1.2 system-ui,sans-serif;white-space:normal}.esc-primary a[aria-current=true]{background:#30271b;color:#e1bb75;border-color:#624d2d}.esc-primary a:hover{color:#f4f1eb;background:#242124}.esc-primary a:focus-visible{outline:2px solid #e1bb75;outline-offset:2px}@media(max-width:420px){.esc-primary{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px}.esc-primary a{font-size:.82rem;padding:10px 4px}}
.esc-shell{display:block;margin:1.25rem 0}.esc-content{min-width:0}.esc-subnav{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 20px;padding-bottom:14px;border-bottom:1px solid var(--line)}.esc-subnav a{font-size:.8rem;background:transparent;color:var(--muted);border:1px solid var(--line);padding:8px 10px}.esc-subnav a[aria-current=page]{background:#30271b;color:var(--gold);border-color:#624d2d}.esc-subnav a:hover{color:var(--ink)}.esc-content>h1{margin:.3rem 0 .55rem}.esc-content>a[href="/"]{display:none}.esc-groups{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:14px 0}.esc-group-card{display:flex;flex-direction:column;gap:10px;text-decoration:none;text-align:left;padding:20px;background:var(--surface);border:1px solid var(--line);border-radius:13px;min-width:0;color:var(--ink)}.esc-group-card:hover{background:#211d18;border-color:#8e7143}.esc-group-card strong{font-size:1.1rem;color:var(--ink)}.esc-group-card p{font-weight:400;font-size:.86rem;line-height:1.45;margin:0}.esc-group-card .esc-enter{margin-top:auto;color:var(--gold);font-size:.85rem}.esc-tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:16px 0}.esc-tool{display:flex;align-items:center;gap:12px;padding:15px;border:1px solid var(--line);background:var(--surface);border-radius:10px;text-decoration:none;color:var(--ink);min-width:0}.esc-tool>span:nth-child(2){flex:1;min-width:0}.esc-tool strong{display:block;font-size:.94rem}.esc-tool small{display:block;font-weight:400;color:var(--muted);font-size:.8rem;letter-spacing:0;margin-top:4px;line-height:1.4}.esc-tool .esc-arrow{color:var(--gold)}.esc-section-header p{margin:0 0 16px}.esc-dashboard-heading{font-size:1.05rem;margin:20px 0 4px}.esc-summary{margin:10px 0}.esc-summary .esc-stat{padding:14px}.esc-intro{padding:18px}.esc-intro h2{font-size:1.35rem}
main:has(#escapers-sections)>section.card:has(a[href="/discord-members"]),main:has(#escapers-sections)>section.card:has(a[href="/discord-controls"]),main:has(#escapers-sections)>p:has(>a[href="/website-updates"]){display:none}
@media(max-width:700px){.esc-groups,.esc-tools{grid-template-columns:minmax(0,1fr)}.esc-group-card{padding:15px;gap:6px}.esc-subnav{gap:5px}.esc-subnav a{padding:7px 8px;font-size:.78rem}.esc-content>h1{font-size:1.65rem}}
</style>`;


const sectionIcons = {
  'clan-events':'◆','loot-tracker':'◇',recruitment:'◎',giveaways:'★',
  'weekly-reports':'▤',settings:'⚙','audit-log':'≡','member-insights':'◎','system-health':'✚',bingo:'▦',automation:'⚡','discord-members':'◎','discord-roles':'◈','discord-channels':'#','discord-moderation':'⛨','discord-controls':'⚙','website-updates':'↻'
};
const groups=[{"key": "clan-hub", "title": "Clan Members", "icon": "◆", "desc": "Manage recruitment, linked RuneScape names and recorded member activity.", "items": ["member-profiles", "osrs-activity", "recruitment", "clan-analytics", "member-dashboard", "clan-achievements", "hall-of-fame"]}, {"key": "pvm-hub", "title": "OSRS PvM", "icon": "◇", "desc": "Find a team, teach a learner or compare boss records.", "items": ["pvm-planner", "raid-teams", "pvm-mentors", "boss-records", "kill-counts", "collection-race"]}, {"key": "skilling-hub", "title": "OSRS Skilling", "icon": "◇", "desc": "Plan supplies, set goals and race for XP.", "items": ["player-hub", "skill-planner", "skill-races", "personal-goals"]}, {"key": "events-hub", "title": "Events & Bingo", "icon": "▦", "desc": "Competitions, boards, event schedules and recorded loot.", "items": ["bingo", "event-calendar", "event-signups", "bossing-groups", "clan-goals", "clan-challenges", "loot-split", "clan-events", "giveaways", "loot-tracker", "member-insights", "weekly-reports", "monthly-recap"]}, {"key": "gaming-hub", "title": "Gaming", "icon": "◇", "desc": "Organise groups, votes, challenges and game nights.", "items": ["gaming-groups", "game-nights", "game-votes", "gaming-profiles", "tournaments", "gaming-challenges", "game-releases", "game-news"]}, {"key": "discord-hub", "title": "Discord Server", "icon": "◇", "desc": "Manage Discord members, channels and roles.", "items": ["discord-editor", "discord-members", "discord-roles", "discord-channels", "discord-controls"]}, {"key": "community-hub", "title": "Community", "icon": "◉", "desc": "Messages, polls, support tickets, levels and server statistics.", "items": ["announcements", "support-tickets", "community-tools", "voice-tools", "server-statistics", "suggestions", "personal-reminders", "reward-shop", "reputation", "daily-trivia"]}, {"key": "automation-hub", "title": "Automation & Safety", "icon": "⚡", "desc": "Configure automated messages, rules and server protection.", "items": ["automation", "automation-rules", "moderation-tools", "discord-moderation"]}, {"key": "administration-hub", "title": "Settings & Access", "icon": "⚙", "desc": "Switch features on or off and configure roles and access.", "items": ["feature-status", "feature-presets", "setup-assistant", "settings", "bot-managers", "staff-permissions"]}, {"key": "maintenance-hub", "title": "System & Maintenance", "icon": "＋", "desc": "Check health, investigate problems, manage backups and install updates.", "items": ["notifications", "system-health", "diagnostics", "feature-tests", "backups", "audit-log", "website-updates"]}];
const clanExtraFeatures=[["groups", "bossing-groups", "Bossing group finder", "Clan", "Find raids and bossing parties, reserve a place and manage your group."], ["signups", "event-signups", "Clan event sign-ups", "Clan", "Create dated clan events and manage member sign-ups."], ["splits", "loot-split", "Loot split calculator", "Clan", "Calculate exact GP shares after costs."], ["goals", "clan-goals", "Clan goals", "Clan", "Set shared targets and record progress manually."], ["challenges", "clan-challenges", "Clan challenges", "Clan", "Create dated challenges that members can join."], ["suggestions", "suggestions", "Suggestions board", "Community", "Share ideas and vote once per member."], ["hall", "hall-of-fame", "Clan hall of fame", "Clan", "Curate exceptional clan drops and achievements."], ["reminders", "personal-reminders", "Personal reminders", "Community", "Schedule private Discord DM reminders."], ["memberhome", "member-dashboard", "Clan member dashboard", "Clan", "See your own approved profile, recorded loot and event participation."], ["achievements", "clan-achievements", "Clan achievements", "Clan", "Earn badges from recorded loot, chat XP and participation."], ["monthly", "monthly-recap", "Monthly clan recap", "Clan", "View current UTC month recorded loot totals and rankings."], ["shop", "reward-shop", "Reward shop", "Community", "Spend clan coins on permanent dashboard badges."], ["player", "player-hub", "OSRS Player Hub", "Skilling", "See skills, XP to 99 and boss kills for your approved RuneScape name."], ["pvm", "pvm-planner", "PvM planner", "PvM", "Plan trips, drop chances, supplies and profit per hour, or roll a boss challenge."], ["raids", "raid-teams", "Raid teams", "PvM", "Choose a raid and reserve a role. The organiser runs the team."], ["mentors", "pvm-mentors", "PvM mentors", "PvM", "Offer a lesson or sign up as a learner."], ["times", "boss-records", "Boss records", "PvM", "Compare boss records and calculate improvements to your best time."], ["kills", "kill-counts", "Kill counts", "PvM", "Compare boss kills and plan a daily kill target."], ["slots", "collection-race", "Collection log races", "PvM", "Compete for the most new slots before the deadline."], ["skills", "skill-planner", "Skilling calculator", "Skilling", "Compare methods, set daily XP targets and plan training time, supplies and costs."], ["races", "skill-races", "Skill races", "Skilling", "Race for the most XP gained in a skill."], ["personal", "personal-goals", "Personal goals", "Skilling", "Track private goals and update progress at your own pace."], ["lfg", "gaming-groups", "Looking for group", "Gaming", "Find players by game, platform and start time."], ["nights", "game-nights", "Game nights", "Gaming", "Plan a game night and reserve a place."], ["games", "game-votes", "Game voting", "Gaming", "Suggest games and upvote your favourites."], ["profiles", "gaming-profiles", "Gaming profiles", "Gaming", "Share a gaming handle, games and availability with members."], ["tourney", "tournaments", "Tournament builder", "Gaming", "Draw teams, run a knockout bracket or generate round-robin fixtures."], ["contests", "gaming-challenges", "Gaming challenges", "Gaming", "Compete for the highest score in any game."], ["calendar", "game-releases", "Release calendar", "Gaming", "Share upcoming releases with the server. Dates are entered by staff."], ["news", "game-news", "Game news", "Gaming", "Read updates curated by server staff."], ["kudos", "reputation", "Reputation", "Community", "Thank members for their help by endorsing their profile."], ["trivia", "daily-trivia", "Daily trivia", "Community", "Try the daily quiz or practise with another question."]];
const extraAreas=[
 ...clanExtraFeatures.map(([,path,title,,description])=>[path,title,description]),['feature-presets','Feature setup presets','Preview recommended settings without enabling anything automatically'],
 ['event-calendar','Event Calendar','Upcoming competitions, giveaways and announcements'],['clan-analytics','Clan Analytics','Recorded activity, loot, growth and recruitment'],['member-profiles','Member Profiles & Promotions','Link usernames and review activity and promotion requirements'],['osrs-activity','OSRS Player Activity (WOM)','Full linked WOM group roster, XP gains, boss kills and inactivity review'],['feature-status','Feature Library','See enabled, disabled and unconfigured features in one place'],
 ['notifications','Notifications','Current issues and setup warnings'],['diagnostics','Error Centre','Service checks and copyable diagnostics'],['setup-assistant','Setup Assistant','Check permissions and missing settings'],['feature-tests','Feature Tests','Preview and send safe test messages'],['backups','Backup & Recovery','Create and download database backups · Owner only'],['bot-managers','Bot Managers','Give trusted administrators access to owner controls'],['staff-permissions','Staff Permissions','Restrict website management by Discord role · Owner only'],
 ['automation-rules','Automation Rules','When an event happens, send a message'],
 ['voice-tools','Voice Rooms','Temporary voice rooms and voice activity'],
 ["moderation-tools","Moderation & Safety","Word filter, warnings and raid alerts"],
 ["support-tickets","Support Tickets","Private help channels and ticket management"],
 ["community-tools","Community & Levels","XP, rank rewards and birthdays"],
 ["announcements","Messages & Polls","Styled embeds, polls and scheduled posts"],
 ["server-statistics","Server Statistics","Activity, joins, leaves and rankings"],
 ['bingo','OSRS Bingo','Create boards, organise teams and track drop points'],
 ['automation','Automation','Welcome messages, roles, commands and anti-spam · Owner only'],
 ['discord-members','Members','Search server members and view their roles'],
 ['discord-roles','Roles','View roles and bot hierarchy'],
 ['discord-channels','Channels','View channels and categories'],
 ['discord-moderation','Moderation','View active timeouts and bot permissions'],
 ['discord-editor','Discord Editor','Visual channel and role editing, server layouts and ready-made templates · Owner only'],
 ['discord-controls','Server Controls','Edit members, roles, channels and moderation · Owner only'],
 ['website-updates','Software Updates','Update the bot, website and backend · Owner only']
];
const toolsByKey=new Map([...areas,...extraAreas].map(row=>[row[0],row]));
const ownerTools=new Set(['automation','discord-editor','discord-controls','website-updates','backups','bot-managers','staff-permissions']);
function navigation(active){
 const group=groups.find(g=>g.items.includes(active));
 return group?'<div class="portal-crumb"><a href="/'+group.key+'">‹ '+group.title+'</a></div>':'';
}
function shell(active,content){return '<div class="esc-shell">'+navigation(active)+'<div class="esc-content">'+content+'</div></div>'}
function toolLink(key){
 const [,title,desc]=toolsByKey.get(key);
 return '<a class="esc-tool" href="/'+key+'"><span class="esc-module-icon" aria-hidden="true">'+(sectionIcons[key]||'◇')+'</span><span><strong>'+title+'</strong><small>'+desc.replace(' · Owner only','')+'</small></span><span class="esc-arrow" aria-hidden="true">›</span></a>';
}
function hubPage(group,{page,owner=false,manager=false}){
 const advanced=new Set(['discord-controls','discord-moderation','audit-log','system-health','website-updates','member-insights','weekly-reports']);
 const available=group.items.filter(k=>!ownerTools.has(k)||owner&&!(manager&&['bot-managers','staff-permissions'].includes(k)));
 const primary=available.filter(k=>!advanced.has(k)),extra=available.filter(k=>advanced.has(k));
 const title=group.title;
 const body='<h1>'+title+'</h1><p>'+group.desc+'</p><div class="esc-tools">'+primary.map(toolLink).join('')+'</div>'+(extra.length?'<h2 class="portal-section-label">'+'More tools'+'</h2><div class="esc-tools">'+extra.map(toolLink).join('')+'</div>':'');
 return page(theme+shell(group.key,body));
}
// Homepage uses only the application count from a fresh, guild-matched snapshot.
export function homePendingApplications(guild,now=Date.now(),reader=fs.readFileSync){
 if(!/^\d{17,20}$/.test(guild||''))return null;
 try{const data=JSON.parse(reader('/var/lib/escapers-clan-events/admin.json','utf8'));return data.schema===1&&data.guild===guild&&Number.isFinite(data.generated)&&data.generated<=now+30000&&now-data.generated<=180000&&Number.isSafeInteger(data.pending)&&data.pending>=0?data.pending:null}catch{return null}
}

const dashboardSocket='/var/lib/escapers-clan-events/manage.sock';
const validMemberCount=n=>Number.isSafeInteger(n)&&n>=0;
export function normalizeDashboardStatus(data,guild,now=Date.now()){
 const unknown={state:'unknown',total:null,online:null,offline:null,countsAt:null,checkedAt:now};
 if(!data||data.guild!==guild||typeof data.ready!=='boolean')return unknown;
 if(!data.ready)return {...unknown,state:'down',reason:'Discord gateway disconnected'};
 const total=validMemberCount(data.total)?data.total:null;
 const fresh=Number.isSafeInteger(data.countsAt)&&data.countsAt<=now+5000&&now-data.countsAt<=300000;
 const online=total!==null&&fresh&&validMemberCount(data.online)&&data.online<=total?data.online:null;
 const result={state:'live',total,online,offline:online===null?null:total-online,countsAt:online===null?null:data.countsAt,checkedAt:now};
 for(const k of ['uptimeSec','pingMs','rssBytes','cpuPct'])if(Number.isFinite(data[k])&&data[k]>=0)result[k]=data[k];return result;
}
export function dashboardStatus(guild){
 return new Promise(resolve=>{
  const unknown={state:'unknown',total:null,online:null,offline:null,countsAt:null,checkedAt:Date.now()};
  if(!/^\d{17,20}$/.test(guild||''))return resolve(unknown);
  let settled=false;
  const done=value=>{if(settled)return;settled=true;clearTimeout(timeout);resolve(value)};
  const req=http.get({socketPath:dashboardSocket,path:'/health'},res=>{
   if(res.statusCode!==200){res.resume();return done(unknown)}
   let body='';res.setEncoding('utf8');
   res.on('data',chunk=>{body+=chunk;if(body.length>2048){done(unknown);req.destroy()}});
   res.on('end',()=>{try{done(normalizeDashboardStatus(JSON.parse(body).data,guild))}catch{done(unknown)}});
   res.on('error',()=>done(unknown));
  });
  const timeout=setTimeout(()=>{done(unknown);req.destroy()},2500);
  req.on('error',err=>done(['ENOENT','ECONNREFUSED'].includes(err.code)?{...unknown,state:'down',reason:'Bot service unavailable'}:unknown));
 });
}
const dashboardLiveCss='<style>.dash-live{border:1px solid #494a52;border-radius:12px;padding:13px 15px;margin:0 0 14px;background:#1a1b20;display:flex;gap:12px;align-items:center;justify-content:space-between}.dash-live[data-state=live]{border-color:#41664e;background:#182920}.dash-live[data-state=down]{border-color:#a14b4b;background:#311c20}.dash-live strong{display:block;font-size:1.12rem}.dash-live[data-state=live] strong{color:#a3dfb7}.dash-live[data-state=down] strong{color:#ffb4b4}.dash-live small{display:block;color:var(--muted);letter-spacing:0;font-weight:400}.dash-dot{width:12px;height:12px;border-radius:50%;background:#a7a7b0;flex:none}.dash-live[data-state=live] .dash-dot{background:#67cf8e;box-shadow:0 0 9px #67cf8e66}.dash-live[data-state=down] .dash-dot{background:#f07474}.dash-live>div{flex:1}.dash-members{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:0 0 8px}.dash-members .esc-stat{padding:12px 9px}.dash-members strong{font-size:clamp(1.05rem,4vw,1.6rem);font-variant-numeric:tabular-nums}.dash-members [data-count=online]{color:#a3dfb7}.dash-members [data-count=offline]{color:#b9bbc3}.dash-live-note{font-size:.76rem;margin:0 0 22px}.dash-live-note small{color:var(--muted);letter-spacing:0}</style>';
function liveOverview(health){
 const h=health||{state:'unknown'},state=['live','down'].includes(h.state)?h.state:'unknown';
 const label=state==='live'?'Bot online':state==='down'?'Bot down':'Bot status unknown';
 const note=state==='live'?'Discord gateway connected':state==='down'?'Bot unavailable or disconnected':'Waiting for a verified connection';
 const fmt=n=>validMemberCount(n)?new Intl.NumberFormat('en-GB').format(n):'—';
 return '<section id="dashboard-live" aria-label="Discord live status"><div class="dash-live" data-state="'+state+'" role="status"><span class="dash-dot" aria-hidden="true"></span><div><strong id="dashboard-bot-label">'+label+'</strong><small id="dashboard-bot-note">'+note+'</small></div></div><div class="dash-members">'+[['total','Total members'],['online','Online'],['offline','Offline']].map(([k,label])=>'<div class="esc-stat"><span>'+label+'</span><strong data-count="'+k+'">'+fmt(h[k])+'</strong></div>').join('')+'</div><p class="dash-live-note" id="dashboard-count-note">Discord presence counts are approximate; invisible members appear offline. Updates automatically.</p></section>';
}


const homeCss='<style>.home-simple .home-editor-hero{background:linear-gradient(120deg,#30291e,#1c1e25);border-color:#665234;padding:24px;gap:22px;align-items:center}.home-editor-hero h2{font-size:clamp(1.55rem,3.5vw,2.1rem)}.home-editor-hero p{font-size:.94rem;line-height:1.5;max-width:440px}.home-editor-actions{display:flex;align-items:center;flex-wrap:wrap;gap:10px}.home-editor-actions a{margin:0!important;text-decoration:none;min-height:40px;display:inline-flex;align-items:center;gap:8px}.home-editor-secondary{border:1px solid #706040;border-radius:8px;padding:9px 12px;color:var(--gold)}.home-editor-preview{width:164px;box-sizing:border-box;display:grid;gap:5px;padding:12px;background:#15171d;border:1px solid #4a4338;border-radius:12px;box-shadow:0 8px 22px #0005;font-size:.72rem;color:#bcb8b2}.home-editor-preview-title{color:var(--gold);font-size:.66rem;font-weight:750;letter-spacing:.08em;border-bottom:1px solid #3b3831;padding-bottom:7px;margin-bottom:4px}.home-editor-channel{padding:5px 7px 5px 13px;border-radius:5px}.home-editor-selected{background:#383029;color:#f3d496}.home-editor-colours{display:flex;gap:6px;align-items:center;margin-top:5px;padding-top:8px;border-top:1px solid #3b3831}.home-editor-colours i{display:inline-block;width:9px;height:9px;border-radius:50%;background:#d6ae64}.home-editor-colours i:nth-child(2){background:#7ea889}.home-editor-colours i:nth-child(3){background:#79aee4}.home-editor-colours span{margin-left:auto}@media(hover:hover) and (pointer:fine){.home-simple .home-editor-hero{transition:border-color 160ms ease,box-shadow 160ms ease}.home-simple .home-editor-hero:hover{border-color:var(--gold);box-shadow:0 8px 26px #0004}}@media(max-width:560px){.home-simple .home-editor-hero{grid-template-columns:minmax(0,1fr)!important;padding:18px!important}.home-editor-preview{display:none}.home-editor-actions{gap:8px}}.home-simple{max-width:780px;margin:0 auto}.home-simple .dash-live{margin-bottom:8px;padding:10px 12px}.home-simple .dash-live-note{margin:4px 0 16px}.home-simple h2{font-size:1.05rem;margin:0 0 10px}.home-simple .home-actions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:0 0 18px}.home-simple .home-action{display:flex;gap:10px;align-items:center;min-width:0;min-height:68px;padding:12px!important;border:1px solid var(--line);background:var(--surface);border-radius:10px;text-align:left;color:var(--ink)}.home-action>span:nth-child(2){min-width:0;flex:1;overflow-wrap:anywhere}.home-action strong,.home-action small{display:block;line-height:1.3}.home-action small{font-size:.76rem;font-weight:400;color:var(--muted);margin-top:4px}.home-symbol{display:grid;place-items:center;flex:0 0 32px;width:32px;height:32px;border-radius:8px;background:#30281e;color:var(--gold);font-size:1.05rem}.home-next{font-size:1.05rem;color:var(--gold)}.home-attention{padding:12px!important;margin:0 0 16px!important}.home-attention .home-attention-head{display:flex;justify-content:space-between;align-items:center;gap:8px}.home-attention-head h2{margin:0}.home-attention-head a,.home-more a{font-size:.82rem;padding:7px 10px!important}.home-attention p{font-size:.86rem;margin:8px 0}.home-attention .home-issue{display:flex;gap:8px;align-items:center;justify-content:space-between;border-top:1px solid var(--line);padding:9px 0}.home-issue a{font-size:.83rem;padding:5px 8px!important}.home-issue strong{font-size:.86rem}.home-more summary{cursor:pointer;padding:8px 0;font-size:.86rem;color:var(--muted)}.home-more nav{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}.home-simple .home-note{font-size:.78rem;color:var(--muted);margin:0 0 10px}@media(max-width:460px){.home-simple .home-action{padding:9px!important;gap:7px;min-height:64px}.home-symbol{flex-basis:26px;width:26px;height:26px;font-size:.9rem}.home-action strong{font-size:.9rem}.home-next{display:none}.home-simple .dash-members .esc-stat{padding:9px 7px}.home-simple .dash-members .esc-stat span{font-size:.73rem}}@media(max-width:320px){.home-simple .home-actions{grid-template-columns:1fr}}</style>';

function dashboardActivity(snapshot,esc){
 const results=snapshot?.featureCards?.results;
 const rows=[['Weekly reports',results?.weekly,'/weekly-reports']]
  .filter(([,result])=>result&&typeof result.result==='string'&&Number.isFinite(result.at)&&result.at>0&&result.at<=Date.now()+30000)
  .sort((a,b)=>b[1].at-a[1].at);
 return '<section class="card portal-home-activity"><h2>Recent activity</h2>'+
  (rows.length?'<ul>'+rows.map(([feature,result,href])=>'<li><div><a href="'+href+'">'+esc(feature)+'</a><small>'+esc(result.result)+' · '+esc(date.format(result.at))+' UK</small></div></li>').join('')+'</ul>':'<p>No recent deliveries recorded.</p>')+'</section>';
}
function dashboardHero(owner){
 const title=owner?'Discord Editor':'Discord Server';
 const description=owner?'Build a new server layout or improve your existing one. Create channels, organise categories, customise roles and apply ready-made templates.':'Explore your server’s channels, members and roles. The visual Discord Editor is available to the server owner.';
 const button=owner?'<a class="portal-action-primary" href="/discord-editor">Open Discord Editor <span aria-hidden="true">→</span></a><a class="home-editor-secondary" href="/discord-editor?tab=templates">Browse templates</a>':'<a class="portal-action-primary" href="/discord-hub">View Discord tools <span aria-hidden="true">→</span></a>';
 return '<section class="portal-home-hero home-editor-hero" aria-label="Featured Discord tools"><div><span class="portal-hero-label">DISCORD SERVER · FEATURED</span><h2>'+title+'</h2><p>'+description+'</p><div class="home-editor-actions">'+button+'</div></div><div class="home-editor-preview" aria-hidden="true"><div class="home-editor-preview-title"><span>▾</span> SERVER LAYOUT</div><div>▾ &nbsp; WELCOME</div><div class="home-editor-channel"># &nbsp; welcome</div><div class="home-editor-channel home-editor-selected"># &nbsp; general</div><div>▾ &nbsp; COMMUNITY</div><div class="home-editor-channel">◉ &nbsp; Voice chat</div><div class="home-editor-colours"><i></i><i></i><i></i><span>Roles</span></div></div></section>';
}

export function dashboard({owner=false,health,production,guild,pending=homePendingApplications(guild),snapshot=guild?readSnapshot('/var/lib/escapers-clan-events/admin.json',guild):null}={}){
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const checked=Array.isArray(production)&&production.length>0;
 const rows=checked?production:[];
 const alerts=rows.filter(r=>r.state==='error'||r.state==='warning').sort((a,b)=>Number(b.state==='error')-Number(a.state==='error'));
 const unverified=rows.filter(r=>r.state==='unknown').length;
 const count=Number.isSafeInteger(pending)&&pending>=0?number.format(pending):null;
 const links=[['osrs-activity','Check player','Find a clan member','◎'],['feature-status','Feature library','Manage your bot features','⚙'],['recruitment','Recruitment',count===null?'Review applications':count+' awaiting review','◆'],['event-calendar','Clan events','Upcoming events','▤']];
 const actions='<section><h2>Quick actions</h2><div class="home-actions">'+links.map(([k,title,sub,icon])=>'<a class="home-action" href="/'+k+'"><span class="home-symbol" aria-hidden="true">'+icon+'</span><span><strong>'+esc(title)+'</strong><small>'+esc(sub)+'</small></span><span class="home-next" aria-hidden="true">›</span></a>').join('')+'</div></section>';
 const validPaths=new Set(groups.flatMap(g=>g.items.map(k=>'/'+k)));
 const issue=alerts[0],destination=issue&&validPaths.has(issue.path)&&(!ownerTools.has(issue.path.slice(1))||owner)?issue.path:'/notifications';
 const attention='<section class="card home-attention"><div class="home-attention-head"><h2>Needs attention</h2><a href="/notifications">View checks</a></div>'+(checked?(alerts.length?'<p><strong>'+alerts.length+' '+(alerts.length===1?'issue':'issues')+' to review</strong></p><div class="home-issue"><strong>'+esc(issue.name)+'</strong><a href="'+esc(destination)+'">Open</a></div>':'<p>No errors or warnings in the current checks.</p>')+(unverified?'<p class="home-note">'+unverified+' '+(unverified===1?'check not verified':'checks not verified')+' · view checks for details.</p>':''):'<p class="home-note">System checks are not available yet.</p>')+(count!==null&&pending>0?'<div class="home-issue"><strong>'+esc(count)+' pending '+(pending===1?'application':'applications')+'</strong><a href="/recruitment">Review</a></div>':'')+'</section>';
 const more='<details class="home-more"><summary>More tools</summary><nav aria-label="All management sections">'+groups.map(g=>'<a href="/'+g.key+'">'+esc(g.title)+'</a>').join('')+'</nav><p class="home-note">All features are also available from the side menu.</p></details>';
 return theme+dashboardLiveCss+homeCss+shell('','<div id="escapers-sections" class="home-simple">'+dashboardHero(owner)+liveOverview(health)+actions+'<div class="portal-home-upper">'+attention+dashboardActivity(snapshot,esc)+'</div>'+more+'</div>');
}

const date = new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'});
const number = new Intl.NumberFormat('en-GB');
const days = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];

const guides={
 'clan-events':['Manage event posting and timing','Enabled keeps the selected Discord feeds updated. Paused stops scheduled posts. Refresh requests a standings update using the linked group. To choose a different group, competition or channel, use /admin in Discord.'],
 'loot-tracker':['Understand the loot totals','Only recorded loot from approved sources is counted. Valued drops have recorded GP values; unpriced drops do not contribute to the total. Change tracking mode under Settings; source approvals remain in Discord /admin.'],
 recruitment:['Review applications','Configure onboarding here. Review applications in Discord using /admin → Recruitment → Pending review. Existing application questions are retained.'],
 giveaways:['Manage your giveaways','This page lists the giveaways recorded by the bot. Use the Discord announcement or /admin to create, cancel or redraw a giveaway. The table reflects the latest snapshot.'],
 'weekly-reports':['Schedule clan reports','Choose whether reports are enabled, select the weekday and set the UK posting time. Save to apply the schedule. For a private preview or manual publish, use /admin in Discord.'],
 settings:['Understand bot modes','Observe records approved drops without replacing messages. Replace can remove approved original posts after the bot successfully publishes and tracks the replacement. Only choose Replace if this is what you intend. Channel and group setup remain in Discord.'],
 'audit-log':['Read the administration history','The audit records come from the bot snapshot. Use the timestamp, actor and action to understand what changed. This page does not delete or edit records.'],
 'member-insights':['Understand loot rankings','Only players with recorded loot are included. This is not a clan roster. Use OSRS Player Activity (WOM) for in-game progression.'],
 'system-health':['Read the health indicators','The gateway status checks the running bot directly. Snapshots and process metrics have separate freshness; channel-specific permissions and host restart policies are not verified.']
};
function pageGuide(key) {
  const entry=guides[key];if(!entry)return '';
  return '<details class="esc-page-help"><summary>'+entry[0]+'</summary><p>'+entry[1]+'</p></details>';
}
const list=v=>Array.isArray(v)?v:[];
const metric=(label,value,esc)=>'<div class="esc-stat"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';
const metrics=(entries,esc)=>'<div class="esc-metrics">'+entries.map(([label,value])=>metric(label,value,esc)).join('')+'</div>';
const safeCount=v=>Number.isFinite(v)&&v>=0?number.format(v):'Unavailable';
const safeSum=(rows,key)=>rows.length&&rows.every(row=>Number.isFinite(row?.[key])&&row[key]>=0)?rows.reduce((a,row)=>a+row[key],0):rows.length===0?0:null;
function readHealth(path,kind,now=Date.now()){
 try{
  const obj=JSON.parse(fs.readFileSync(path,'utf8'));
  const time=kind==='admin'?obj.generated:obj.time;
  if(kind==='admin'&&(obj.schema!==1||!/^\d{17,20}$/.test(obj.guild)))throw Error();
  if(kind==='events'&&(!obj.events||typeof obj.events!=='object'))throw Error();
  if(!Number.isFinite(time)||Math.abs(time)>8.64e15||time>now+60000)throw Error();
  const age=Math.max(0,Math.floor((now-time)/1000));
  return {status:age>(kind==='admin'?120:1200)?'Refresh overdue':'Recent',time,age};
 }catch{return {status:'Missing or invalid',time:null,age:null}}
}
function healthPage({page,esc,health,owner}) {
  const items=[['Clan data',readHealth('/var/lib/escapers-clan-events/admin.json','admin')],['WOM events',readHealth('/var/lib/escapers-clan-events/events.json','events')]];
  const details=items.map(([name,result])=>'<section class="card"><h2>'+esc(name)+'</h2><p><strong>'+esc(result.status)+'</strong></p><p>Last refresh: '+(result.time===null?'Unavailable':esc(date.format(result.time))+' (UK)')+'</p><p>Age: '+(result.age===null?'Unavailable':esc(number.format(result.age))+' seconds')+'</p></section>').join('');
  return page(setupCss+'<a href="/">Back to dashboard</a><h1>System Health</h1>'+dashboardLiveCss+liveOverview(health)+'<p>Live process diagnostics</p>'+metrics([['Uptime',Number.isFinite(health?.uptimeSec)?Math.floor(health.uptimeSec/3600)+'h '+Math.floor(health.uptimeSec%3600/60)+'m':'Unavailable'],['Discord latency',Number.isFinite(health?.pingMs)?health.pingMs+' ms':'Unavailable'],['Bot RAM',Number.isFinite(health?.rssBytes)?(health.rssBytes/1048576).toFixed(1)+' MB':'Unavailable'],['Bot CPU',Number.isFinite(health?.cpuPct)?health.cpuPct+'%':'Unavailable'],['Website module','V'+version],...items.map(([name,result])=>[name,result.status])],esc)+'<div class="grid">'+details+'</div><section class="card"><h2>Software and backups</h2><p>Process CPU is measured relative to one core; CPU/RAM figures are for the bot, not the entire host. Host automatic restart and backup integrity are not verified by this page.</p>'+(owner?'<div class="setup-actions"><a href="/website-updates">Software updates</a><a href="/backups">Backups</a></div>':'')+'</section>');
}

function adminPage(key,{page,esc,reader=fs.readFileSync}) {
  const [,title] = areas.find(([route])=>route===key);
  const header = `<a href="/">Back to dashboard</a><h1>${title}</h1>`+(key==='member-insights'?'<section class="card"><h2>Looking for clan members?</h2><p>This page only shows recorded loot drops, not every player in your clan.</p><a href="/osrs-activity">Open OSRS Player Activity (WOM)</a> <a href="/member-profiles">Member profiles</a></section>':'');
  let data;
  try {
    data=JSON.parse(reader('/var/lib/escapers-clan-events/admin.json','utf8'));
    if (data.schema !== 1 || !/^\d{17,20}$/.test(data.guild) || !Number.isFinite(data.generated)) throw Error();
  } catch {
    return page(header+'<p>Waiting for the bot to refresh its data. Check System Health if this persists.</p>');
  }

  const id = value => /^\d{17,20}$/.test(value ?? '') ? value : null;
  const link = (channel,message) => id(channel)
    ? `<a href="https://discord.com/channels/${data.guild}/${channel}${id(message) ? '/'+message : ''}">${id(message) ? 'Open Discord post' : 'Open channel'}</a>`
    : 'Unconfigured';
  const txt = value => esc(value===null||value===undefined||value===''?'—':value);
  const stamp = value => Number.isFinite(value) ? date.format(value) : '—';
  const state = value => value ? 'Enabled' : 'Paused';
  const table = (head,rows,empty) => rows.length ? `<div class="esc-table-wrap"><table><thead><tr>${head.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
    : `<p>${empty}</p>`;
  const views = {
    'loot-tracker': () => `${metrics([['Tracked drops',safeCount(data.loot?.drops)],['Valued drops',safeCount(data.loot?.valued)],['Recorded GP',safeCount(data.loot?.gp)],['Players shown',number.format(list(data.ranking).length)]],esc)}
      ${table(['Player','Drops','Valued','GP'],list(data.ranking).map(row=>[txt(row.player),safeCount(row.drops),safeCount(row.valued),safeCount(row.gp)]),'No loot recorded from approved sources.')}`,
    recruitment: () => `${metrics([['Recruitment',!data.recruitment?'Unconfigured':data.recruitment.enabled?'Open':'Closed'],['Awaiting review',safeCount(data.pending)],['Recent applications shown',number.format(list(data.applications).length)]],esc)}
      <p>Application panel ${link(data.recruitment?.channel)} · Staff alerts ${link(data.recruitment?.review)}</p>
      ${table(['Application','Player','Account type','Status','Received'],list(data.applications).map(row=>['#'+txt(row.id),txt(row.rsn),txt(row.account),txt(row.status),stamp(row.created)]),'No applications have been recorded.')}`,
    giveaways: () => metrics([['Recent giveaways shown',number.format(list(data.giveaways).length)],['Entries across shown giveaways',safeCount(safeSum(list(data.giveaways),'entrants'))]],esc)+table(['Prize','Status','Entrants','Winners to draw','Ends (UK)','Announcement'],list(data.giveaways).map(row=>[
      txt(row.prize),txt(row.status),safeCount(row.entrants),safeCount(row.winner_count),stamp(row.ends),link(row.channel,row.message)
    ]),'No giveaways have been created.'),
    'weekly-reports': () => `${metrics([['Schedule',!data.weekly?'Unconfigured':state(data.weekly.enabled)],['Posting day',days[data.weekly?.weekday]||'Unavailable'],['Posting time (UK)',data.weekly?.time||'Unavailable'],['Recent reports shown',number.format(list(data.reports).length)]],esc)}
      <p>Report destination ${link(data.weekly?.channel)}</p>
      ${table(['Week beginning','Published (UK)','Report'],list(data.reports).map(row=>[txt(row.week),stamp(row.created),link(row.channel,row.message)]),'No weekly reports have been published.')}`,
    settings: () => `<p>Loot tracking mode <strong>${txt(data.settings?.mode)}</strong></p>
      <p>Approved loot channels ${list(data.settings?.channels).map(channel=>link(channel)).join(' ')||'None'}</p>
      <p>Wise Old Man ${data.events?.group_id ? state(data.events.enabled)+' · Refresh every '+number.format(data.events.minutes)+' minutes' : 'Group unlinked'}</p>
      ${table(['Event','Mode','Destination'],list(data.feeds).map(row=>[txt(String(row.kind||'').toUpperCase()),txt(row.mode),link(row.channel)]),'No event feeds are configured.')}`,
    'audit-log': () => metrics([['Recent audit records shown',number.format(list(data.audit).length)]],esc)+table(['Time (UK)','Discord user ID','Action','Details'],list(data.audit).map(row=>[
      stamp(row.ts),txt(row.actor),txt(row.action),txt(row.details)
    ]),'No administration activity has been recorded.'),
    'member-insights': () => {
      const players=list(data.ranking).filter(row=>row&&typeof row.player==='string');
      const drops=players.filter(row=>Number.isFinite(row.drops)&&row.drops>=0).sort((a,b)=>b.drops-a.drops);
      const gp=players.filter(row=>Number.isFinite(row.gp)&&row.gp>0).sort((a,b)=>b.gp-a.gp);
      if(!players.length)return '<h2>No loot recorded yet</h2><p>Players will appear here after drops are recorded through approved loot sources. This does not mean your clan is empty or inactive.</p><a href="/loot-tracker">Open loot tracker</a>';
      return metrics([['Players with loot',number.format(players.length)],['Most drops (shown)',drops[0]?drops[0].player:'Unavailable'],['Highest recorded GP (shown)',gp[0]?gp[0].player:'Unavailable']],esc)+
        table(['Rank by drops','Player','Drops','Valued','Recorded GP'],drops.map((row,i)=>[number.format(i+1),txt(row.player),safeCount(row.drops),safeCount(row.valued),safeCount(row.gp)]),'No recorded loot rankings.');
    },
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
  if (!management || typeof csrf!=='string' || !csrf) return '<p>Management controls are waiting for an authorised bot connection.</p>'+result;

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
    ],data.settings?.mode)}</select></label>`,'Save loot mode'),
    'clan-events':()=>form('events-schedule',`<label>Discord event posts <select name="enabled">${toggle(data.events?.enabled??true)}</select></label>
      <label>Check for standings every <select name="minutes">${options([5,15,30,60].map(n=>[n,n+' minutes']),data.events?.minutes??15)}</select></label>`,'Save event schedule')
      +form('events-refresh','','Refresh Discord standings'),
    'weekly-reports':()=>form('report-schedule',`<label>Report schedule <select name="enabled">${toggle(data.weekly?.enabled)}</select></label>
      <label>Posting day <select name="weekday">${options(days.map((day,index)=>[index,day]),data.weekly?.weekday??0)}</select></label>
      <label>Posting time (UK) <input type="time" name="time" value="${esc(data.weekly?.time||'09:00')}" required></label>`,'Save report schedule')
  };
  return `${manageStyles}<section class="card management-controls" id="management-settings"><h2>Settings</h2>${result}<details${notice||key==='weekly-reports'?' open':''}><summary>Configure</summary>${controls[key]()}</details></section>`;
}


export const version = '0.1.46';

function automationPage({page,esc,owner,guild,csrf,management,notice,focusFeature,reader=fs.readFileSync}){
 if(!owner)return page(theme+shell('automation','<h1>Automation</h1><p>Server owner access is required.</p>'),403);
 let a,s;
 try{const d=JSON.parse(reader('/var/lib/escapers-clan-events/admin.json','utf8'));if(d.guild!==guild)throw Error();a=d.automation;s=JSON.parse(reader('/var/lib/escapers-server-inventory/inventory.json','utf8'));if(s.guild!==guild||!a)throw Error()}catch{return page(theme+shell('automation','<h1>Automation</h1><p>Waiting for the updated bot and inventory snapshot. Refresh after the bot update.</p>'))}
 const id=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
 const opts=(xs,selected)=>xs.map(([v,t])=>'<option value="'+esc(v)+'"'+(v===selected?' selected':'')+'>'+esc(t)+'</option>').join('');
 const channels=[['','Select a channel'],...s.channels.filter(c=>id(c.id)&&[0,5].includes(c.type)).map(c=>[c.id,c.name])];
 const staff=[1,2,3,4,5,7,13,17,19,22,23,24,27,28,29,30,33,34,40,41,43,44,48,51,52];
 const ordinary=r=>{try{return id(r.id)&&!r.managed&&r.id!==guild&&r.position<s.botPosition&&!staff.some(n=>(BigInt(r.permissions)&(1n<<BigInt(n)))!==0n)}catch{return false}};
 const roles=[['','Select a role'],...s.roles.filter(ordinary).map(r=>[r.id,r.name])];
 const choice=(name,label,xs,current)=>'<label>'+label+'<select name="'+name+'">'+opts(xs.some(([v])=>v===current)||!current?xs:[...xs,[current,'Unavailable — reselect']],current)+'</select></label>';
 const enabled=x=>choice('enabled','Status',[['0','Disabled'],['1','Enabled']],x?'1':'0');
 const message=(name,label,value)=>'<label>'+label+'<textarea name="'+name+'" maxlength="400" rows="3" required>'+esc(value)+'</textarea></label>';
 const form=(action,body,label)=>'<form method="post" action="/manage"><input type="hidden" name="csrf" value="'+esc(csrf)+'"><input type="hidden" name="action" value="'+action+'">'+body+'<button type="submit">'+label+'</button></form>';
 const card=(title,body)=>{const keys={'Welcome messages':'welcome','Goodbye messages':'goodbye','Automatic roles':'autorole','Custom commands':'commands','Reaction roles':'reactions','Anti-spam':'spam'};const on=a[keys[title]]?.enabled===true;return '<details class="card auto-card" id="feature-'+keys[title]+'"'+(focusFeature===keys[title]?' open':'')+'><summary><span>'+title+'</span><span class="auto-state'+(on?' on':'')+'">'+(on?'Enabled':'Disabled')+' · ▾</span></summary><div>'+body+'</div></details>'};
 const text='<style>.auto-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:12px}.auto-card form{display:grid;gap:10px;margin:12px 0}.auto-card label{display:grid;gap:5px;font-size:.88rem;color:var(--muted)}.auto-card textarea,.auto-card input,.auto-card select{width:100%;background:#101012;color:#eee;border:1px solid #625038;padding:10px;border-radius:8px;font:inherit}.auto-card button{background:var(--gold);color:var(--gold-text)}.auto-command{border-top:1px solid var(--line);padding-top:12px}.auto-command p{overflow-wrap:anywhere}</style><h1>Automation</h1><p>Choose a feature to configure it. Messages do not ping users. Use {user} and {server} in message templates.</p>'+(notice?'<p role="status">'+esc(notice.message)+'</p>':'');
 if(!management||typeof csrf!=='string'||!csrf)return page(theme+shell('automation',text+'<p>Waiting for the authorised bot connection.</p>'));
 const noticeCard=(kind,title)=>card(title,form('automation-'+kind,enabled(a[kind].enabled)+choice('channel','Channel',channels,a[kind].channel)+message('message','Message',a[kind].message),'Save '+kind));
 if(focusFeature==='welcome'||focusFeature==='goodbye'){
  const kind=focusFeature,item=a[kind],title=kind==='welcome'?'Welcome messages':'Goodbye messages';
  const sample=String(item.message||'').replace(/\{user\}|\{server\}/g,key=>key==='{user}'?'Example Member':'Escapers');
  const config=form('automation-'+kind,enabled(item.enabled)+choice('channel','Channel',channels,item.channel)+message('message','Message',item.message)+'<p>Use {user} for the member and {server} for your server.</p>','Save settings');
  const html='<a class="portal-feature-link" href="/feature-status">‹ Feature library</a><h1>'+title+'</h1><p>Edit the message Escapers sends in Discord.</p>'+(notice?noticeHtml(notice,esc):'')+
   '<div class="portal-settings-split" data-portal-template><section class="card auto-card"><h2>Configuration</h2>'+config+'</section><section class="card"><h2>Preview</h2><div class="portal-message-box"><span class="portal-message-avatar" aria-hidden="true">E</span><div><strong>Escapers Bot</strong><p data-portal-template-preview>'+esc(sample)+'</p></div></div>'+
   '<div class="portal-preview-result"><h3>Delivery status</h3><a href="/feature-status">View last result in the feature library</a></div></section></div><p><a href="/automation">All automation settings</a></p>';
  return page(theme+shell('automation',html));
 }
 const cmds=a.commands.items.map(c=>'<div class="auto-command"><strong>!'+esc(c.trigger)+'</strong><p>'+esc(c.response)+'</p>'+form('automation-command-delete','<input type="hidden" name="trigger" value="'+esc(c.trigger)+'"><label>Type CONFIRM<input name="confirm" required pattern="CONFIRM"></label>','Remove command')+'</div>').join('');

 const reactions=a.reactions||{enabled:false,items:[]},spam=a.spam||{enabled:false,channel:'',threshold:6,window:8,mode:'warn'};
 const confirm='<label>Type CONFIRM to approve<input name="confirm" required pattern="CONFIRM" autocomplete="off"></label>';
 const nameOf=(xs,id)=>xs.find(([v])=>v===id)?.[1]||id;
 const reactionRows=reactions.items.map(r=>'<div class="auto-command"><strong>'+esc(r.displayEmoji||r.emoji)+' '+esc(nameOf(roles,r.role))+'</strong><p><a href="https://discord.com/channels/'+esc(guild)+'/'+esc(r.channel)+'/'+esc(r.message)+'">Open Discord message</a></p>'+form('automation-reaction-delete','<input type="hidden" name="role" value="'+esc(r.role)+'">'+confirm,'Remove mapping')+'</div>').join('');
 const newTools=card('Reaction roles',form('automation-reaction-toggle',enabled(reactions.enabled),'Save status')+'<p>Choose an existing message and an ordinary self-assign role. Copy the message ID in Discord Developer Mode. New Unicode reactions grant the role while enabled; removing a reaction does not remove a role. No backfill.</p>'+form('automation-reaction-save',choice('channel','Message channel',channels,'')+'<label>Message ID<input name="message" inputmode="numeric" pattern="[0-9]{17,20}" required></label><label>Unicode emoji (e.g. ✅)<input name="emoji" maxlength="24" required></label>'+choice('role','Role to grant',roles,'')+confirm,'Save mapping and add reaction')+reactionRows)+
 card('Anti-spam',form('automation-spam',enabled(spam.enabled)+choice('channel','Monitored channel',channels,spam.channel)+choice('threshold','Number of messages',['5','6','8','10','12'].map(x=>[x,x]),String(spam.threshold))+choice('window','Within seconds',['5','8','10','15'].map(x=>[x,x]),String(spam.window))+choice('mode','Action',[['warn','Warn in channel'],['timeout','Timeout for 1 minute']],spam.mode)+confirm,'Save anti-spam')+'<p>Start with warning mode. Staff, bots and webhooks are excluded. One selected channel; no message deletion or bans.</p>');

 return page(theme+shell('automation',text+'<div class="auto-grid">'+noticeCard('welcome','Welcome messages')+noticeCard('goodbye','Goodbye messages')+card('Automatic roles',form('automation-role',enabled(a.autorole.enabled)+choice('role','Join role',roles,a.autorole.role),'Save automatic role')+'<p>New human members only. Staff and managed roles are protected.</p>')+'</div><details class="card portal-advanced-panel" data-advanced-panel'+(focusFeature==='spam'?' open':'')+'><summary>More automation tools (commands, reaction roles and anti-spam)</summary><div class="auto-grid">'+card('Custom commands',form('automation-commands',enabled(a.commands.enabled)+choice('channel','Command channel',channels,a.commands.channel),'Save command settings')+form('automation-command-save','<label>Command name (without !)<input name="trigger" maxlength="24" pattern="[a-z0-9_-]{1,24}" required></label>'+message('response','Reply',''),'Add or update command')+cmds+'<p>Up to 20 exact-match !commands, one configured channel, with cooldowns.</p>')+newTools+'</div></details>'));
}


function onboardingPanel({esc,guild,csrf,management,notice}){
 let a,s,d;
 try{d=JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/admin.json','utf8'));s=JSON.parse(fs.readFileSync('/var/lib/escapers-server-inventory/inventory.json','utf8'));if(d.guild!==guild||s.guild!==guild||!d.onboarding)throw Error();a=d.onboarding;}catch{return '<section class="card"><h2>Recruitment workflow</h2><p>Waiting for the updated bot and Discord inventory.</p></section>'}
 const id=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
 const opts=(xs,current)=>[['','Select'],...xs,...(current&&!xs.some(([v])=>v===current)?[[current,'Unavailable — reselect']]:[])].map(([v,t])=>'<option value="'+esc(v)+'"'+(v===current?' selected':'')+'>'+esc(t)+'</option>').join('');
 const ordinary=s.roles.filter(r=>{try{return id(r.id)&&r.id!==guild&&!r.managed&&r.position<s.botPosition&&![1,2,3,4,5,7,13,17,19,22,23,24,27,28,29,30,33,34,40,41,43,44,48,51,52].some(n=>(BigInt(r.permissions)&(1n<<BigInt(n)))!==0n)}catch{return false}}).map(r=>[r.id,r.name]);
 const channels=s.channels.filter(c=>id(c.id)&&[0,5].includes(c.type)).map(c=>[c.id,'#'+c.name]);
 const categories=s.channels.filter(c=>id(c.id)&&c.type===4).map(c=>[c.id,c.name]);
 const select=(k,label,xs)=>'<label>'+label+'<select name="'+k+'">'+opts(xs,a[k]||'')+'</select></label>';
 const confirm='<label>Type CONFIRM<input name="confirm" required pattern="CONFIRM"></label>';
 const form=(action,body,label)=>'<form method="post" action="/manage" style="display:grid;gap:10px"><input type="hidden" name="csrf" value="'+esc(csrf)+'"><input type="hidden" name="action" value="'+action+'">'+body+'<button type="submit">'+label+'</button></form>';
 const settings='<label>Recruitment workflow<select name="enabled"><option value="0"'+(!a.enabled?' selected':'')+'>Disabled</option><option value="1"'+(a.enabled?' selected':'')+'>Enabled</option></select></label>'+'<fieldset class="portal-settings-group"><legend>1. Membership roles</legend>'+select('guest','Guest role',ordinary)+select('verified','Verified role',ordinary)+select('clanmember','Clanmember role',ordinary)+select('recruit','Recruit role',ordinary)+'</fieldset><fieldset class="portal-settings-group"><legend>2. Channels and tickets</legend>'+select('verifyChannel','Verification channel',channels)+select('applyChannel','Application channel',channels)+select('category','Private ticket category',categories)+'</fieldset><fieldset class="portal-settings-group"><legend>3. Clan rules</legend><label>Clan rules<textarea name="rules" maxlength="900" rows="4">'+esc(d.recruitment?.rules||'')+'</textarea></label></fieldset>'+confirm;
 const feedback=notice?'<p role="status">'+esc(notice.message)+'</p>':'';
 return '<section class="card"><h2>Recruitment & verification</h2><p><strong>'+(a.enabled?'Enabled':'Disabled')+'</strong> · Join → Guest → Verify → Application ticket → Clanmember + Recruit, remove Guest.</p>'+feedback+(management?'<details'+(!a.enabled?' open':'')+'><summary>1. Configure roles and channels</summary><p>Set channel access in Discord before enabling. Use ordinary roles below the bot. Switching off onboarding also closes new applications; review existing pending applications before disabling. Tickets are visible to applicants and administrators; existing application questions are unchanged.</p>'+form('onboarding-save',settings,'Save workflow')+'</details><details><summary>2. Publish Discord panels</summary><p>Posts or refreshes the Verify and Apply buttons. Only enabled workflows can be published.</p>'+form('onboarding-post',confirm,'Publish panels')+'</details>':'<p>Bot connection unavailable.</p>')+'<p>3. Review applications in the inbox above or using <strong>/admin → Recruitment → Pending review</strong>. Accepted and declined tickets become read-only for the applicant.</p></section>';
}


function recruitmentPage({page,esc,guild,csrf,management,notice}){
 const wrap=body=>page(theme+shell('recruitment','<style>.rq-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0}.rq-grid .card{margin:0}.rq-grid strong{display:block;font-size:1.6rem;color:#e4bc73}.rq-card{margin:8px 0}.rq-card>summary{cursor:pointer;font-weight:650;display:flex;justify-content:space-between;gap:8px;overflow-wrap:anywhere}.rq-card summary small{font-weight:400;display:block}.rq-card[open]>summary{padding-bottom:10px;border-bottom:1px solid #303137;margin-bottom:10px}.rq-answer{white-space:pre-wrap;overflow-wrap:anywhere}.rq-form{display:grid;gap:9px;margin:12px 0}.rq-form label{display:grid;gap:5px}.rq-form input,.rq-form textarea{width:100%;min-width:0;box-sizing:border-box}.rq-accept{background:#315b3c!important;color:#fff!important}.rq-decline{background:#823d41!important;color:#fff!important}.rq-links{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.rq-notice{padding:10px;border:1px solid #76603b;border-radius:8px;background:#30281e}.rq-sub{font-size:.8rem;color:#b6b6bd}.rq-step{padding:8px 0;border-bottom:1px solid #303137}</style>'+body));
 let d;try{d=JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/admin.json','utf8'));if(d.guild!==guild||!d.onboarding||!Number.isFinite(d.generated))throw Error()}catch{return wrap('<h1>Recruitment &amp; Verification</h1><p>Waiting for updated bot data.</p>')}
 const a=d.onboarding,apps=Array.isArray(d.applications)?d.applications:[],pending=apps.filter(x=>['pending','processing'].includes(x.status)),history=apps.filter(x=>!['pending','processing'].includes(x.status)),stale=Date.now()-d.generated>180000;
 const id=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
 const link=(ch,m,label)=>id(ch)?'<a href="https://discord.com/channels/'+guild+'/'+ch+(id(m)?'/'+m:'')+'">'+label+'</a>':'';
 const answer=(label,v)=>'<small>'+label+'</small><p class="rq-answer">'+esc(v||'—')+'</p>';
 const confirm='<label>Type CONFIRM<input name="confirm" pattern="CONFIRM" required autocomplete="off"></label>';
 const form=(action,x,body,label,cls)=>'<form method="post" action="/manage" class="rq-form"><input type="hidden" name="csrf" value="'+esc(csrf)+'"><input type="hidden" name="action" value="'+action+'"><input type="hidden" name="application" value="'+esc(x.id)+'">'+body+confirm+'<button type="submit" class="'+cls+'">'+label+'</button></form>';
 const card=(x,review)=>{
  const status=x.status==='approved'?'Accepted':x.status==='declined'?'Declined':x.status==='processing'?'In review':'Pending';
  const controls=review&&x.status==='pending'&&Number.isSafeInteger(x.id)&&management&&!stale?'<details><summary>Accept application</summary><p>Grant configured membership roles. When onboarding is enabled, also grant Recruit and remove Guest.</p>'+form('recruit-accept',x,'','Accept &amp; grant roles','rq-accept')+'</details><details><summary>Decline application</summary>'+form('recruit-decline',x,'<label>Reason<textarea name="reason" maxlength="500" required rows="3"></textarea></label>','Decline application','rq-decline')+'</details>':'';
  return '<details class="card rq-card" data-application-card data-application-status="'+esc(x.status)+'"><summary><span>'+esc(x.rsn||'Unknown player')+'<small>#'+esc(x.id)+' · '+esc(x.account||'Unknown account')+'</small></span><span>'+status+' ▾</span></summary>'+answer('Discord user ID',x.user)+answer('Submitted',Number.isFinite(x.created)?date.format(x.created):'Unknown')+answer('Experience / interests',x.experience)+answer('Why they want to join',x.reason)+(x.decision?answer('Decision',x.decision):'')+(Number.isFinite(d.recruitment?.revision)&&x.rules_revision!==undefined&&x.rules_revision!==d.recruitment.revision?'<p class="rq-notice">Rules changed since this application. Review before accepting.</p>':'')+'<div class="rq-links">'+(link(x.ticket,null,'Open private ticket')||'<small>Ticket not recorded</small>')+'</div>'+controls+'</details>';
 };
 const setup='<details class="card rq-card"'+(!a.enabled&&!pending.length?' open':'')+'><summary>Setup &amp; Discord panels <span>▾</span></summary><div class="rq-step">1. Select Guest, Verified, Clanmember and Recruit roles.</div><div class="rq-step">2. Choose verification and application channels, and a private ticket category.</div><div class="rq-step">3. Enable the workflow and publish both panels.</div><p class="rq-sub">Configure channel permissions in Discord separately. Existing application questions are retained.</p>'+onboardingPanel({esc,guild,csrf,management,notice:null})+'<div class="rq-links">'+link(a.verifyChannel,a.message,'Open verification')+link(d.recruitment?.channel,d.recruitment?.message,'Open application panel')+link(d.recruitment?.review,null,'Staff alerts')+'</div></details>';
 return wrap('<h1>Recruitment &amp; Verification</h1><p>Review applicants and manage the joining process.</p>'+(notice?'<p class="rq-notice" role="status">'+esc(notice.message)+'</p>':'')+(stale?'<p class="rq-notice">Bot data is out of date. Review actions are hidden until it refreshes.</p>':'')+'<div class="rq-grid"><section class="card"><small>Awaiting review</small><strong>'+esc(Number(d.pending)||0)+'</strong></section><section class="card"><small>Application intake</small><strong>'+ (d.recruitment?.enabled?'Open':'Closed')+'</strong><small>Workflow '+(a.enabled?'enabled':'disabled')+'</small></section></div><div class="rq-links"><a href="/recruitment">Refresh inbox</a></div><h2>Pending applications</h2><div class="portal-list-filter" data-application-filter hidden><label>Find an application<input type="search" placeholder="RuneScape or Discord name" aria-label="Search applications"></label><label>Status<select><option value="all">All applications</option><option value="pending">Pending</option><option value="processing">In review</option><option value="approved">Accepted</option><option value="declined">Declined</option></select></label><p data-filter-count role="status"></p></div>'+(pending.length?pending.map(x=>card(x,true)).join(''):'<section class="card"><h2>All caught up</h2><p>No pending applications in the latest snapshot.</p></section>')+(Number(d.pending)>pending.length?'<p class="rq-sub">Showing the oldest '+pending.length+' pending applications.</p>':'')+setup+'<details class="card rq-card"><summary>Recent application history <span>'+history.length+' ▾</span></summary>'+(history.length?history.map(x=>card(x,false)).join(''):'<p>No recent decisions.</p>')+'</details><p class="rq-sub">Last refreshed '+esc(date.format(d.generated))+' (UK). Discord /admin review still works.</p>');
}


const communityStyle='<style>.cm-form{display:grid;gap:10px;margin:12px 0}.cm-form label{display:grid;gap:4px;font-size:.85rem}.cm-form :is(input,select,textarea){width:100%;box-sizing:border-box;min-width:0}.cm-card{margin:10px 0}.cm-card>summary{display:flex;justify-content:space-between;gap:8px;font-weight:650;cursor:pointer;padding:4px 0}.cm-card[open]>summary{border-bottom:1px solid #393a40;padding-bottom:10px;margin-bottom:10px}.cm-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;border-bottom:1px solid #303137;padding:9px 0}.cm-row>div{flex:1;min-width:130px}.cm-row small{display:block}.cm-note{font-size:.8rem;color:#b6b6bd}.cm-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}.cm-tiles .card{margin:0}.cm-tiles strong{font-size:1.4rem;color:#e4bc73;display:block}.cm-status{font-size:.8rem;color:#e4bc73}.cm-status.on{color:#a3dfb7}.cm-status.off{color:#b6b6bd}.cm-preview{border-left:4px solid #d5aa51;padding:12px;background:#23252b;border-radius:8px}.cm-feedback{border:1px solid #76603b;background:#30281e;padding:10px;border-radius:8px}</style>';
function communityPage(key,{page,esc,guild,csrf,management,notice}){
 const title=toolsByKey.get(key)[1],wrap=body=>page(theme+clanViewCss+shell(key,communityStyle+'<h1>'+title+'</h1>'+body));
 let d,inv,ext;try{const s=JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/admin.json','utf8'));if(s.guild!==guild||!s.community||s.community.unavailable)throw Error();d=s.community;ext=s.expansion;}catch{return wrap('<p>Waiting for the updated bot snapshot. Check System Health if this continues.</p>')}
 try{inv=JSON.parse(fs.readFileSync('/var/lib/escapers-server-inventory/inventory.json','utf8'));if(inv.guild!==guild)throw Error()}catch{inv={}}
 const c=d.config,arr=v=>Array.isArray(v)?v:[],id=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
 const channels=arr(inv.channels).filter(x=>id(x.id)&&[0,5].includes(x.type)).map(x=>[x.id,'#'+x.name]),categories=arr(inv.channels).filter(x=>id(x.id)&&x.type===4).map(x=>[x.id,x.name]),roles=arr(inv.roles).filter(x=>id(x.id)&&x.id!==guild&&!x.managed&&x.position<inv.botPosition).map(x=>[x.id,x.name]),members=arr(inv.members).filter(x=>id(x.id)&&!x.bot).slice(0,300).map(x=>[x.id,x.display||x.name||x.id]);
 const hidden=(k,v)=>'<input type="hidden" name="'+k+'" value="'+esc(v)+'">';
 const select=(k,label,opts,current='',empty=true)=>'<label>'+label+'<select name="'+k+'">'+(empty?[['','Choose…'],...opts,...(current&&!opts.some(([v])=>String(v)===String(current))?[[current,'Unavailable — reselect']]:[])]:opts).map(([v,t])=>'<option value="'+esc(v)+'"'+(String(v)===String(current)?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
 const toggle=(k,label,v)=>select(k,label,[['0','Disabled'],['1','Enabled']],v?'1':'0',false);
 const input=(k,label,v='',extra='')=>'<label>'+label+'<input name="'+k+'" value="'+esc(v)+'" '+extra+'></label>';
 const area=(k,label,v='',max=1800)=>'<label>'+label+'<textarea name="'+k+'" maxlength="'+max+'" rows="4">'+esc(v)+'</textarea></label>';
 const form=(action,body,button)=>management?'<form class="cm-form" method="post" action="/manage">'+hidden('csrf',csrf)+hidden('action',action)+body+input('confirm','Type CONFIRM to apply','','required pattern="CONFIRM" autocomplete="off"')+'<button type="submit">'+button+'</button></form>':'<p>Bot connection unavailable.</p>';
 const details=(label,status,body,open=false)=>'<details class="card cm-card"'+(open?' open':'')+'><summary><span>'+label+'</span><span class="cm-status'+(status==='Enabled'?' on':status==='Disabled'?' off':'')+'">'+(status==='Enabled'?'On':status==='Disabled'?'Off':status)+' ▾</span></summary>'+body+'</details>';
 const panel=(label,body)=>['Recent support tickets','Scheduled messages'].includes(label)?'<section class="card cm-card"><h2>'+label+'</h2>'+body+'</section>':'<details class="card cm-card"><summary><span>'+label+'</span><span class="cm-status">View ▾</span></summary>'+body+'</details>';
 const rows=(data,fn,empty)=>data.length?data.map(fn).join(''):'<p>'+empty+'</p>';
 const link=(ch,label)=>id(ch)?'<a href="https://discord.com/channels/'+guild+'/'+ch+'">'+label+'</a>':'';
 const chName=x=>channels.find(([v])=>v===x)?.[1]||x||'Not set';
 const person=x=>members.find(([v])=>v===x)?.[1]||x;
 const dateUTC=v=>Number.isFinite(v)?new Date(v).toISOString().slice(0,16).replace('T',' ')+' UTC':'Unknown';
 const embedFields=()=>select('channel','Discord channel',channels)+input('title','Title','','required maxlength="100"')+area('body','Message')+input('color','Embed colour','#d5aa51','type="color"');
 const feedback=notice?'<p class="cm-feedback" role="status">'+esc(notice.message)+'</p>':'';
 let content='';
 if(key==='moderation-tools'){
  const m=c.moderation;content='<p>Protect the server and review recorded warnings. Automatic actions are disabled until configured.</p>'+details('Word filter & warnings',m.enabled?'Enabled':'Disabled',form('community-moderation',toggle('enabled','Word filter',m.enabled)+area('words','Blocked words or phrases (one per line)',m.words.join('\n'),1200)+select('action','Action at warning threshold',[['warn','Warn only'],['timeout','60-second timeout']],m.action,false)+input('threshold','Warnings in 24 hours',m.threshold,'type="number" min="2" max="10"')+toggle('raid','Join-surge alerts',m.raid)+input('raidCount','Joins in 60 seconds',m.raidCount,'type="number" min="3" max="30"')+select('channel','Staff alert channel',channels,m.channel),'Save protection settings')+'<p class="cm-note">Matching messages are deleted if permitted. Staff are exempt. Raid alerts do not automatically ban or lock the server.</p>',true)+details('Record a manual warning','Admin',form('community-warn',select('user','Member (first 300 in inventory)',members)+area('reason','Reason','',300),'Record warning'))+panel('Recent warnings',rows(arr(d.warnings),r=>'<div class="cm-row"><div><strong>'+esc(person(r.user))+'</strong><small>'+esc(r.reason)+' · '+esc(dateUTC(r.created))+'</small></div></div>','No warnings recorded.'))+'<p><a href="/discord-moderation">Active timeouts &amp; permissions</a> <a href="/automation">Anti-spam settings (owner)</a></p>';
 }else if(key==='support-tickets'){
  const t=c.tickets;content='<p>General help tickets, separate from clan applications.</p>'+panel('Recent support tickets',rows(arr(d.tickets),r=>'<div class="cm-row"><div><strong>Ticket #'+r.id+' · '+esc(person(r.user))+'</strong><small>'+esc(r.status)+' · '+esc(dateUTC(r.created))+'</small></div>'+link(r.channel,'Open ticket')+(r.status==='open'?'<details><summary>Close</summary>'+form('community-ticket-close',hidden('ticket',r.id),'Close read-only')+'</details>':'')+'</div>','No support tickets yet.'))+details('Ticket setup',t.enabled?'Enabled':'Disabled',form('community-tickets',toggle('enabled','Support tickets',t.enabled)+select('channel','Ticket panel channel',channels,t.channel)+select('category','Private ticket category',categories,t.category),'Save ticket settings')+'<p class="cm-note">Only the applicant, bot and administrators can view created tickets. Closing makes them read-only, not deleted.</p>',!t.enabled)+details('Publish support panel',t.message?'Published':'Not posted',link(t.channel,'Open panel channel')+form('community-ticket-post','','Publish / refresh panel'));
 }else if(key==='community-tools'){
  const x=c.xp,b=c.birthdays;content='<p>Optional community engagement tools. XP and birthdays start disabled.</p>'+details('XP, levels & rewards',x.enabled?'Enabled':'Disabled',form('community-xp',toggle('enabled','Track chat activity and XP',x.enabled)+select('channel','Optional level-up channel',channels,x.channel)+select('role','Optional level reward role',roles,x.role)+input('rewardLevel','Level required',x.rewardLevel,'type="number" min="1" max="100"'),'Save level settings')+'<p class="cm-note">15 XP per eligible minute. Switching off XP pauses earning and role rewards without deleting rankings. Use Level role rewards in the Feature library to pause rewards independently. Members use !escrank and !esctop in Discord. Reward roles must be ordinary roles below the bot.</p>',true)+details('Birthday announcements',b.enabled?'Enabled':'Disabled',form('community-birthday',toggle('enabled','Birthdays',b.enabled)+select('channel','Birthday channel',channels,b.channel),'Save birthday settings')+'<p class="cm-note">Members opt in with !escbirthday MM-DD and remove their date with !escbirthday off. No birth year collected.</p>')+panel('XP leaderboard',rows(arr(d.levels),r=>'<div class="cm-row"><div><strong>'+esc(r.name)+'</strong><small>Level '+Math.floor(Math.sqrt(Math.max(0,r.xp)/100))+' · '+r.messages+' messages</small></div><strong>'+r.xp+' XP</strong></div>','No recorded XP.'));
 }else if(key==='voice-tools'){
  if(!ext||ext.unavailable)return wrap('<p>Waiting for the updated bot snapshot.</p>');
  const v=ext.config.voice,voiceChannels=arr(inv.channels).filter(x=>id(x.id)&&x.type===2).map(x=>[x.id,x.name]);
  content='<p>Create temporary rooms by joining a designated voice lobby. Rooms inherit the lobby permission overwrites and are deleted only after they have been observed empty for at least two minutes.</p>'+details('Temporary rooms & voice tracking',v.enabled?'Enabled':'Disabled',form('expansion-voice',toggle('enabled','Join-to-create rooms',v.enabled)+select('lobby','Voice lobby',voiceChannels,v.lobby)+toggle('track','Record voice connection time',v.track),'Save voice settings')+'<p class="cm-note">Requires Manage Channels, Manage Roles and Move Members permissions. Maximum 20 rooms. No audio is recorded. Test in a dedicated category.</p>',true)+panel('Tracked temporary rooms',rows(arr(ext.rooms),r=>'<div class="cm-row"><div><strong>'+esc(person(r.owner))+'</strong><small>Created '+esc(dateUTC(r.created))+'</small></div>'+link(r.channel,'Open room')+'</div>','No temporary rooms.'))+panel('Voice activity',rows(arr(ext.voice),r=>'<div class="cm-row"><div>'+esc(person(r.user))+'</div>'+Math.floor(r.seconds/60)+' minutes</div>','No recorded voice activity.'));
 }else if(key==='announcements'){
  content='<p>Publish professional Discord posts without writing commands.</p>'+details('Create an embed','Send now','<p class="cm-note">Live preview updates as you type. Nothing is published until you confirm and submit.</p>'+form('community-embed',embedFields(),'Publish embed'),true)+details('Create a poll','Reaction voting',form('community-poll',select('channel','Discord channel',channels)+input('title','Question','','required maxlength="100"')+area('options','2–5 answers, one per line','',500),'Publish poll')+'<p class="cm-note">Discord reaction counts are visible to everyone; multiple votes are possible.</p>')+details('Schedule a message','UTC',form('community-schedule',embedFields()+input('due','First send date and time (UTC)','','type="datetime-local" required')+select('repeat','Repeat',[['once','Once'],['daily','Daily'],['weekly','Weekly']],'once',false),'Schedule announcement'))+panel('Scheduled messages',rows(arr(d.scheduled),r=>'<div class="cm-row"><div><strong>'+esc(r.title)+'</strong><small>'+esc(chName(r.channel))+' · '+esc(dateUTC(r.due))+' · '+esc(r.repeat)+' · '+esc(r.status)+'</small></div>'+(r.status==='queued'?'<details><summary>Cancel</summary>'+form('community-schedule-cancel',hidden('job',r.id),'Cancel schedule')+'</details>':'')+'</div>','No scheduled messages.')+'<p class="cm-note">Uncertain deliveries are not retried automatically. Check Discord before scheduling again.</p>');
 }else{
  const t=d.totals||{},growth=arr(d.joins);content='<p>Statistics collected since this update. Chat counts are recorded only while XP is enabled; no message text is stored.</p><div class="cm-tiles">'+[['Tracked members',t.members||0],['Recorded messages',t.messages||0],['Joins (last 30 recorded days)',growth.reduce((n,r)=>n+r.joins,0)],['Leaves (last 30 recorded days)',growth.reduce((n,r)=>n+r.leaves,0)]].map(([l,n])=>'<section class="card"><small>'+l+'</small><strong>'+n+'</strong></section>').join('')+'</div>'+panel('Daily member growth (UTC)',rows(growth,r=>'<div class="cm-row"><div>'+esc(r.day)+'</div><span>+'+r.joins+' / −'+r.leaves+'</span></div>','No joins or leaves recorded yet.'))+panel('Activity ranking',rows(arr(d.levels),r=>'<div class="cm-row"><div>'+esc(r.name)+'</div>'+r.messages+' messages · '+r.xp+' XP</div>','No activity yet.'));
 }
 if(ext&&!ext.unavailable&&key==='community-tools'){
  const ec=ext.config.economy;
  content+=details('Clan coins & achievements',ec.enabled?'Enabled':'Disabled',form('expansion-economy',toggle('enabled','Economy and achievements',ec.enabled)+input('daily','Daily reward (clan coins)',ec.daily,'type="number" min="1" max="500"'),'Save economy settings')+'<p class="cm-note">Member commands: !escdaily, !escbalance, !escachievements. Coins are virtual only and have no cash or OSRS GP value. No trading or gambling. Achievements use daily claims, chat XP and voice connection time.</p>')+panel('Clan coin leaderboard',rows(arr(ext.balances),r=>'<div class="cm-row"><div><strong>'+esc(person(r.user))+'</strong><small>'+r.days+' daily claims</small></div>'+r.coins+' coins</div>','No daily claims yet.'));
 }
 if(ext&&!ext.unavailable&&key==='server-statistics'){
  const i=ext.config.invites,it=ext.inviteTotals||{};
  content+=details('Invite tracking',i.enabled?'Enabled':'Disabled',form('expansion-invites',toggle('enabled','Track inferred invite use',i.enabled),'Save invite settings')+'<p class="cm-note">Requires Manage Server. Invite attribution is inferred from use-count changes; ambiguous or missing changes are recorded as unknown. No invite links are displayed.</p>')+panel('Invite activity','<p>'+ (it.inferred||0)+' inferred · '+Math.max(0,(it.total||0)-(it.inferred||0))+' unknown joins</p>'+rows(arr(ext.invites),r=>'<div class="cm-row"><div>'+esc(person(r.inviter))+'</div>'+r.count+' inferred invites</div>','No attributed invites yet.'))+'<p><a href="/voice-tools">Voice activity &amp; rooms</a></p>';
 }
 return wrap(feedback+content+'<p class="cm-note">Discord administrator access required. <a href="/'+(key==='moderation-tools'?'automation-hub':'community-hub')+'">Back to overview</a></p>');
}


function rulesPage({page,esc,guild,csrf,management,notice}){
 const wrap=html=>page(theme+clanViewCss+shell('automation-rules',communityStyle+'<h1>Automation Rules</h1>'+html));
 let d,inv;
 try{d=JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/admin.json','utf8'));if(d.guild!==guild||!Array.isArray(d.rules))throw Error()}catch{return wrap('<p>Waiting for updated bot data.</p>')}
 try{inv=JSON.parse(fs.readFileSync('/var/lib/escapers-server-inventory/inventory.json','utf8'));if(inv.guild!==guild)throw Error()}catch{inv={channels:[]}}
 const channels=(inv.channels||[]).filter(c=>/^\d{17,20}$/.test(c.id)&&[0,5].includes(c.type)).map(c=>[c.id,'#'+c.name]);
 const h=(k,v)=>'<input type="hidden" name="'+k+'" value="'+esc(v)+'">';
 const sel=(k,l,opts,v)=>'<label>'+l+'<select name="'+k+'">'+[...opts,...(v&&!opts.some(([x])=>String(x)===String(v))?[[v,'Unavailable — reselect']]:[])].map(([x,t])=>'<option value="'+esc(x)+'"'+(String(x)===String(v)?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
 const inp=(k,l,v='',extra='')=>'<label>'+l+'<input name="'+k+'" value="'+esc(v)+'" '+extra+'></label>';
 const confirm=inp('confirm','Type CONFIRM','','required pattern="CONFIRM" autocomplete="off"');
 const form=(r={})=>'<form class="cm-form" method="post" action="/manage">'+h('csrf',csrf)+h('action','rule-save')+h('rule',r.id||'')+inp('name','Rule name',r.name||'','required maxlength="60"')+sel('enabled','Status',[['0','Disabled'],['1','Enabled']],r.enabled?'1':'0')+'<h3>When this happens</h3>'+sel('trigger','Trigger',[['join','Member joins'],['leave','Member leaves'],['keyword','Message contains phrase']],r.trigger||'join')+sel('source','Source channel (phrase trigger only)',[['','Choose…'],...channels],r.source||'')+inp('keyword','Phrase (phrase trigger only)',r.keyword||'','maxlength="80"')+'<h3>Do this</h3>'+sel('channel','Send message to',[['','Choose…'],...channels],r.channel||'')+'<label>Message<textarea name="body" rows="4" maxlength="900" required>'+esc(r.body||'')+'</textarea></label><p class="cm-note">Use {user} or {server}. No pings.</p>'+inp('cooldown','Minimum seconds between sends',r.cooldown||60,'type="number" min="30" max="3600" required')+confirm+'<button type="submit">Save rule</button></form>';
 const label=r=>({join:'Member joins',leave:'Member leaves',keyword:'Message contains phrase'}[r.trigger]||'Unknown');
 const rows=d.rules.map(r=>'<details class="card cm-card"><summary><span>'+esc(r.name)+'</span><span class="cm-status">'+(r.enabled?'Enabled':'Disabled')+' ▾</span></summary><p><strong>When:</strong> '+label(r)+'</p><p><strong>Then:</strong> Send to '+esc(channels.find(([v])=>v===r.channel)?.[1]||r.channel)+'</p><p>'+esc(r.lastError||'')+'</p>'+(management?form(r)+'<details><summary>Delete rule</summary><form class="cm-form" method="post" action="/manage">'+h('csrf',csrf)+h('action','rule-delete')+h('rule',r.id)+confirm+'<button class="danger" type="submit">Delete rule</button></form></details>':'<p>Bot connection unavailable.</p>')+'</details>').join('');
 return wrap('<p>Create simple rules without writing commands. Maximum ten rules; each has a cooldown and ignores bots and webhooks.</p>'+(notice?'<p class="cm-feedback">'+esc(notice.message)+'</p>':'')+'<details class="card cm-card"><summary>Create rule <span>＋</span></summary>'+(management?form():'<p>Bot connection unavailable.</p>')+'</details><h2>Saved rules</h2>'+(rows||'<p>No rules configured.</p>')+'<p class="cm-note">Administrators only. Existing welcome messages and custom commands remain in Automation.</p>');
}


export function featureStatusRows(d,owner=false,now=Date.now()){
 const fresh=!!d&&d.schema===1&&Number.isFinite(d.generated)&&d.generated<=now+30000&&now-d.generated<=180000;
 const c=d?.community?.unavailable?null:d?.community?.config;
 const e=d?.expansion?.unavailable?null:d?.expansion?.config;
 const a=d?.automation,r=d?.onboarding,rec=d?.recruitment;
 const extended=d?.featureSwitches===1;
 const id=x=>typeof x==='string'&&/^\d{17,20}$/.test(x);
 const isOn=v=>v===true||v===1;
 const isOff=v=>v===false||v===0;
 const result=[];
 function add(group,name,path,value,ready=true,description='',setup='Finish configuration.'){
  const state=!fresh||!isOn(value)&&!isOff(value)?'unknown':isOn(value)?'on':ready?'off':'setup';
  const detail=state==='unknown'?'Current saved status unavailable.':!ready?setup:description;
  result.push({group,name,path,state,detail,needsSetup:state==='on'&&!ready});
 }
 function manual(group,name,path,detail){result.push({group,name,path,state:'manual',detail,needsSetup:false})}
 add('Clan','Clan events · SOTW / BOTW','/clan-events',d?.events?.enabled,!!d?.events?.group_id&&Array.isArray(d?.feeds)&&d.feeds.length>0,'Automatic Discord standings updates.','Link a Wise Old Man group and configure event feeds in Discord.');
 add('Clan','Weekly reports','/weekly-reports',d?.weekly?.enabled,id(d?.weekly?.channel),'Automatic weekly reports.','Choose a report channel in Discord.');
 add('Clan','Recruitment & verification','/recruitment',r?.enabled,['guest','verified','clanmember','recruit','verifyChannel','applyChannel','category'].every(k=>id(r?.[k]))&&id(r?.message)&&id(rec?.message)&&(extended||isOn(rec?.enabled)),'Guest, Verify and application ticket workflow.','Select roles/channels, enable and publish both panels.');
 add('Clan','Application intake','/recruitment',rec?.enabled,id(rec?.channel)&&id(rec?.message)&&id(rec?.role)&&(!extended||!!rec?.rules&&(!r?.guest||r.enabled)),'Accepting new application submissions.','Configure and publish the application panel.');
 manual('Clan','OSRS Bingo','/bingo','Manage each board, its teams and Discord updates separately.');
 if(extended){
  add('Clan','Loot tracker','/loot-tracker',d.toolSwitches?.loot,Array.isArray(d.settings?.channels)&&d.settings.channels.length>0,'Capture new approved Dink drops. Saved mode: '+(d.settings?.mode==='replace'?'Replace approved posts':'Observe')+'. Pausing keeps records.','Approve a Dink source in Discord first.');
  add('Clan','Giveaways','/giveaways',d.toolSwitches?.giveaways,true,'Allow new giveaways. Existing giveaways still finish and remain manageable.');
 }else{
  manual('Clan','Loot tracker','/loot-tracker',fresh&&['observe','replace'].includes(d?.settings?.mode)?'Current mode: '+(d.settings.mode==='observe'?'Observe':'Replace approved posts')+'.':'Source approval and tracking mode are managed separately.');
  manual('Clan','Giveaways','/giveaways','Create and manage individual giveaways in Discord.');
 }
 add('Moderation & safety','Word filter','/moderation-tools',c?.moderation?.enabled,Array.isArray(c?.moderation?.words)&&c.moderation.words.length>0,'Warn on configured words; delete matching messages if permitted.','Add blocked words or phrases.');
 add('Moderation & safety','Join-surge alerts','/moderation-tools',c?.moderation?.raid,id(c?.moderation?.channel),'Alert administrators about unusually many joins.','Choose a staff alert channel.');
 add('Community','Support tickets','/support-tickets',c?.tickets?.enabled,id(c?.tickets?.channel)&&id(c?.tickets?.category)&&id(c?.tickets?.message),'Private help tickets.','Choose the channel and category, then publish the support panel.');
 add('Community','XP & levels','/community-tools',c?.xp?.enabled,true,'Track eligible chat activity and levels.');
 add('Community','Level role rewards','/community-tools',c?.xp&&typeof c.xp.enabled==='boolean'?(extended?!!c.xp.role&&!c.xp.rewardsPaused:c.xp.enabled&&!!c.xp.role):undefined,id(c?.xp?.role)&&(!extended||c.xp.enabled),'Grant the configured role when a member reaches the selected level. Pausing retains the role and level.','Optional: select a reward role and enable XP.');
 add('Community','Birthday announcements','/community-tools',c?.birthdays?.enabled,id(c?.birthdays?.channel),'Opt-in birthday announcements.','Select a birthday channel.');
 add('Community','Clan coins & achievements','/community-tools',e?.economy?.enabled,true,'Daily virtual rewards and achievements.');
 add('Community','Temporary voice rooms','/voice-tools',e?.voice?.enabled,id(e?.voice?.lobby),'Join-to-create voice rooms.','Choose a voice lobby in a suitable category.');
 add('Community','Voice activity tracking','/voice-tools',e?.voice?.track,true,'Records connection time, not audio.');
 add('Community','Invite tracking','/server-statistics',e?.invites?.enabled,true,'Inferred invite attribution; requires Manage Server.');
 if(extended){
  add('Community','Messages & polls','/announcements',d.toolSwitches?.messages,true,'Allow new embeds, polls and scheduled messages. Existing schedules continue.');
  add('Community','Server statistics','/server-statistics',d.toolSwitches?.stats,true,'Record new member joins and leaves. Existing history is retained; XP tracking is separate.');
 }else{
  manual('Community','Messages & polls','/announcements','Publish individual embeds, polls and scheduled messages.');
  manual('Community','Server statistics','/server-statistics','Member growth is recorded automatically; chat counts depend on XP.');
 }
 if(owner){
  add('Automation','Welcome messages','/automation',a?.welcome?.enabled,id(a?.welcome?.channel)&&!!a?.welcome?.message,'Send a welcome message.','Choose a channel and message.');
  add('Automation','Goodbye messages','/automation',a?.goodbye?.enabled,id(a?.goodbye?.channel)&&!!a?.goodbye?.message,'Send a goodbye message.','Choose a channel and message.');
  add('Automation','Automatic join role','/automation',a?.autorole?.enabled,id(a?.autorole?.role),'Grant a configured role to new members.','Choose an ordinary join role.');
  add('Automation','Custom commands','/automation',a?.commands?.enabled,id(a?.commands?.channel)&&Array.isArray(a?.commands?.items)&&a.commands.items.length>0,'Respond to configured commands.','Choose a command channel and add a command.');
  add('Automation','Reaction roles','/automation',a?.reactions?.enabled,Array.isArray(a?.reactions?.items)&&a.reactions.items.length>0,'Grant roles when members react.','Add a message and role mapping.');
  add('Moderation & safety','Anti-spam','/automation',a?.spam?.enabled,id(a?.spam?.channel),'Monitor message bursts in the configured channel.','Select the monitored channel.');
 }
 if(Array.isArray(d?.rules)&&d.rules.length){
  for(const rule of d.rules.slice(0,10)){
   add('Automation','Rule: '+String(rule.name||'Unnamed').slice(0,60),'/automation-rules',rule.enabled,id(rule.channel)&&!!rule.body,rule.lastError?'Last delivery: '+String(rule.lastError).slice(0,150):'Send a message when the configured trigger occurs.','Choose a destination and message.');
   if(extended&&Number.isSafeInteger(rule.id)&&rule.id>0)result.at(-1).ruleId=String(rule.id);
  }
 }else add('Automation','Custom automation rules','/automation-rules',Array.isArray(d?.rules)?false:undefined,false,'','Create a rule and enable it when ready.');
 if(extended)for(const [key,path,title,group,description] of clanExtraFeatures)if(Object.hasOwn(d.toolSwitches||{},key))add(group,title,'/'+path,d.toolSwitches[key],true,description);
 return result;
}
const featureCardsStyles='<style>body.portal main button[data-star]{padding:0;min-width:38px;min-height:38px;font-size:22px;margin-left:auto;align-self:start}body.portal main button[data-star][aria-pressed=true]{color:var(--gold)}'+[
 'body.portal main [data-feature-group]{margin:26px 0 32px;min-width:0;container-type:inline-size}',
 'body.portal main [data-feature-group]>h2{display:flex;align-items:center;gap:12px;font-size:1.05rem;margin:0 0 14px;letter-spacing:.015em}body.portal main [data-feature-group]>h2::after{content:"";height:1px;background:var(--line);flex:1;min-width:0}',
 'body.portal main [data-feature-group] .feature-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));gap:16px;margin:0;align-items:stretch}',
 'body.portal main [data-feature-quick] .feature-cards{grid-template-columns:repeat(2,minmax(0,1fr));align-items:stretch}',
 'body.portal main [data-feature-group] .esc-feature[hidden],body.portal main [data-feature-group][hidden]{display:none!important}',
 'body.portal main [data-feature-group] .esc-feature{box-sizing:border-box;position:relative;min-width:0;min-height:172px;margin:0;padding:17px;display:flex;flex-direction:column;gap:12px;border:1px solid var(--line);border-radius:14px;background:var(--surface);box-shadow:0 3px 12px #0003;transition:transform 160ms ease,box-shadow 160ms ease,border-color 160ms ease,background-color 160ms ease}',
 'body.portal main [data-feature-quick] .esc-feature{min-height:238px}',
 'body.portal main [data-feature-group] .esc-feature:focus-within{border-color:var(--gold);box-shadow:0 0 0 1px #d6ac6555,0 8px 20px #0004;z-index:1}',
 '@media(hover:hover) and (pointer:fine){body.portal main [data-feature-group] .esc-feature:hover{transform:translateY(-4px);border-color:var(--gold);background:color-mix(in srgb,var(--surface) 94%,var(--gold));box-shadow:0 12px 28px #0006,0 0 0 1px #d6ac6540;z-index:2}body.portal main [data-feature-group] .esc-feature:hover .esc-feature-icon{border-color:var(--gold);color:#ffdb96}}',
 '@media(prefers-reduced-motion:reduce){body.portal main [data-feature-group] .esc-feature,body.portal main [data-feature-group] .esc-feature:hover{transition:none;transform:none}}',
 '@container (max-width:680px){body.portal main [data-feature-quick] .feature-cards{grid-template-columns:minmax(0,1fr)}body.portal main [data-feature-quick] .esc-feature{min-height:0}}',
 '.esc-feature-head{display:flex;gap:12px;align-items:flex-start;min-width:0}',
 'body.portal main .esc-feature .fs-info{min-width:0;flex:1}',
 'body.portal main .esc-feature .fs-info h3{font-size:1rem;line-height:1.35;margin:0 0 6px;color:var(--ink);overflow-wrap:anywhere}',
 'body.portal main .esc-feature .fs-info small{display:block;margin:0;color:var(--muted);font-size:.85rem;line-height:1.5;letter-spacing:0;overflow-wrap:anywhere}',
 '.esc-feature-icon{background:#3c3021;color:var(--gold);border:1px solid #57462a;border-radius:9px;font-size:1.15rem;width:36px;height:36px;flex:none;display:grid;place-items:center}',
 'body.portal main [data-feature-group] .esc-feature .fs-actions{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;max-width:none;width:100%;margin:auto 0 0;padding-top:13px;border-top:1px solid var(--line)}',
 'body.portal main .esc-feature .feature-status-control{display:flex;align-items:center;gap:8px;flex-wrap:nowrap;min-width:0}',
 'body.portal main .esc-feature .fs-state{display:inline-flex;align-items:center;gap:5px;white-space:normal;line-height:1.3;border-radius:7px;padding:5px 7px;min-width:0;max-width:100%;font-size:.73rem;font-weight:650;overflow-wrap:anywhere}',
 'body.portal main .esc-feature .fs-state::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}',
 'body.portal main .esc-feature .fs-state.on{background:#22392c;color:#9bdbb3}body.portal main .esc-feature .fs-state.off{background:#31343b;color:#c4c8d1}body.portal main .esc-feature .fs-state.setup{background:#3a2e1c;color:#f0c77f}body.portal main .esc-feature .fs-state.unknown,body.portal main .esc-feature .fs-state.manual{background:#2d3037;color:#bec3cc}',
 'body.portal main .esc-feature .fs-actions>a{box-sizing:border-box;margin:0;min-width:84px;min-height:38px;padding:8px 10px;font-size:.8rem;display:inline-flex;align-items:center;justify-content:center;flex:none;border-color:#515660;text-align:center;text-decoration:none;white-space:normal}',
 'body.portal main .esc-feature .fs-actions>a.feature-fix{color:var(--gold);border-color:#705a34;background:#322a1d}',
 'body.portal main .esc-feature .feature-switch-form{margin:0;padding:0;display:flex;align-items:center;flex:none;min-width:0;width:auto;min-height:32px}',
 'body.portal main .esc-feature button.feature-switch{margin:0;padding:0;min-width:44px;width:44px;height:26px;min-height:26px;border-radius:32px;border:1px solid #777982;background:#353942;color:var(--ink);position:relative;box-shadow:none;flex:none}',
 'body.portal main .esc-feature button.feature-switch[aria-checked=true]{background:#326b4c;border-color:#78b88f}',
 '.feature-switch::after{content:"";position:absolute;width:16px;height:16px;border-radius:50%;background:#fff5dd;top:4px;left:4px;transition:left 160ms ease}',
 'body.portal main .esc-feature button.feature-switch{transition:background-color 160ms ease,border-color 160ms ease}body.portal main .esc-feature[data-feature-saving] .feature-switch{opacity:.65;cursor:progress}body.portal main .esc-feature[data-feature-saving] .fs-state{color:var(--gold)}body.portal main .feature-switch[aria-disabled=true]{cursor:wait}body.portal main .feature-save-status[data-tone=error]{color:#ffc1ae;border-color:#9c5a46}body.portal main .feature-save-status[data-tone=success]{color:#a3dfb7}body.portal main .feature-switch-feedback{font-size:.8rem;color:#ffc1ae;margin:0;overflow-wrap:anywhere}body.portal main .feature-save-status[hidden]{display:none!important}',
 '.feature-switch[aria-checked=true]::after{left:22px}',
 'body.portal main .esc-feature .feature-preview{margin:0;border-top:1px solid var(--line);padding-top:8px;min-width:0}',
 'body.portal main .esc-feature .feature-preview summary{font-weight:650;font-size:.85rem;color:var(--gold);cursor:pointer;padding:4px 0;min-height:30px}',
 'body.portal main .esc-feature .feature-preview p{margin:6px 0;font-size:.82rem;line-height:1.5;overflow-wrap:anywhere}',
 '.feature-preview-output{background:#181611;border:1px solid #473a27;border-left:3px solid #bd9754;border-radius:7px;padding:10px;margin-top:8px;white-space:pre-wrap;overflow-wrap:anywhere;min-width:0}',
 'body.portal main .esc-feature .feature-result{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;margin:0;padding:10px 11px;border-radius:8px;background:var(--canvas);border:1px solid var(--line);font-size:.8rem;line-height:1.45;min-width:0;overflow-wrap:anywhere}',
 '.feature-result-copy{display:grid;gap:3px;min-width:0;flex:1 1 145px}',
 '.feature-result-copy strong{color:var(--muted);font-size:.71rem;font-weight:650;letter-spacing:.03em}',
 '.feature-result-copy span{color:var(--ink)}.feature-result-copy time{color:var(--muted);font-size:.73rem}',
 'body.portal main .esc-feature .feature-result>a{display:inline-flex;align-items:center;min-height:34px;margin:0;padding:6px 9px;font-size:.75rem;max-width:100%;white-space:normal}',
 'body.portal main .esc-feature .feature-setup{margin:0;padding:9px 11px;border-radius:8px;background:#322a1d;border:1px solid #705a34;color:#ebca83;font-size:.82rem;line-height:1.5;overflow-wrap:anywhere}',
 '.feature-switch:focus-visible{outline:2px solid var(--gold);outline-offset:3px}',
 'body.portal main .esc-feature button.feature-switch:disabled{opacity:.48;cursor:not-allowed}',
 'body.portal main .feature-library .fs-filter{box-sizing:border-box;display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:13px;margin:16px 0 10px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}',
 'body.portal main .feature-library .fs-filter input[type=search]{flex:1 1 220px;min-width:0;width:auto;min-height:42px;margin:0}body.portal main .feature-library .fs-filter select{width:auto;min-width:110px;max-width:100%;min-height:42px;margin:0}body.portal main .feature-library .fs-filter label{font-size:.8rem;color:var(--muted);margin:0}body.portal main .feature-library .fs-filter a{margin:0;min-height:42px;display:inline-flex;align-items:center;text-decoration:none}',
 'body.portal main .feature-library .portal-filter-pills{gap:8px;margin:12px 0 18px}body.portal main .feature-library .fs-count{font-size:.8rem;color:var(--muted);margin:8px 0}body.portal main .feature-library .fs-filter [hidden],body.portal main .feature-library .portal-filter-pills [hidden]{display:none!important}',
 '@media(max-width:480px){body.portal main [data-feature-group] .feature-cards,body.portal main [data-feature-quick] .feature-cards{grid-template-columns:minmax(0,1fr);gap:12px}body.portal main [data-feature-group] .esc-feature{min-height:0;padding:14px}body.portal main .feature-library .fs-filter input[type=search]{flex:1 1 100%}body.portal main .feature-library .fs-filter select{flex:1 1 100px}}',
 '@media(pointer:coarse){body.portal main .esc-feature button.feature-switch{min-height:44px;height:44px}.feature-switch::after{top:13px}body.portal main .esc-feature .fs-actions>a,body.portal main .esc-feature .feature-result>a,body.portal main .esc-feature .feature-preview summary{min-height:44px}}'
].join('')+'</style>';

function cardSetup(key,snapshot,inventory,check){
 const cards=snapshot?.featureCards;
 const channel={welcome:snapshot?.automation?.welcome?.channel,spam:snapshot?.automation?.spam?.channel,weekly:snapshot?.weekly?.channel,bingo:cards?.bingo?.channel}[key];
 if(check?.check==='missing')return check.detail;
 if(key==='bingo'&&snapshot&&cards&&!cards.bingo)return 'Publish a Bingo board and choose its Discord channel.';
 if(key==='bingo'&&cards?.bingo&&(!validId(channel)||!cards.bingo.discordEnabled))return 'Open the published board’s Discord settings and choose a channel.';
 const perms=cards?.channelAccess?.[channel];
 const required={welcome:['ViewChannel','SendMessages'],weekly:['ViewChannel','SendMessages','EmbedLinks'],bingo:['ViewChannel','SendMessages','ReadMessageHistory','EmbedLinks','AttachFiles'],spam:['ViewChannel','SendMessages']}[key];
 const names={ViewChannel:'View Channel',SendMessages:'Send Messages',ReadMessageHistory:'Read Message History',EmbedLinks:'Embed Links',AttachFiles:'Attach Files'};
 const missing=required.filter(permission=>perms?.[permission]===false).map(permission=>names[permission]);
 if(key==='spam'&&snapshot?.automation?.spam?.mode==='timeout'&&inventory?.permissions?.some(p=>p.name==='Moderate Members'&&p.allowed===false))missing.push('Moderate Members');
 const savedChannel=inventory?.channels?.find(ch=>ch.id===channel);
 if(validId(channel)&&Array.isArray(inventory?.channels)&&(!savedChannel||![0,5].includes(savedChannel.type)))return 'The selected Discord channel is missing or is no longer a text channel.';
 return missing.length?'Bot needs '+missing.join(', ')+(savedChannel?' for #'+savedChannel.name:' for the selected channel')+'.':'';
}

function cardPreview(key,snapshot,esc){
 const preview=(label,body)=>'<details class="feature-preview"><summary>Preview</summary><p>'+label+'</p><div class="feature-preview-output">'+body+'</div></details>';
 if(key==='welcome'){
  const template=snapshot?.automation?.welcome?.message;
  return preview(template?'Saved welcome message with example names.':'Example welcome message.',
   esc(String(template||'Welcome {user} to {server}!').replace(/\{user\}|\{server\}/g,token=>token==='{user}'?'Example Member':'Escapers')));
 }
 if(key==='spam'){
  const saved=snapshot?.automation?.spam;
  const threshold=[5,6,8,10,12].includes(saved?.threshold)?saved.threshold:6;
  const window=[5,8,10,15].includes(saved?.window)?saved.window:8;
  const action=saved?.mode==='timeout'?'The bot applies a one-minute timeout when allowed.':'The bot posts a slow-down warning.';
  return preview(saved?'From your saved anti-spam rule.':'Example anti-spam rule.',threshold+' messages within '+window+' seconds. '+action);
 }
 if(key==='weekly'){
  const report=snapshot?.featureCards?.reportPreview;
  return report?preview('Excerpt from your latest posted recap.', '<strong>'+esc(report.title)+'</strong><p>'+esc(report.description)+'</p>'+report.fields.map(f=>'<p><strong>'+esc(f.name)+'</strong><br>'+esc(f.value)+'</p>').join(''))
   :preview('Example recap format.','<strong>Escapers Weekly Recap</strong><p>Clan loot, XP gains and bossing highlights appear here when those sections are enabled.</p>');
 }
 const board=snapshot?.featureCards?.bingo;
 if(board&&/^[a-f0-9]{24}$/.test(board.id))return preview('Latest published board.', '<strong>'+esc(board.title)+'</strong><p>'+esc(board.size)+' × '+esc(board.size)+' · '+esc(board.teams)+' teams</p><a href="/bingo?event='+board.id+'">Open pictured board</a>');
 return preview('Example Bingo post.','<strong>Clan Bingo</strong><p>A pictured board and a live Discord scoreboard for each team.</p>');
}

function cardResult(key,snapshot,esc){
 let result=snapshot?.featureCards?.results?.[key];
 if(!result&&key==='weekly'&&Array.isArray(snapshot?.reports)){
  const latest=snapshot.reports.reduce((best,r)=>!best||r.created>best.created?r:best,null);
  if(latest)result={result:'Report posted',at:latest.created,channel:latest.channel,message:latest.message};
 }
 const timestamp=result?.at;
 const time=Number.isFinite(timestamp)&&timestamp>0&&timestamp<=Date.now()+30000?'<time datetime="'+new Date(timestamp).toISOString()+'">'+esc(date.format(timestamp))+' UK</time>':'';
 const link=validId(snapshot?.guild)&&validId(result?.channel)&&validId(result?.message)?'<a href="https://discord.com/channels/'+snapshot.guild+'/'+result.channel+'/'+result.message+'">View Discord post</a>':'';
 const errors=typeof result?.result==='string'&&result.result.toLowerCase().includes('failed');
 return '<div class="feature-result"><div class="feature-result-copy"><strong>Last result</strong><span>'+esc(result?.result||'No result recorded yet')+'</span>'+time+'</div>'+(link|| (errors?'<a href="/diagnostics">View diagnostics</a>':''))+'</div>';
}

const extraFeatureActions={
 ...Object.fromEntries(clanExtraFeatures.map(([key,,title])=>[title,['tool-'+key]])),
 'Clan events · SOTW / BOTW':['events-schedule'],
 'Recruitment & verification':['onboarding-save'],
 'Application intake':['recruit-intake'],
 'Loot tracker':['tool-loot'],
 'Giveaways':['tool-giveaways'],
 'Word filter':['community-moderation','words'],
 'Join-surge alerts':['community-moderation','raid'],
 'Support tickets':['community-tickets'],
 'XP & levels':['community-xp','xp'],
 'Level role rewards':['community-xp','rewards'],
 'Birthday announcements':['community-birthday'],
 'Clan coins & achievements':['expansion-economy'],
 'Temporary voice rooms':['expansion-voice','rooms'],
 'Voice activity tracking':['expansion-voice','tracking'],
 'Invite tracking':['expansion-invites'],
 'Messages & polls':['tool-messages'],
 'Server statistics':['tool-stats'],
 'Goodbye messages':['automation-goodbye'],
 'Automatic join role':['automation-role'],
 'Custom commands':['automation-commands'],
 'Reaction roles':['automation-reaction-toggle']
};
export function renderFeatureCards({rows,snapshot,inventory,management,csrf,esc}){
 const featured=[
  ['OSRS Bingo','▦',null],
  ['Welcome messages','✦','automation-welcome'],
  ['Anti-spam','◇','automation-spam'],
  ['Weekly reports','▤','report-schedule']
 ];
 const labels={on:'Enabled',off:'Disabled',setup:'Needs setup',unknown:'Status unavailable',manual:'Per event / tool'};
 const known=new Map(featured.map(f=>[f[0],f]));
 const checks=new Map(setupChecks(snapshot,inventory,true).map(row=>[row.name,row]));
 const renderCard=row=>{
  const icons={'Clan':'▦','Moderation & safety':'◇','Community':'✦','Automation':'⚙'};
  const [,symbol=icons[row.group]||'·',pinnedAction]=known.get(row.name)||[];
  const extended=snapshot?.featureSwitches===1;
  const [extraAction,scope]=extended?(row.ruleId?['rule-save']:(Object.hasOwn(extraFeatureActions,row.name)?extraFeatureActions[row.name]:[])):[];
  const action=pinnedAction||extraAction;
  const timeoutEnable=row.state!=='on'&&(action==='automation-spam'&&snapshot?.automation?.spam?.mode==='timeout'||extended&&row.name==='Word filter'&&snapshot?.community?.config?.moderation?.action==='timeout');
  const pendingBlock=extended&&action==='onboarding-save'&&row.state==='on'&&Number(snapshot?.pending)>0;
  const emptyRules=extended&&row.name==='Custom automation rules';
  const key={'OSRS Bingo':'bingo','Welcome messages':'welcome','Anti-spam':'spam','Weekly reports':'weekly'}[row.name];
  const check=checks.get(row.name);
  const setup=key?cardSetup(key,snapshot,inventory,check):extended&&check?.check==='missing'?check.detail:'';
  const canSwitch=action&&management&&csrf&&(row.state==='on'||row.state==='off')&&!timeoutEnable&&!pendingBlock&&(!setup||row.state==='on');
  const unavailable=timeoutEnable?'Open Settings to confirm automatic timeouts.':pendingBlock?'Review pending applications before pausing verification. Use Application intake to close new submissions.':!management?'Bot management is offline.':row.state==='unknown'?'Waiting for a fresh bot snapshot.':setup||row.detail;
  const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
  const toggle=canSwitch?'<form class="feature-switch-form" method="post" action="/manage">'+hidden('csrf',csrf)+hidden('action',action)+hidden('quick','1')+hidden('enabled',row.state==='on'?'0':'1')+(scope?hidden('scope',scope):'')+(row.ruleId?hidden('rule',row.ruleId):'')+'<button class="feature-switch" type="submit" role="switch" aria-checked="'+(row.state==='on')+'" aria-label="'+esc(row.name)+'" title="'+esc(row.state==='on'?'Turn off':'Turn on')+'"></button></form>':extended&&(action||emptyRules)?'<button class="feature-switch" type="button" role="switch" disabled aria-checked="'+(row.state==='on')+'" aria-label="'+esc(row.name)+'" title="'+esc(unavailable)+'"></button>':'';
  const href={'automation-welcome':'/automation?feature=welcome#feature-welcome','automation-spam':'/automation?feature=spam#feature-spam','report-schedule':'/weekly-reports#management-settings'}[action]||row.path;
  const boardId=snapshot?.featureCards?.bingo?.id;
  const fixHref=key==='bingo'&&/^[a-f0-9]{24}$/.test(boardId)?'/bingo?event='+boardId+'&step=send':href;
  const detail=timeoutEnable?'Open Settings to enable automatic timeouts.':pendingBlock?'Review pending applications before pausing verification. Use Application intake to close new submissions.':row.detail;
  const preview=key?cardPreview(key,snapshot,esc):'';
  const result=key?cardResult(key,snapshot,esc):'';
  const fix=setup?'<p class="feature-setup">'+esc(setup)+'</p>':'';
  const label=setup||emptyRules?'Fix setup':row.state==='manual'?'Open':'Settings';
  return '<article class="card esc-feature" data-feature-key="'+esc(row.ruleId?'rule:'+row.ruleId:row.group+':'+row.name)+'" data-feature-state="'+row.state+'" data-feature-category="'+esc(row.group)+'"'+(setup||row.needsSetup?' data-setup-required':'')+'><div class="esc-feature-head">'+'<span class="esc-feature-icon" aria-hidden="true">'+symbol+'</span>'+'<div class="fs-info"><h3>'+esc(row.name)+'</h3><small>'+esc(detail)+'</small></div><button type="button" hidden data-star aria-label="Favourite '+esc(row.name)+'" title="Toggle favourite">☆</button></div>'+fix+preview+result+'<div class="fs-actions"><div class="feature-status-control">'+toggle+'<span class="fs-state '+row.state+'">'+labels[row.state]+(row.needsSetup?' · check setup':'')+'</span></div><a'+(setup?' class="feature-fix"':'')+' href="'+esc(setup?fixHref:href)+'" aria-label="'+esc(label+(label==='Open'?' ':' for ')+row.name)+'">'+label+'</a></div></article>';
 };
 const pinned=featured.map(([name])=>rows.find(row=>row.name===name)).filter(Boolean);
 const sections=new Map();
 for(const row of rows){
  if(known.has(row.name))continue;
  if(!sections.has(row.group))sections.set(row.group,[]);
  sections.get(row.group).push(row);
 }
 const group=(title,items,quick=false)=>items.length?'<section data-feature-group'+(quick?' data-feature-quick':'')+'><h2>'+esc(title)+'</h2><div class="feature-cards">'+items.map(renderCard).join('')+'</div></section>':'';
 return group('Quick controls',pinned,true)+[...sections].map(([title,items])=>group(title,items)).join('');
}

// The same permission-aware renderer serves the in-place switch response.
export function featureSwitchCards({esc,guild,owner=false,management,csrf,reader=fs.readFileSync,now=Date.now()}){
 let snapshot=null,inventory=null;
 try{const d=JSON.parse(reader('/var/lib/escapers-clan-events/admin.json','utf8'));if(d.guild===guild&&d.schema===1&&Number.isFinite(d.generated)&&d.generated<=now+30000&&now-d.generated<=180000)snapshot=d}catch{}
 if(!snapshot)return null;
 try{const d=JSON.parse(reader('/var/lib/escapers-server-inventory/inventory.json','utf8'));if(d.guild===guild&&Number.isFinite(d.generated)&&d.generated<=now+30000&&now-d.generated<=720000)inventory=d}catch{}
 return {generated:snapshot.generated,html:renderFeatureCards({rows:featureStatusRows(snapshot,owner,now),snapshot,inventory,management,csrf,esc})};
}
function featureStatusPage({page,esc,guild,owner=false,management,csrf,notice}){
 let d=null;
 try{const x=JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/admin.json','utf8'));if(x.guild===guild&&x.schema===1)d=x}catch{}
 const rows=featureStatusRows(d,owner);
 const categories=['all',...new Set(rows.map(row=>row.group))];
 const categoryButtons='<div class="portal-filter-pills" role="group" aria-label="Feature categories">'+categories.map(category=>'<button type="button" data-feature-category-pick="'+esc(category)+'" aria-pressed="'+(category==='all')+'" hidden>'+esc(category==='all'?'All categories':category)+'</button>').join('')+'</div>';
 const html='<h1>Feature library</h1><p>Find, enable, and configure your Discord tools. <a href="/feature-presets">Setup presets</a></p>'+(d?.featureSwitches===1?'<p class="fs-status-note">Switches use your saved settings. Pausing retains configuration and history. Complete setup for unavailable switches; Bingo remains per board.</p>':'<p class="fs-status-note">Update the bot to unlock switches for every configurable feature.</p>')+
 '<p id="feature-save-status" class="fs-status-note feature-save-status" role="status" aria-live="polite"'+(notice?'':' hidden')+'>'+(notice?esc(notice.message):'')+'</p>'+
 (!management?'<p class="fs-status-note">Bot management is offline. Switches will return when it reconnects.</p>':'')+
 '<div class="fs-filter"><input id="feature-status-search" type="search" placeholder="Find a feature…" aria-label="Search feature status" maxlength="80" hidden><label for="feature-status-filter">Show features</label><select id="feature-status-filter" hidden><option value="all">All</option><option value="favourites">★ Favourites</option><option value="on">Enabled</option><option value="off">Disabled</option><option value="setup">Needs setup</option><option value="unknown">Unknown</option><option value="manual">Per event / tool</option></select><a href="/feature-status">Refresh</a></div><p id="feature-status-count" class="fs-count" role="status"></p>'+
 categoryButtons+'<button type="button" hidden data-clear-features>Clear filters</button>'+renderFeatureCards({rows,snapshot:d,inventory:readSnapshot('/var/lib/escapers-server-inventory/inventory.json',guild,Date.now(),720000),management,csrf,esc})+
 '<p id="feature-status-empty" hidden>No features match this filter.</p>';
 return page(theme+featureCardsStyles+shell('feature-status','<div class="feature-library">'+html+'</div>'));
}


const validId=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
function readSnapshot(path,guild,now=Date.now(),maxAge=180000){
 try{const d=JSON.parse(fs.readFileSync(path,'utf8'));return d.guild===guild&&Number.isFinite(d.generated)&&d.generated<=now+30000&&now-d.generated<=maxAge?d:null}catch{return null}
}
const setupCss='<style>.setup-progress{padding:16px;margin-bottom:16px}.setup-progress progress{width:100%;height:14px;margin:12px 0}.setup-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;border-top:1px solid var(--line);padding:13px 0}.setup-row p{margin:4px 0;font-size:.83rem}.setup-row a{font-size:.82rem;white-space:nowrap}.setup-label{font-size:.77rem;font-weight:700}.setup-label.ready{color:#a3dfb7}.setup-label.missing{color:#ebca83}.setup-label.unknown{color:var(--muted)}.setup-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:12px}.setup-card{margin:0 0 12px}.setup-card form{display:grid;gap:10px}.setup-card label{display:grid;gap:5px;font-size:.9rem}.setup-card select,.setup-card input,.setup-card textarea{width:100%;max-width:100%;padding:10px;border-radius:8px;border:1px solid var(--line);color:var(--ink);background:#101114;font:inherit}.setup-card textarea{min-height:110px;resize:vertical}.setup-card button{min-height:44px}.setup-actions{display:flex;flex-wrap:wrap;gap:8px}.setup-actions a{font-size:.84rem}.setup-preview{white-space:pre-wrap;overflow-wrap:anywhere;padding:14px;background:#111215;border:1px solid var(--line);border-left:3px solid var(--gold);border-radius:8px}.setup-note{font-size:.82rem;color:var(--muted)}.setup-card .setup-danger{color:#ffb4b4}@media(max-width:480px){.setup-row{gap:6px}.setup-row a{padding:9px 7px}.setup-card{padding:14px}.setup-card select{min-height:44px}}</style>';
const staffAreaLabels={bingo:'Bingo',recruitment:'Recruitment and verification',moderation:'Moderation',events:'Events, loot and reports',community:'Community, tickets and announcements',rules:'Automation rules','delegated-events':'Limited staff workspace (no Administrator required)'};
export function setupChecks(d,inv,owner,now=Date.now()){
 const rows=featureStatusRows(d,owner,now).filter(r=>r.state!=='manual');
 const freshInv=inv&&Number.isFinite(inv.generated)&&inv.generated<=now+30000&&now-inv.generated<=720000&&Array.isArray(inv.roles)&&Array.isArray(inv.channels);
 const channels=new Set(freshInv?inv.channels.map(c=>c.id):[]),roles=new Set(freshInv?inv.roles.map(r=>r.id):[]);
 const c=d?.community?.config,e=d?.expansion?.config,a=d?.automation,o=d?.onboarding;
 const refs={'Clan events · SOTW / BOTW':[...(Array.isArray(d?.feeds)?d.feeds:[]).map(f=>[f?.channel,channels,'event channel'])],'Weekly reports':[[d?.weekly?.channel,channels,'report channel']],'Recruitment & verification':[['guest','verified','clanmember','recruit'].map(k=>[o?.[k],roles,k+' role']),['verifyChannel','applyChannel','category'].map(k=>[o?.[k],channels,k])].flat(),'Application intake':[[d?.recruitment?.channel,channels,'application channel'],[d?.recruitment?.role,roles,'application role']],'Join-surge alerts':[[c?.moderation?.channel,channels,'staff alert channel']],'Support tickets':[[c?.tickets?.channel,channels,'support channel'],[c?.tickets?.category,channels,'ticket category']],'Birthday announcements':[[c?.birthdays?.channel,channels,'birthday channel']],'Temporary voice rooms':[[e?.voice?.lobby,channels,'voice lobby']],'Level role rewards':[[c?.xp?.role,roles,'reward role']],'Welcome messages':[[a?.welcome?.channel,channels,'welcome channel']],'Goodbye messages':[[a?.goodbye?.channel,channels,'goodbye channel']],'Automatic join role':[[a?.autorole?.role,roles,'join role']],'Custom commands':[[a?.commands?.channel,channels,'command channel']],'Anti-spam':[[a?.spam?.channel,channels,'monitored channel']]};
 return rows.map(r=>{const missing=freshInv?(refs[r.name]||[]).filter(([id,set])=>validId(id)&&!set.has(id)).map(([, ,label])=>label):[];const state=r.state==='unknown'?'unknown':missing.length||r.needsSetup||r.state==='setup'?'missing':r.state==='on'?'ready':'optional';return {...r,check:state,detail:missing.length?'Missing or deleted: '+missing.join(', ')+'. Choose replacements.':r.detail}});
}
function setupPage({page,esc,guild,owner=false,health}){
 const d=readSnapshot('/var/lib/escapers-clan-events/admin.json',guild),inv=readSnapshot('/var/lib/escapers-server-inventory/inventory.json',guild,Date.now(),720000);
 const rows=setupChecks(d,inv,owner),ready=rows.filter(r=>r.check==='ready'||r.check==='optional').length,total=rows.length;
 const states={ready:'Ready · on',optional:'Configured · off',missing:'Action needed',unknown:'Not verified'};
 const links=rows.sort((a,b)=>['missing','unknown','ready','optional'].indexOf(a.check)-['missing','unknown','ready','optional'].indexOf(b.check));
 const perms=Array.isArray(inv?.permissions)?inv.permissions:[];
 const permissionRows=perms.map(p=>'<div class="setup-row"><strong>'+esc(p.name)+'</strong><span class="setup-label '+(p.allowed?'ready':'missing')+'">'+(p.allowed?'Granted':'Missing')+'</span></div>').join('');
 const body='<h1>Setup assistant</h1><p>Start here. Resolve the items marked Action needed, then switch on only the features you want.</p><section class="card setup-progress"><strong>'+ready+' of '+total+' configurable features checked</strong><progress max="'+Math.max(1,total)+'" value="'+ready+'">'+ready+'</progress><p class="setup-note">Configured but disabled features do not need enabling. '+(!inv?'Discord role/channel inventory unavailable; deleted selections cannot be checked.':'Roles and channels checked against the latest inventory.')+'</p><div class="setup-actions"><a href="/setup-assistant">Refresh checks</a><a href="/feature-status">View feature status</a></div></section><section class="card setup-card"><h2>1. Bot connection</h2><p class="setup-label '+(health?.state==='live'?'ready':'unknown')+'">'+(health?.state==='live'?'Bot connected':'Bot connection not verified')+'</p><details class="tidy-details"><summary><span>Discord permissions</span><span class="tidy-state">'+(perms.length?perms.filter(p=>!p.allowed).length+' missing':'Not verified')+'</span></summary>'+(permissionRows||'<p>Waiting for Discord inventory.</p>')+'<p class="setup-note">These are server-level permissions, not a guarantee of channel-specific access. Only grant permissions needed by the chosen features.</p><a href="/discord-roles">Review Discord roles</a></details></section><section class="card setup-card"><h2>2. Feature setup</h2>'+['missing','unknown','ready','optional'].map(state=>'<details class="tidy-details"'+(state==='missing'?' open':'')+'><summary><span>'+states[state]+'</span><span class="tidy-state">'+links.filter(r=>r.check===state).length+'</span></summary>'+links.filter(r=>r.check===state).map(r=>'<div class="setup-row"><div><strong>'+esc(r.name)+'</strong><p class="setup-label '+r.check+'">'+states[r.check]+'</p><p>'+esc(r.detail)+'</p></div><a href="'+r.path+'">Open settings</a></div>').join('')+'</details>').join('')+'</section><section class="card setup-card"><h2>3. Test and review</h2><p>Preview messages, test delivery and check the live bot before using features in production.</p><div class="setup-actions"><a href="/feature-tests">Test features</a><a href="/system-health">System health</a></div></section>';
 return page(theme+setupCss+cleanupCss+shell('setup-assistant',body));
}
const hiddenField=(name,value,esc)=>'<input type="hidden" name="'+name+'" value="'+esc(value)+'">';
function maintenanceForm(action,body,label,csrf,esc){return '<form method="post" action="/manage">'+hiddenField('action',action,esc)+hiddenField('csrf',csrf,esc)+body+'<label>Type CONFIRM to continue<input name="confirm" required pattern="CONFIRM" autocomplete="off"></label><button type="submit">'+label+'</button></form>'}
function noticeHtml(notice,esc){return notice?'<p role="status" class="setup-note">'+esc(notice.message)+'</p>':''}
function featureTestsPage({page,esc,guild,owner,csrf,notice,management}){
 const inv=readSnapshot('/var/lib/escapers-server-inventory/inventory.json',guild,Date.now(),720000),d=readSnapshot('/var/lib/escapers-clan-events/admin.json',guild);
 const channels=(inv?.channels||[]).filter(c=>validId(c.id)&&[0,5].includes(c.type)).map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join('');
 const labels={welcome:'Welcome message',goodbye:'Goodbye message',verification:'Verification',announcement:'Announcement'};
 const samples={welcome:(owner&&d?.automation?.welcome?.message)||'Welcome {user} to {server}!',goodbye:(owner&&d?.automation?.goodbye?.message)||'{user} has left {server}.',verification:'Click Verify to get the Verified role. Apply to join the clan to open an application ticket.',announcement:'Example clan announcement.'};
 const body='<h1>Feature tests</h1><p>Preview saved text without sending anything to Discord. Real test messages are clearly marked and never mention users or change roles.</p>'+noticeHtml(notice,esc)+'<div class="setup-grid">'+Object.entries(labels).map(([k,v])=>'<section class="card setup-card"><h2>'+v+'</h2><p class="setup-preview">'+esc(String(samples[k]).replace(/\{user\}/g,'Example Member').replace(/\{server\}/g,'Example Server'))+'</p><p class="setup-note">Preview only. '+(k==='verification'?'Does not verify roles, buttons or tickets.':'No message posted.')+'</p></section>').join('')+'</div><section class="card setup-card"><h2>Send a test message</h2>'+(owner&&management&&channels?maintenanceForm('maintenance-test','<label>Test type<select name="kind">'+Object.entries(labels).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select></label><label>Destination channel<select name="channel" required><option value="">Choose a test channel</option>'+channels+'</select></label><p class="setup-note">Sends a fixed example, not the saved message. Use a private test channel. Does not enable the feature.</p>','Send test message',csrf,esc):'<p>Configured owner access and current bot/channel inventory required to send tests.</p>')+'</section><div class="setup-actions"><a href="/setup-assistant">Back to setup</a><a href="/recruitment">Verification settings</a><a href="/announcements">Announcement settings</a></div>';
 return page(theme+setupCss+shell('feature-tests',body));
}
export function readMaintenance(guild){
 return new Promise(resolve=>{let settled=false;const done=value=>{if(settled)return;settled=true;clearTimeout(timer);resolve(value)};const req=http.get({socketPath:dashboardSocket,path:'/maintenance'},res=>{if(res.statusCode!==200){res.resume();return done(null)}let s='';res.setEncoding('utf8');res.on('data',c=>{s+=c;if(s.length>32768){done(null);req.destroy()}});res.on('end',()=>{try{const d=JSON.parse(s).data;done(d?.guild===guild?d:null)}catch{done(null)}});res.on('error',()=>done(null))});const timer=setTimeout(()=>{done(null);req.destroy()},3000);req.on('error',()=>done(null))});
}
function staffPage({page,esc,guild,owner,csrf,notice,maintenance}){
 if(!owner)return page('<h1>Owner access required</h1>',403);
 const inv=readSnapshot('/var/lib/escapers-server-inventory/inventory.json',guild,Date.now(),720000);
 const roles=(inv?.roles||[]).filter(r=>validId(r.id)&&r.id!==guild&&!r.managed);
 const body='<h1>Staff permissions</h1><p>Choose an extra required Discord role for each web management area. Existing administrators keep access unless you set a restriction. The server owner is always exempt.</p>'+noticeHtml(notice,esc)+'<p class="setup-note">These restrictions apply to website changes only. They never grant administrator permissions, do not restrict reading pages, and do not change Discord slash-command permissions or ordinary Bingo claims.</p><section class="card setup-card"><h2>Limited staff access</h2><p>Choose a role under Limited staff workspace below and share the link with that role. It permits linked event and weekly-report schedules only.</p><a href="/staff-workspace">Open staff workspace</a></section>'+(maintenance&&inv?Object.entries(staffAreaLabels).map(([key,label])=>{const selected=maintenance.policy?.[key]||'';const opts=[['',key==='delegated-events'?'Disabled · owner only':'All Discord administrators'],...roles.map(r=>[r.id,r.name]),...(selected&&!roles.some(r=>r.id===selected)?[[selected,'Deleted or unavailable role — choose a replacement']]:[])];return '<details class="card setup-card tidy-details"><summary><span>'+label+'<small>'+esc(selected?(roles.find(r=>r.id===selected)?.name||'Role unavailable'):(key==='delegated-events'?'Owner only':'All administrators'))+'</small></span><span class="tidy-state '+(selected?'on':'')+'">'+(selected?'Restricted':'Default')+'</span></summary>'+maintenanceForm('staff-policy-save',hiddenField('area',key,esc)+'<label>Required role<select name="role">'+opts.map(([id,name])=>'<option value="'+esc(id)+'"'+(selected===id?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>','Save permission',csrf,esc)+'</details>'}).join(''):'<p>Waiting for current maintenance and role inventory.</p>');
 return page(theme+setupCss+cleanupCss+shell('staff-permissions',body));
}
export function settingsExport(d,guild){
 if(!d||d.guild!==guild)return null;
 return {schema:1,guild,exportedAt:Date.now(),events:d.events??null,weekly:d.weekly??null,feeds:d.feeds??[],settings:d.settings??null,automation:d.automation??null,onboarding:d.onboarding??null,community:d.community?.config??null,expansion:d.expansion?.config??null,rules:(d.rules||[]).map(({name,enabled,trigger,channel,body,cooldown})=>({name,enabled,trigger,channel,body,cooldown}))};
}
function backupsPage({page,esc,guild,owner,csrf,notice,maintenance}){
 if(!owner)return page('<h1>Owner access required</h1>',403);
 const files=(maintenance?.backups||[]).filter(f=>typeof f.name==='string'&&/^escapers-(?:auto-)?\d{13}-\d+\.sqlite$/.test(f.name)&&Number.isSafeInteger(f.size)&&f.size>0&&Number.isFinite(f.created));
 const body='<h1>Backup and recovery</h1><p>Owner only. Database backups include private clan data. Keep downloaded copies secure.</p>'+noticeHtml(notice,esc)+'<section class="card setup-card"><h2>Automatic backups</h2><p>Every 24 hours while the bot is running. The seven latest automatic backups are retained; manual backups are not automatically deleted.</p>'+(maintenance?'<p class="setup-label '+(maintenance.lastError?'missing':'ready')+'">'+esc(maintenance.lastError||'Backup service responding')+'</p>':'<p>Backup service unavailable.</p>')+(maintenance?maintenanceForm('maintenance-backup','<p>Create a consistent SQLite backup without stopping the bot.</p>','Create backup',csrf,esc):'')+'</section><section class="card setup-card"><h2>Saved backups</h2>'+(files.length?files.map(f=>'<div class="setup-row"><div><strong>'+esc(f.automatic?'Automatic backup':'Manual backup')+'</strong><p>'+esc(date.format(f.created))+' UK · '+esc((f.size/1048576).toFixed(2))+' MB</p></div>'+(f.size<=128*1048576?'<a href="/backup-download?file='+encodeURIComponent(f.name)+'">Download</a>':'<span>Host download only</span>')+'</div>').join(''):'<p>No verified backup files listed.</p>')+'</section><section class="card setup-card"><h2>Settings export</h2><p>Download the current configuration as JSON for reference. Includes role/channel IDs and configured message text, not member application records or bot credentials.</p><a href="/settings-export">Download settings</a></section><details class="card setup-card tidy-details"'+(notice?' open':'')+'><summary><span>Recovery wizard<small>Validate a backup and follow offline recovery instructions</small></span></summary><p>For the host operator: <a href="https://github.com/watchfullforce-hash/TouchMacroAndroid/blob/escapers-updates/escapers/server-management/offline-restore.py">Offline recovery tool</a> · <a href="https://github.com/watchfullforce-hash/TouchMacroAndroid/blob/escapers-updates/escapers/host-recovery.md">Recovery instructions</a>. These are not executed from the website.</p><p>Step 1: select a backup and run a read-only SQLite quick check.</p>'+(maintenance&&files.length?maintenanceForm('maintenance-validate','<label>Backup<select name="file" required><option value="">Select backup</option>'+files.filter(f=>f.size<=128*1048576).map(f=>'<option value="'+esc(f.name)+'">'+esc(date.format(f.created))+' UK</option>').join('')+'</select></label>','Validate backup',csrf,esc):'<p>Backup validation unavailable.</p>')+(maintenance?.lastValidation?'<p role="status">Last validation: '+esc(maintenance.lastValidation.file)+' · '+(maintenance.lastValidation.ok?'Quick check passed':'Failed — do not restore')+'</p>':'')+'<p>Step 2: follow the offline recovery checklist.</p><p class="setup-danger">Do not replace the database while the bot is running. There is intentionally no one-click live restore.</p><ol><li>Download the desired backup and keep a copy of the current database.</li><li>Have the host operator stop the bot and its automatic supervisor.</li><li>Validate the backup with SQLite integrity_check, then restore it to the configured ESCAPERS_DATA location. Preserve the old database and its WAL/SHM files separately.</li><li>Restart the bot; confirm the Discord connection, settings, roles and Bingo data before resuming normal activity.</li></ol><p class="setup-note">Screenshots and external configuration files are separate. Restoring the SQLite database cannot reverse Discord messages, roles or other external actions.</p></details>';
 return page(theme+setupCss+cleanupCss+shell('backups',body));
}


const diagnosticNames={'discord-disconnected':'Discord disconnected','discord-recovered':'Discord recovered','discord-client-error':'Discord client error','wom-scheduler':'Wise Old Man scheduler error','report-scheduler':'Weekly report scheduler error','giveaway-scheduler':'Giveaway scheduler error','management-error':'Website management error','backup-error':'Database backup error','watchdog-restart':'Supervised restart requested'};
export function productionChecks({health,admin,inventory,maintenance,events,updates,owner=false,now=Date.now()}={}){
 const rows=[],add=(name,state,detail,path)=>rows.push({name,state,detail,path});
 const fresh=(d,age)=>Number.isFinite(d?.generated)&&d.generated<=now+30000&&now-d.generated<=age;
 add('Discord gateway',health?.state==='live'?'healthy':health?.state==='down'?'error':'unknown',health?.state==='live'?'Connected to Discord.':'Connection not verified.','/system-health');
 add('Bot data',fresh(admin,180000)?'healthy':'unknown',fresh(admin,180000)?'Recent database snapshot.':'Waiting for a recent snapshot.','/system-health');
 add('Discord inventory',fresh(inventory,720000)?'healthy':'unknown',fresh(inventory,720000)?'Recent role and channel inventory.':'Inventory missing or overdue.','/setup-assistant');
 const linked=!!admin?.events?.group_id,ok=Number.isFinite(events?.time)&&events.time<=now+30000&&now-events.time<=1200000&&!Object.values(events?.events||{}).some(x=>x?.unavailable===true);
 add('Wise Old Man',!admin?'unknown':!linked?'optional':ok?'healthy':'warning',!admin?'Configuration unavailable.':!linked?'No group configured.':ok?'Recent event snapshot.':'Event data overdue or unavailable.','/clan-events');
 if(owner){const latest=(maintenance?.backups||[]).find(f=>Number.isFinite(f.created));add('Database backups',!maintenance?'unknown':maintenance.lastError?'error':latest&&now-latest.created<=26*3600000?'healthy':'warning',!maintenance?'Backup service unavailable.':maintenance.lastError?'Last backup attempt failed.':latest?'Recent backup '+new Date(latest.created).toISOString():'No backups listed.','/backups');
 add('Automatic recovery','unknown',maintenance?.recovery?.enabled?'Watchdog exit enabled; host restart policy not verified.':'Discord reconnects automatically; host watchdog not enabled.','/system-health');
 for(const [name,status] of Object.entries(updates||{})){const state=String(status?.state||'');if(['failed','error','rollback','rolled-back'].includes(state))add(name+' update','error','Last update reported '+state+'.','/website-updates');else if(['available','update-available'].includes(state))add(name+' update','warning','Update available.','/website-updates')}
 }
 if(admin)for(const r of featureStatusRows(admin,owner,now).filter(r=>r.needsSetup))add(r.name,'warning','Enabled feature needs setup. '+r.detail,r.path);
 return rows;
}
export function readProductionData(guild,owner,health,maintenance,updates){
 function read(path){try{return JSON.parse(fs.readFileSync(path,'utf8'))}catch{return null}}
 const admin=read('/var/lib/escapers-clan-events/admin.json'),inventory=read('/var/lib/escapers-server-inventory/inventory.json'),events=read('/var/lib/escapers-clan-events/events.json');
 return productionChecks({health,admin:admin?.guild===guild?admin:null,inventory:inventory?.guild===guild?inventory:null,events,maintenance,updates,owner});
}
const prodCss='<style>.prod-list{margin:14px 0}.prod-healthy{color:#a3dfb7}.prod-error{color:#ffb4b4}.prod-warning{color:#ebca83}.prod-unknown,.prod-optional{color:var(--muted)}.prod-text{width:100%;min-height:160px;resize:vertical;background:#101114;color:var(--ink);border:1px solid var(--line);border-radius:8px;padding:12px;font:12px/1.5 monospace}.prod-staff{max-width:760px;margin:auto}.prod-staff form{display:grid;gap:12px}.prod-staff label{display:grid;gap:6px}.prod-staff input,.prod-staff select{width:100%;padding:12px;background:#101114;color:#eee;border:1px solid #555;border-radius:8px;font:inherit}.prod-staff section{margin:12px 0}</style>';
function productionRows(rows,esc){const labels={healthy:'Healthy',error:'Error',warning:'Action needed',unknown:'Not verified',optional:'Not configured'};return rows.map(r=>'<div class="setup-row"><div><strong>'+esc(r.name)+'</strong><p>'+esc(r.detail)+'</p><strong class="prod-'+r.state+'">'+labels[r.state]+'</strong></div><a href="'+r.path+'">Open</a></div>').join('')}
function productionPage({page,esc,guild,owner,health,maintenance,updates},alertsOnly){
 const rows=readProductionData(guild,owner,health,maintenance,updates),alerts=rows.filter(r=>['error','warning','unknown'].includes(r.state)),errors=owner?(maintenance?.diagnostics||[]).filter(x=>Object.hasOwn(diagnosticNames,x.code)&&Number.isFinite(x.last_seen)&&Math.abs(x.last_seen)<8.64e15&&Number.isSafeInteger(x.count)):[];
 const report=['ESCAPERS DIAGNOSTICS',new Date().toISOString(),'Website '+version,...rows.map(r=>r.name+': '+r.state+' — '+r.detail),...errors.map(e=>diagnosticNames[e.code]+': '+e.count+' occurrences, last '+new Date(e.last_seen).toISOString())].join('\n');
 const log=errors.map(e=>'<div class="setup-row"><div><strong>'+esc(diagnosticNames[e.code])+'</strong><p>'+esc(date.format(e.last_seen))+' UK</p></div><span>'+e.count+' occurrences</span></div>').join('');
 const body='<h1>'+(alertsOnly?'Notification centre':'Error centre')+'</h1><p>Current checks, not a guarantee that every Discord action works. Refresh to recheck.</p><section class="card prod-list"><h2>'+(alertsOnly?alerts.length+' items to review':'Service checks')+'</h2>'+((alertsOnly?alerts:rows).length?productionRows(alertsOnly?alerts:rows,esc):'<p>No problems detected.</p>')+'</section>'+(!alertsOnly?'<section class="card setup-card"><h2>Recorded errors and recovery events</h2>'+(log||'<p>No recorded events available. Historical events are owner only.</p>')+'</section><section class="card setup-card"><h2>Sanitized diagnostics</h2><textarea id="production-diagnostics" class="prod-text" readonly aria-label="Diagnostic report">'+esc(report)+'</textarea><button type="button" id="copy-production-diagnostics">Copy all diagnostics</button><p id="copy-production-result" role="status"></p></section>':'')+'<div class="setup-actions"><a href="/'+(alertsOnly?'notifications':'diagnostics')+'">Refresh checks</a><a href="/'+(alertsOnly?'diagnostics':'notifications')+'">'+(alertsOnly?'Error centre':'Notifications')+'</a></div>';
 return page(theme+setupCss+prodCss+shell(alertsOnly?'notifications':'diagnostics',body));
}
export function staffWorkspace({page,esc,csrf,notice,result}){
 if(!result?.ok||!result.data)return page('<h1>Staff workspace unavailable</h1><p>'+esc(result?.message||'Role verification unavailable.')+'</p><a href="/bingo">Return to Bingo</a>',403);
 const d=result.data,e=d.events||{},w=d.weekly||{},select=(name,label,values,value)=>'<label>'+label+'<select name="'+name+'">'+values.map(([v,t])=>'<option value="'+esc(v)+'"'+(String(v)===String(value)?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
 const state=v=>select('enabled','Status',[['0','Off'],['1','On']],v?'1':'0'),form=(action,content)=>'<form method="post" action="/staff-workspace">'+hiddenField('csrf',csrf,esc)+hiddenField('action',action,esc)+content+'<label>Type CONFIRM to apply<input name="confirm" required pattern="CONFIRM" autocomplete="off"></label><button type="submit">Save schedule</button></form>';
 const intervals=(Array.isArray(d.intervals)?d.intervals:[]).filter(x=>Number.isSafeInteger(x)&&x>0).map(x=>[String(x),x+' minutes']);
 const body='<div class="prod-staff"><h1>Staff workspace</h1><p>Manage linked event and weekly-report schedules only. Your current Discord role is checked every time.</p>'+noticeHtml(notice,esc)+'<section class="card"><h2>Clan events</h2><p>'+(e.linked?'Event feeds linked.':'Ask an administrator to link feeds first.')+'</p>'+form('staff-events-schedule',state(e.enabled)+select('minutes','Refresh interval',intervals,e.minutes))+'</section><section class="card"><h2>Weekly reports</h2><p>'+(w.linked?'Report channel linked.':'Ask an administrator to link a report channel.')+'</p>'+form('staff-report-schedule',state(w.enabled)+select('weekday','Day',days.map((name,i)=>[String(i),name]),w.weekday)+'<label>UK time<input type="time" name="time" value="'+esc(/^\d{2}:\d{2}$/.test(w.time||'')?w.time:'12:00')+'" required></label>')+'</section><a href="/bingo">Return to Bingo</a></div>';
 return page(theme+setupCss+prodCss+body);
}


const clanViewCss='<style>.clan-view-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:12px}.clan-view-grid .card{margin:0}.clan-view-grid strong{overflow-wrap:anywhere}.clan-view-note{font-size:.84rem;color:var(--muted)}.clan-view-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;padding:12px 0;border-top:1px solid var(--line);align-items:center}.clan-view-row p{margin:4px 0;font-size:.84rem}.clan-view-row a{white-space:nowrap;font-size:.82rem}.clan-view-bar{display:grid;gap:4px;margin:10px 0}.clan-view-bar progress{width:100%;height:10px}.clan-view-bar label{display:flex;justify-content:space-between;gap:8px;overflow-wrap:anywhere}.clan-view-bar label span:last-child{white-space:nowrap}.clan-view-toolbar{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0}.clan-view-toolbar a{min-height:42px}.clan-view-table{margin:14px 0}.clan-view-table h2{margin-top:0}.clan-view-table details summary{cursor:pointer;min-height:36px}.builder-preview{border:1px solid var(--line);border-left:5px solid #d5aa51;background:#15161a;padding:14px;border-radius:8px;min-width:0;overflow-wrap:anywhere;margin:12px 0}.builder-preview p{white-space:pre-wrap;margin:8px 0;color:var(--ink)}.builder-preview small{display:block;color:var(--muted);font-size:.78rem}.builder-preview strong{display:block}.rule-preview{border:1px dashed var(--line);border-radius:8px;padding:12px;margin:8px 0;white-space:pre-wrap;overflow-wrap:anywhere}.rule-preview strong{color:var(--gold)}@media(max-width:480px){.clan-view-row{grid-template-columns:minmax(0,1fr)}.clan-view-row a{justify-self:start}.clan-view-toolbar a{flex:1;text-align:center}}</style>';
const validTime=v=>Number.isFinite(v)&&Math.abs(v)<8.64e15;
const cleanNumber=v=>Number.isFinite(v)&&v>=0?v:null;
export function eventCalendarRows(d,wom,now=Date.now()){
 const rows=[],add=(title,type,time,path,status)=>{if(typeof title==='string'&&validTime(time))rows.push({title:title.slice(0,150),type,time,path,status})};
 const eventDataFresh=validTime(wom?.time)&&wom.time<=now+30000&&now-wom.time<=1200000&&wom.linked;
 if(eventDataFresh)for(const kind of ['sotw','botw']){
  const e=wom.events?.[kind];if(!e||e.unavailable||!validTime(e.starts)||!validTime(e.ends)||e.ends<=e.starts||e.ends<now)continue;
  const title=typeof e.title==='string'?e.title:kind.toUpperCase();
  if(e.starts>=now)add(title,'Competition starts',e.starts,'/clan-events','Upcoming');
  add(title,'Competition ends',e.ends,'/clan-events',e.starts<=now?'In progress':'Upcoming');
 }
 for(const e of list(d?.giveaways).filter(x=>x&&['open','posting'].includes(x.status)))add(String(e.prize??'Giveaway'),'Giveaway closes',e.ends,'/giveaways',e.ends<now?'Overdue':'Upcoming');
 if(d?.community&&!d.community.unavailable)for(const e of list(d.community.scheduled).filter(x=>x&&['queued','sending','uncertain'].includes(x.status)))add(String(e.title??'Announcement'),'Announcement',e.due,'/announcements',e.status==='uncertain'?'Check delivery':e.due<now?'Overdue':'Upcoming');
 return rows.sort((a,b)=>a.time-b.time).slice(0,80);
}
function calendarPage({page,esc,guild,result}){
 const d=readSnapshot('/var/lib/escapers-clan-events/admin.json',guild);
 let wom=null;try{wom=JSON.parse(fs.readFileSync('/var/lib/escapers-clan-events/events.json','utf8'))}catch{}
 const rows=eventCalendarRows(d,wom);
 if(result?.ok&&result.data?.enabled&&Array.isArray(result.data.items)){for(const e of result.data.items){if(e.status==='open'&&validTime(e.due)&&e.due>=Date.now())rows.push({title:String(e.title).slice(0,100),time:e.due,type:'Clan event',status:String(e.count)+' / '+String(e.capacity)+' reserved',path:'/event-signups'});}rows.sort((a,b)=>a.time-b.time);}
 const day=new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'Europe/London'});
 const clock=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/London'});
 const grouped=new Map();for(const row of rows){const key=day.format(row.time);if(!grouped.has(key))grouped.set(key,[]);grouped.get(key).push(row)}
 const body='<h1>Event calendar</h1><p>Upcoming competitions, giveaways and announcements in UK time. Manage each event through its original settings page.</p><div class="clan-view-toolbar"><a href="/event-signups">Clan event sign-ups</a><a href="/clan-events">SOTW / BOTW</a><a href="/announcements">Schedule a message</a><a href="/giveaways">Giveaways</a><a href="/bingo">Bingo boards</a></div>'+(!d?'<p class="clan-view-note">Clan snapshot unavailable or overdue; scheduled announcements and giveaways cannot be verified.</p>':'')+(!(validTime(wom?.time)&&wom.time<=Date.now()+30000&&Date.now()-wom.time<=1200000&&wom.linked)?'<p class="clan-view-note">Wise Old Man events unavailable, unlinked or overdue.</p>':'')+Array.from(grouped,([day,items])=>'<section class="card clan-view-table"><h2>'+esc(day)+'</h2>'+items.map(r=>'<div class="clan-view-row"><div><strong>'+esc(r.title)+'</strong><p>'+esc(clock.format(r.time))+' · '+esc(r.type)+' · '+esc(r.status)+'</p></div><a href="'+r.path+'">Manage</a></div>').join('')+'</section>').join('')+(!rows.length?'<section class="card"><p>No upcoming dated events found in the available snapshots.</p></section>':'')+'<p class="clan-view-note">Recurring announcements show their next saved occurrence only. Weekly reports and Bingo boards are managed separately; Use Clan event sign-ups for member reservations.</p>';
 return page(theme+clanViewCss+shell('event-calendar',body));
}
export function clanAnalytics(d){
 if(!d)return null;
 const c=d.community&&!d.community.unavailable?d.community:null;
 const applications=list(d.applications),counts={accepted:0,declined:0,pending:0,other:0};
 for(const row of applications){const key=['accepted','declined'].includes(row?.status)?row.status:['pending','processing'].includes(row?.status)?'pending':'other';counts[key]++}
 const growth=list(c?.joins).filter(r=>typeof r?.day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.day)&&cleanNumber(r.joins)!==null&&cleanNumber(r.leaves)!==null).sort((a,b)=>a.day.localeCompare(b.day)).slice(-30);
 const ranked=list(d.ranking).filter(r=>typeof r?.player==='string'&&cleanNumber(r.gp)!==null&&cleanNumber(r.drops)!==null).sort((a,b)=>b.gp-a.gp).slice(0,10);
 const activity=list(c?.levels).filter(r=>typeof r?.name==='string'&&cleanNumber(r.xp)!==null&&cleanNumber(r.messages)!==null).sort((a,b)=>b.xp-a.xp).slice(0,15);
 return {applications:counts,applicationSample:applications.length,pending:cleanNumber(d.pending),growth,ranked,activity,drops:cleanNumber(d.loot?.drops),gp:cleanNumber(d.loot?.gp),xp:cleanNumber(c?.totals?.xp),messages:cleanNumber(c?.totals?.messages),tracking:c?.config?.xp?.enabled===true};
}
function analyticsPage({page,esc,guild}){
 const d=readSnapshot('/var/lib/escapers-clan-events/admin.json',guild),a=clanAnalytics(d);
 if(!a)return page(theme+clanViewCss+shell('clan-analytics','<h1>Clan analytics</h1><p>Waiting for a fresh clan snapshot. No statistics are assumed.</p><a href="/system-health">Check system health</a>'));
 const fmt=v=>v===null?'Unavailable':number.format(v);
 const stats=[['Tracked drops',a.drops],['Recorded loot GP',a.gp],['Discord activity XP',a.xp],['Recorded chat messages',a.messages],['Pending applications',a.pending],['Recent applications shown',a.applicationSample]];
 const bars=(rows,name,value)=>{const max=Math.max(1,...rows.map(value));return rows.length?rows.map(r=>'<div class="clan-view-bar"><label><span>'+esc(name(r))+'</span><span>'+esc(fmt(value(r)))+'</span></label><progress aria-label="'+esc(name(r))+'" value="'+value(r)+'" max="'+max+'"></progress></div>').join(''):'<p>No recorded data available.</p>'};
 const growth=a.growth.length?a.growth.map(r=>'<div class="clan-view-row"><span>'+esc(r.day)+'</span><strong>+'+esc(fmt(r.joins))+' / −'+esc(fmt(r.leaves))+'</strong></div>').join(''):'<p>No growth data available.</p>';
 const body='<h1>Clan analytics</h1><p>Recorded activity and recruitment overview. Discord XP is not RuneScape XP; these figures cover only tracked activity.</p><div class="esc-metrics">'+stats.map(([k,v])=>metric(k,fmt(v),esc)).join('')+'</div><div class="clan-view-grid"><section class="card"><h2>Recorded loot value</h2>'+bars(a.ranked,r=>r.player,r=>r.gp)+'<a href="/loot-tracker">Loot tracker</a></section><section class="card"><h2>Discord activity XP</h2><p class="clan-view-note">'+(a.tracking?'XP tracking enabled.':'XP tracking disabled or unavailable.')+'</p>'+bars(a.activity,r=>r.name,r=>r.xp)+'<a href="/community-tools">XP settings</a></section><section class="card"><h2>Recent recruitment</h2><p>Latest '+a.applicationSample+' applications only; not lifetime totals.</p>'+Object.entries(a.applications).map(([k,v])=>'<div class="clan-view-row"><span>'+esc(k.charAt(0).toUpperCase()+k.slice(1))+'</span><strong>'+fmt(v)+'</strong></div>').join('')+'<a href="/recruitment">Recruitment</a></section><section class="card"><h2>Member growth</h2><p class="clan-view-note">Up to 30 recorded days (UTC). Missing days are not zero.</p><details open><summary>Joins and leaves</summary>'+growth+'</details><a href="/server-statistics">Server statistics</a></section></div><p class="clan-view-note">Absence from these rankings does not mean a member is inactive. In-game progression, inactivity, promotions and attendance require additional verified data.</p>';
 return page(theme+clanViewCss+shell('clan-analytics',body));
}


const cleanupCss='<style>.dash-section-head{display:flex;align-items:center;justify-content:space-between;gap:10px}.dash-section-head h2{margin:0}.dash-actions{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.dash-actions a{text-align:center;min-height:44px;display:grid;place-items:center;padding:10px 6px}.dash-attention{margin-top:16px}.dash-attention details{margin:12px 0}.dash-attention summary,.tidy-details>summary{cursor:pointer;padding:12px 0;font-weight:650;color:var(--gold)}.dash-workspace-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:14px}.dash-workspace-grid>a{display:flex;align-items:center;gap:10px;min-width:0;min-height:64px;background:var(--surface);border-color:var(--line);padding:12px}.dash-workspace-grid>a>span:nth-child(2){flex:1;min-width:0}.dash-workspace-grid strong,.dash-workspace-grid small{display:block;overflow-wrap:anywhere}.dash-workspace-grid small{margin-top:3px;font-weight:400;line-height:1.4}.dash-workspace-icon{width:32px;height:32px;display:grid;place-items:center;flex:none;border-radius:8px;background:#30281e;color:var(--gold)}.tidy-details{margin:10px 0}.tidy-details>summary{list-style:none;display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:44px;padding:3px 0}.tidy-details>summary::-webkit-details-marker{display:none}.tidy-details>summary:after{content:"+";font-size:1.1rem;color:var(--muted);flex:none}.tidy-details[open]>summary:after{content:"−"}.tidy-details[open]>summary{border-bottom:1px solid var(--line);margin-bottom:12px;padding-bottom:10px}.tidy-details>summary>span:first-child{flex:1;min-width:0}.tidy-details>summary small{display:block;margin-top:3px;font-weight:400}.tidy-state{font-size:.77rem;font-weight:650;color:var(--muted);white-space:nowrap}.tidy-state.on{color:#a3dfb7}.tidy-state.review{color:#e1bb75}.tidy-profile-list{display:grid;gap:8px}.tidy-profile-list .card{margin:0}.tidy-profile-list .profile-note{font-size:.78rem}.tidy-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:10px 0}.tidy-toolbar label{display:flex;align-items:center;gap:8px}.tidy-subsection{padding:12px 0;border-top:1px solid var(--line)}.tidy-subsection h3{margin:0 0 8px}.tidy-issue-list{margin:8px 0}.tidy-filter-empty{font-size:.85rem;color:var(--muted)}@media(max-width:600px){.dash-actions{grid-template-columns:repeat(2,minmax(0,1fr))}.dash-workspace-grid{grid-template-columns:1fr}.dash-workspace-grid>a{min-height:56px}.tidy-details>summary{gap:6px}.tidy-toolbar label{flex-wrap:wrap}.tidy-state{white-space:normal;text-align:right}.tidy-profile-list .profile-card{padding:12px}}</style>';

const profileCss='<style>.profile-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:12px}.profile-grid .card{margin:0}.profile-form{display:grid;gap:12px}.profile-form label{display:grid;gap:5px}.profile-form input,.profile-form select{width:100%;background:#101114;color:#eee;border:1px solid #555;border-radius:8px;padding:11px;font:inherit}.profile-form button{min-height:44px}.profile-status{font-size:.85rem;font-weight:700;color:#e1bb75}.profile-note{font-size:.82rem;color:var(--muted)}.profile-row{padding:14px 0;border-top:1px solid var(--line);overflow-wrap:anywhere}.profile-row details{margin-top:10px}.profile-row summary{cursor:pointer;color:#e1bb75;padding:8px}.profile-search{display:flex;gap:8px;flex-wrap:wrap;align-items:end}.profile-search input{max-width:260px;padding:10px;background:#111;color:#eee;border:1px solid #555;border-radius:8px}.profile-search label{display:grid;gap:5px}.profile-actions{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.profile-card{margin:12px 0}.profile-card progress{width:100%}</style>';
function profileForm(action,body,label,csrf,esc,path='/member-profiles'){return '<form class="profile-form" method="post" action="'+path+'">'+hiddenField('action',action,esc)+hiddenField('csrf',csrf,esc)+body+'<label>Type CONFIRM to continue<input name="confirm" required pattern="CONFIRM" autocomplete="off"></label><button type="submit">'+label+'</button></form>'}
function profileFacts(r,cfg,tracking,esc){
 if(!r)return '<p>No username linked.</p>';
 const status=r.status==='approved'?'Staff-approved':'Awaiting staff approval';
 const when=Number.isFinite(r.last)&&Math.abs(r.last)<8.64e15?date.format(r.last)+' UK':'No recorded XP activity';
 const activity={disabled:'Review disabled',unknown:'Insufficient tracked activity',review:'Review suggested — no recent recorded Discord XP',recent:'Recent recorded Discord XP'}[r.review]||'Unavailable';
 const xp=Number.isSafeInteger(r.xp)&&r.xp>=0?number.format(r.xp):'Unavailable';
 const age=Number.isSafeInteger(r.age)&&r.age>=0?r.age+' days':'Not approved';
 const checks=[['Staff-approved link',r.status==='approved'],['At least '+cfg.approvalDays+' days since approval',Number.isSafeInteger(r.age)&&r.age>=cfg.approvalDays],['At least '+number.format(cfg.xp)+' recorded Discord XP',Number.isSafeInteger(r.xp)&&r.xp>=cfg.xp]];
 const count=checks.filter(x=>x[1]).length;
 return '<h2>'+esc(r.rsn)+'</h2><p class="profile-status">'+status+'</p><div class="esc-metrics">'+metric('Recorded Discord XP',xp,esc)+metric('Time since approval',age,esc)+'</div><p>Last XP earned: '+esc(when)+'</p><p>'+esc(activity)+'</p>'+(!tracking?'<p class="profile-note">Discord XP tracking is currently disabled or unavailable.</p>':'')+(cfg.promotion?'<h3>Promotion review</h3>'+checks.map(([label,ok])=>'<p>'+ (ok?'✓ ':'○ ')+esc(label)+'</p>').join('')+'<progress max="3" value="'+count+'" aria-label="Promotion review progress"></progress><p>'+count+' of 3 requirements · '+(r.eligible?'Ready for staff review':'Not yet ready')+'</p>':'')+'<p class="profile-note">Staff approval is not verification of RuneScape account ownership. Recorded Discord XP is not in-game XP. No ranks are changed automatically.</p>';
}
export function myProfilePage({page,esc,csrf,notice,result}){
 const d=result?.ok?result.data:null;
 if(!d)return page('<h1>My clan profile</h1><p>'+esc(result?.message||'Profile service unavailable.')+'</p><a href="/bingo">Return to Bingo</a>',403);
 const body='<h1>My clan profile</h1><p>Link your own RuneScape username to your signed-in Discord account. Staff can review the link; you can remove it at any time while you are a server member.</p>'+noticeHtml(notice,esc)+'<section class="card profile-card">'+profileFacts(d.profile,d.config,d.tracking,esc)+'</section><section class="card profile-card"><h2>'+(d.profile?'Change username':'Link username')+'</h2>'+(d.access?profileForm('profile-claim','<label>RuneScape name<input name="rsn" maxlength="12" required autocomplete="off" value="'+esc(d.profile?.rsn||'')+'"></label><p class="profile-note">Changing the name requires fresh staff approval.</p>','Submit username',csrf,esc,'/my-profile'):'<p>Profiles are disabled or your required clan role is missing.</p>')+(d.profile?'<details><summary>Remove my username link</summary>'+profileForm('profile-unlink','<p>Removes the link and approval, not existing Discord activity records.</p>','Remove link',csrf,esc,'/my-profile')+'</details>':'')+'</section><a href="/bingo">Return to Bingo</a>';
 return page(theme+setupCss+profileCss+body);
}
export function memberProfilesPage({page,esc,guild,owner,csrf,notice,result}){
 const d=result?.ok?result.data:null;
 if(!d)return page(theme+profileCss+shell('member-profiles','<h1>Member profiles</h1><p>'+esc(result?.message||'Profile service unavailable. Update the bot and refresh.')+'</p>'),503);
 const cfg=d.config,inv=readSnapshot('/var/lib/escapers-server-inventory/inventory.json',guild,Date.now(),720000);
 const roles=(inv?.roles||[]).filter(r=>validId(r.id)&&r.id!==guild&&!r.managed).map(r=>[r.id,r.name]);
 const options=(xs,v)=>xs.map(([id,name])=>'<option value="'+esc(id)+'"'+(String(id)===String(v)?' selected':'')+'>'+esc(name)+'</option>').join('');
 const toggle=(name,label,value)=>'<label>'+label+'<select name="'+name+'">'+options([['0','Off'],['1','On']],value?'1':'0')+'</select></label>';
 const integer=(name,label,v,min,max)=>'<label>'+label+'<input name="'+name+'" type="number" required min="'+min+'" max="'+max+'" value="'+esc(v)+'"></label>';
 const roleChoices=[['','Choose clan member role'],...roles,...(cfg.role&&!roles.some(([id])=>id===cfg.role)?[[cfg.role,'Current role — verify or reselect']]:[])];
 const settings=owner?'<details class="card profile-card tidy-details"'+(!cfg.enabled||notice?' open':'')+'><summary><span>Profile settings<small>Clan role, activity and promotion requirements</small></span><span class="tidy-state '+(cfg.enabled?'on':'')+'">'+(cfg.enabled?'On':'Off')+'</span></summary>'+(!inv?'<p>Role inventory unavailable. Refresh before saving settings.</p>':profileForm('profile-config',toggle('enabled','Member profiles',cfg.enabled)+'<label>Required clan role<select name="role">'+options(roleChoices,cfg.role)+'</select></label>'+'<div class="tidy-subsection"><h3>Activity review</h3>'+toggle('activity','Recorded activity review',cfg.activity)+'<div data-profile-options="activity">'+integer('inactiveDays','Days without recorded XP before review',cfg.inactiveDays,7,90)+'</div></div><div class="tidy-subsection"><h3>Promotion requirements</h3>'+toggle('promotion','Promotion review checklist',cfg.promotion)+'<div data-profile-options="promotion">'+integer('approvalDays','Days since staff approval',cfg.approvalDays,1,365)+integer('xp','Lifetime recorded Discord XP required',cfg.xp,0,1000000)+'</div></div>'+'<p class="profile-note">These settings only suggest review. No automatic promotions, bans or role changes.</p>','Save profile settings',csrf,esc))+'</details>':'';
 const names=new Map((inv?.members||[]).filter(m=>validId(m.id)).map(m=>[m.id,m.display||m.name]));
 const rows=(d.rows||[]).map(r=>'<details class="card profile-card tidy-details" data-profile-row data-profile-state="'+(r.status==='claimed'?'claimed':r.status==='approved'?'approved':'unknown')+'" data-profile-review="'+(r.review==='review'?'yes':'no')+'" data-profile-ready="'+(r.eligible?'yes':'no')+'"><summary><span>'+esc(r.rsn)+'<small>'+esc(names.get(r.user)||'Discord ID '+r.user)+'</small></span><span class="tidy-state '+(r.status==='claimed'?'review':'on')+'">'+(r.status==='claimed'?'Awaiting approval':r.eligible?'Promotion review':r.review==='review'?'Activity review':'Approved')+'</span></summary><p class="profile-note">Discord ID: '+esc(r.user)+'</p>'+profileFacts(r,cfg,d.tracking,esc)+'<details><summary>Review username link</summary>'+profileForm('profile-review',hiddenField('member',r.user,esc)+hiddenField('claimed',r.claimed,esc)+'<label>Review decision<select name="decision">'+(r.status==='claimed'?'<option value="approve">Approve claimed name</option>':'')+'<option value="remove">Remove link</option></select></label>','Apply review',csrf,esc)+'</details></details>').join('');
 const href=n=>'/member-profiles?page='+n+'&q='+encodeURIComponent(d.q||'');
 const body='<h1>Member profiles</h1><p>Approve username links and review activity or promotion requirements. Select a member to see details. Staff approval does not prove in-game ownership.</p>'+noticeHtml(notice,esc)+'<div class="profile-actions"><a href="/my-profile">Member profile link</a><a href="/osrs-activity">OSRS activity</a><a href="/clan-analytics">Clan analytics</a><a href="/recruitment">Recruitment</a></div>'+settings+'<section class="card profile-card"><h2>Username directory</h2><p>'+esc(d.total)+' matching saved profiles. These are not a complete current clan roster.</p><form class="profile-search" method="get" action="/member-profiles"><label>Search RuneScape name or Discord ID<input name="q" maxlength="50" value="'+esc(d.q||'')+'"></label><button type="submit">Search</button><a href="/member-profiles">Clear</a></form><div class="tidy-toolbar" id="profile-filter-toolbar" hidden><label>Show on this page<select id="profile-list-filter"><option value="all">All profiles</option><option value="claimed">Awaiting approval</option><option value="approved">Approved</option><option value="review">Activity review</option><option value="ready">Promotion review</option></select></label></div></section><div class="tidy-profile-list">'+(rows||'<p>No matching profiles.</p>')+'<p id="profile-filter-empty" class="tidy-filter-empty" hidden>No profiles match this filter on this page. Try the next page or change the search.</p></div><div class="profile-actions">'+(d.page>1?'<a href="'+esc(href(d.page-1))+'">Previous</a>':'')+(d.page*15<d.total?'<a href="'+esc(href(d.page+1))+'">Next</a>':'')+'</div>';
 return page(theme+setupCss+profileCss+cleanupCss+shell('member-profiles',body));
}



const osrsActivityCss='<style>.oa-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.oa-head h1{margin-bottom:4px}.oa-fresh{font-size:.79rem;color:var(--muted);margin:4px 0 12px}.oa-status-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;margin:14px 0}.oa-status-grid>a{display:block;min-width:0;background:var(--surface);border:1px solid var(--line);padding:12px;text-align:left;border-radius:10px;overflow-wrap:anywhere}.oa-status-grid>a[aria-current=true]{border-color:var(--gold);box-shadow:inset 0 0 0 1px var(--gold)}.oa-status-grid small,.oa-status-grid strong{display:block}.oa-status-grid strong{font-size:1.45rem;line-height:1.25;color:var(--ink)}.oa-status-grid small{font-size:.76rem;margin-top:4px;color:var(--muted)}.oa-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px;background:#a5a5ad}.oa-dot.active{background:#65ce8b}.oa-dot.low{background:#e1bb75}.oa-dot.review{background:#ef9292}.oa-dot.away{background:#92b9e5}.oa-periods,.oa-links,.oa-presets{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0}.oa-periods a,.oa-links a,.oa-presets button{min-height:42px;font-size:.83rem;padding:9px 12px}.oa-periods a[aria-current=true]{border-color:var(--gold);background:#30281e;color:var(--gold)}.oa-search{display:flex;flex-wrap:wrap;align-items:end;gap:8px}.oa-search label{flex:1 1 160px;display:grid;gap:5px}.oa-search input,.oa-search select{width:100%;min-width:0;font-size:16px}.oa-search button{min-height:42px}.oa-row{margin:7px 0!important;padding:12px!important}.oa-row>summary{flex-wrap:wrap}.oa-row>summary:after{align-self:center}.oa-player{flex:1 1 130px!important;min-width:0;overflow-wrap:anywhere}.oa-player strong{display:block;font-size:1rem}.oa-player small{font-size:.76rem}.oa-player-stats{display:flex;flex:1 1 175px;gap:12px;justify-content:flex-end;min-width:0}.oa-player-stats span{min-width:0;text-align:right;font-variant-numeric:tabular-nums}.oa-player-stats strong{display:block;color:var(--ink);font-size:.92rem;overflow-wrap:anywhere}.oa-player-stats small{font-size:.69rem}.oa-state{font-size:.76rem;white-space:normal;font-weight:650}.oa-row .oa-details-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}.oa-details-grid>div{border:1px solid var(--line);border-radius:8px;padding:10px;overflow-wrap:anywhere}.oa-details-grid small{display:block;color:var(--muted);font-size:.75rem}.oa-details-grid strong{font-size:.87rem}.oa-presets button{background:var(--surface);color:var(--ink);border:1px solid var(--line)}.oa-presets button[aria-pressed=true]{border-color:var(--gold);color:var(--gold)}.oa-note{font-size:.8rem;color:var(--muted)}.oa-review-note{padding:12px;border-left:3px solid var(--gold);background:#252117;border-radius:7px;margin:10px 0}.oa-thresholds{display:grid;gap:10px}.oa-pagination{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:12px 0}@media(max-width:700px){.oa-status-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.oa-status-grid>a:last-child{grid-column:1/-1}.oa-player-stats{justify-content:flex-start;flex-basis:100%;order:3}.oa-player-stats span{text-align:left}.oa-row>summary:after{order:2}.oa-search button{flex:1}.oa-periods a{flex:1;text-align:center}.oa-status-grid>a{min-height:65px}}@media(max-width:350px){.oa-row .oa-details-grid{grid-template-columns:1fr}}</style>';
export function osrsActivityPage({page,esc,owner,csrf,notice,result}){
 const d=result?.ok?result.data:null;
 if(!d)return page(theme+shell('osrs-activity','<h1>OSRS Player Activity (WOM)</h1><p>'+esc(result?.message||'Update the bot and refresh this page.')+'</p><a href="/osrs-activity">Try again</a>'),503);
 const cfg=d.config,labels={active:'Recent progression',low:'Low activity',review:'Inactivity review',unknown:'Unknown / stale',away:'Authorised absence'};
 const explanations={active:'Recent recorded change',low:'Check in with player',review:'Review before action',unknown:'Insufficient fresh data',away:'Approved break'};
 const input=(n,label,v,min,max)=>'<label>'+label+'<input type="number" name="'+n+'" min="'+min+'" max="'+max+'" required value="'+esc(v)+'"></label>';
 const opts=(items,v)=>items.map(([k,l])=>'<option value="'+esc(k)+'"'+(String(k)===String(v)?' selected':'')+'>'+esc(l)+'</option>').join('');
 const select=(n,l,items,v)=>'<label>'+l+'<select name="'+n+'">'+opts(items,v)+'</select></label>';
 const period=['7','14','30'].includes(d.period)?d.period:'30',filter=Object.hasOwn(labels,d.filter)?d.filter:'all',q=String(d.q||'').slice(0,60),current=Number.isSafeInteger(d.page)&&d.page>0?d.page:1;
 const selected=Number.isSafeInteger(d.selected)&&d.selected>0?d.selected:null;
 const url=(changes={})=>'/osrs-activity?'+new URLSearchParams({period,filter,q,page:String(current),...(selected?{player:String(selected)}:{}),...changes}).toString();
 const returnFields=hiddenField('returnActivity',url().split('?')[1],esc);
 const settings=owner?'<details class="card tidy-details"'+(!cfg.enabled?' open':'')+'><summary><span>Tracker settings<small>Enable tracking and choose when staff should review a player.</small></span><span class="tidy-state '+(cfg.enabled?'on':'')+'">'+(cfg.enabled?'On':'Off')+'</span></summary>'+profileForm('profile-osrs-config',returnFields+select('enabled','Track OSRS progression',[['0','Off'],['1','On']],cfg.enabled?'1':'0')+'<div class="oa-thresholds" data-osrs-thresholds>'+input('warning','Low activity after (days)',cfg.warning,3,60)+input('inactive','Inactivity review after (days)',cfg.inactive,4,90)+'<p data-osrs-threshold-message class="oa-note" role="status">Inactivity must exceed the low activity threshold.</p></div><p class="profile-note">These are review suggestions. No automatic kicks or rank changes.</p>','Save tracker settings',csrf,esc,'/manage')+'</details>':'';
 const fmt=n=>Number.isSafeInteger(n)&&n>=0?number.format(n):'Unavailable',stamp=n=>Number.isSafeInteger(n)&&n>0&&n<=8.64e15?date.format(n)+' UK':'Unknown';
 const age=n=>Number.isSafeInteger(n)&&n>0&&n<=Date.now()+30000?Math.max(0,Math.floor((Date.now()-n)/86400000)):null;
 const last=n=>{const a=age(n);return a===null?'Last progress unknown':a===0?'Progress within 24h':a===1?'Progress 1 day ago':'Progress '+a+' days ago'};
 const fact=(l,v)=>'<div><small>'+l+'</small><strong>'+esc(v)+'</strong></div>';
 const rows=(d.rows||[]).map(r=>{
  const state=Object.hasOwn(labels,r.state)?r.state:'unknown',id=Number(r.id),base=returnFields+hiddenField('group',d.group,esc)+hiddenField('player',id,esc);
  const absence='<details class="oa-absence"><summary>'+(r.absence?'Change or end authorised absence':'Record holiday / break')+'</summary><p class="oa-note">Choose a duration from today, or enter a custom number of days. Existing absence dates will be replaced only when you save.</p>'+profileForm('profile-osrs-absence',base+input('days','Absence duration (days)',14,1,90)+'<div class="oa-presets" data-osrs-presets hidden>'+[7,14,30,60,90].map(n=>'<button type="button" data-days="'+n+'" aria-pressed="'+(n===14)+'">'+n+' days</button>').join('')+'</div>','Save authorised absence',csrf,esc,'/manage')+(r.absence?profileForm('profile-osrs-absence',base+hiddenField('days','0',esc)+'<p>End the current absence early.</p>','End absence',csrf,esc,'/manage'):'')+'</details>';
  return '<details class="card tidy-details oa-row"'+(selected===id?' open':'')+'><summary><span class="oa-player"><strong>'+esc(r.name)+'</strong><small>'+esc(last(r.changed))+'</small><span class="oa-state"><span class="oa-dot '+state+'"></span>'+esc(labels[state])+'</span></span><span class="oa-player-stats"><span><strong>'+esc(fmt(r.xp))+'</strong><small>XP gained</small></span><span><strong>'+esc(fmt(r.kc))+'</strong><small>Boss KC gained</small></span></span></summary><div class="oa-details-grid">'+fact('WOM clan rank',r.role||'WOM member')+fact('Profile link',r.linked?'Staff-approved RSN match':'Not matched')+fact('Last progression',stamp(r.changed))+fact('Last WOM update',stamp(r.updated))+fact('Gains from',stamp(r.start))+fact('Gains to',stamp(r.end))+'</div>'+(r.absence?'<p>Authorised absence until '+esc(stamp(r.absence))+'</p>':'')+(state==='unknown'?'<p class="oa-note">Check the player’s hiscores freshness before making a decision.</p>':'')+'<div class="oa-links">'+(!selected?'<a href="'+esc(url({player:String(id),filter:'all',q:'',page:'1'}))+'">Check this player</a>':'')+'<a href="https://wiseoldman.net/players/'+encodeURIComponent(r.name)+'">View on Wise Old Man</a><a href="/member-profiles?q='+encodeURIComponent(r.name)+'">Find clan profile</a></div>'+absence+'</details>';
 }).join('');
 const available=cfg.enabled&&d.group&&!d.error&&d.checked;
 const info=!cfg.enabled?'<section class="card"><h2>Activity tracking is switched off</h2><p>'+(owner?'Open Tracker settings below, switch it on and save.':'Ask the server owner to enable the tracker.')+'</p><p>No WOM players are loaded while tracking is off.</p></section>':!d.group?'<section class="card"><h2>Link Wise Old Man first</h2><p>Use Discord /admin → Wise Old Man Setup to link your group.</p><a href="/clan-events">Open clan event settings</a></section>':d.error?'<section class="card"><p role="status">'+esc(d.error)+'</p><a href="'+esc(url())+'">Try again</a></section>':'';
 const stats='<div class="oa-status-grid" aria-label="Filter by activity status">'+['review','low','unknown','active','away'].map(k=>'<a href="'+esc(url({filter:filter===k?'all':k,page:'1'}))+'"'+(filter===k?' aria-current="true"':'')+'><strong>'+esc(fmt(d.counts[k]))+'</strong><small><span class="oa-dot '+k+'"></span>'+labels[k]+'</small><small>'+explanations[k]+'</small></a>').join('')+'</div>';
 const periods='<div class="oa-periods" aria-label="Recorded gains period">'+[['7','7 days'],['14','14 days'],['30','WOM month']].map(([v,l])=>'<a href="'+esc(url({period:v,page:'1'}))+'"'+(period===v?' aria-current="true"':'')+'>'+l+'</a>').join('')+'</div>';
 const roster=Array.isArray(d.roster)?d.roster:[],playerOptions=roster.filter(r=>Number.isSafeInteger(r.id)&&r.id>0&&typeof r.name==='string');
 const picker='<section class="card oa-picker"><h2>Check a clan player</h2><p class="oa-note">Choose a player from the linked WOM clan, then select Check player. No Discord profile link is required.</p>'+(playerOptions.length?'<form class="oa-search" method="get" action="/osrs-activity">'+hiddenField('period',period,esc)+'<label>Find player by name<input type="search" id="oa-player-search" placeholder="Type a RuneScape name" maxlength="60" hidden></label><label>Clan player<select name="player" id="oa-player-select" required><option value="">Select a player…</option>'+opts(playerOptions.map(r=>[r.id,r.name]),selected)+'</select></label><button type="submit">Check player</button></form><p id="oa-picker-count" class="oa-note" role="status">'+playerOptions.length+' players available</p>'+(d.total>playerOptions.length?'<p class="oa-note">The first '+playerOptions.length+' names are listed here. Use the full clan search below for other players.</p>':''):'<p class="oa-note">Use the clan search below to find players. Update the bot if the roster picker is missing.</p>')+(selected?'<a href="'+esc(url({player:'',filter:'all',q:'',page:'1'}))+'">Back to all clan players</a>':'')+'</section>';
 const search='<section class="card"><h2>Browse clan activity</h2>'+periods+'<form class="oa-search" method="get" action="/osrs-activity">'+hiddenField('period',period,esc)+'<label>Search RSN<input name="q" type="search" maxlength="60" value="'+esc(q)+'" placeholder="Player name"></label>'+select('filter','Activity status',[['all','All members'],...Object.entries(labels)],filter)+'<button type="submit">Search</button><a href="'+esc(url({filter:'all',q:'',page:'1'}))+'">Clear</a></form><p class="oa-note">'+esc(d.matched)+' matching members · select a player to see more or record an absence.</p></section>';
 const content='<div class="oa-head"><h1>OSRS Player Activity (WOM)</h1>'+(available?'<a href="'+esc(url())+'">Refresh view</a>':'')+'</div><p>See who has recorded in-game progression and who may need a check-in.</p>'+noticeHtml(notice,esc)+info+(available?'<p class="oa-fresh"><strong>'+esc(d.groupName)+'</strong> · '+esc(d.total)+' WOM members · roster fetched '+esc(stamp(d.checked))+'</p><div class="oa-links"><a href="https://wiseoldman.net/groups/'+encodeURIComponent(d.group)+'">WOM group</a><a href="/member-profiles">Member profiles</a></div>' +picker+(selected?'<section class="card"><h2>Player activity report</h2>'+periods+'<p class="oa-note">Showing only the selected player. Change the gains period above.</p></section>':stats+'<p class="oa-review-note">Select a status above to filter the full group. Review suggestions use '+esc(cfg.warning)+' and '+esc(cfg.inactive)+' days without recorded progression; unknown data is not inactivity.</p>'+search)+(!d.gainsAvailable?'<p role="status">Gains unavailable from WOM. Activity categories use roster timestamps only.</p>':'')+rows+(!d.rows.length?'<p>'+(selected?'This player is no longer in the linked WOM roster, or could not be found.':'No matching members on this page.')+' <a href="'+esc(url({player:'',filter:'all',q:'',page:'1'}))+'">Show all members</a></p>':'')+(selected?'':'<div class="oa-pagination">'+(current>1?'<a href="'+esc(url({page:String(current-1)}))+'">Previous</a>':'')+'<span>Page '+current+' of '+Math.max(1,Math.ceil(d.matched/20))+'</span>'+(current*20<d.matched?'<a href="'+esc(url({page:String(current+1)}))+'">Next</a>':'')+'</div>'):'')+settings+'<details class="card tidy-details"><summary>How activity is measured</summary><p class="profile-note">WOM records progression, not login times or time played. Players not updated in 7 days or without reliable timestamps are unknown, not inactive. Boss KC is summed only across recognised boss metrics with non-negative comparable snapshots; it can undercount newly ranked bosses. A matched username is not proof of account ownership or current Discord membership. Group data is fetched on demand, cached for 15 minutes; failed requests retry after 5 minutes. Refresh view respects that cache. No automatic Discord alerts or membership actions.</p></details>';
 return page(theme+setupCss+profileCss+cleanupCss+osrsActivityCss+shell('osrs-activity',content));
}


const clanExtraCss='<style>.clan-extra-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:16px;margin:16px 0}.clan-extra-grid>.card{margin:0;min-width:0;display:flex;flex-direction:column;gap:9px}.clan-extra-grid>.card h2{margin:0;font-size:1.04rem;overflow-wrap:anywhere}.clan-extra-grid>.card p{margin:0;overflow-wrap:anywhere;white-space:pre-wrap}.clan-extra-meta{font-size:.81rem;color:var(--muted)}.clan-extra-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:auto;padding-top:12px}.clan-extra-actions form{margin:0!important;display:flex;gap:6px;align-items:center;flex-wrap:wrap}.clan-extra-actions button,.clan-extra-actions a{margin:0;min-height:38px}.clan-extra-form{display:grid;gap:12px;margin-top:12px}.clan-extra-form label{display:grid;gap:5px;color:var(--muted);font-size:.84rem}.clan-extra-form input,.clan-extra-form textarea{box-sizing:border-box;width:100%;max-width:100%;min-width:0}.clan-extra-form button{justify-self:start}.clan-extra-form textarea{min-height:82px}.clan-extra-status{color:var(--gold);font-weight:700;font-size:.8rem}.clan-extra-grid>.card:focus-within{border-color:var(--gold)}@media(hover:hover) and (pointer:fine){.clan-extra-grid>.card{transition:transform 160ms ease,border-color 160ms ease,box-shadow 160ms ease}.clan-extra-grid>.card:hover{transform:translateY(-4px);border-color:var(--gold);box-shadow:0 12px 28px #0006}}@media(prefers-reduced-motion:reduce){.clan-extra-grid>.card,.clan-extra-grid>.card:hover{transition:none;transform:none}}.clan-extra-grid progress{height:12px;width:100%;accent-color:var(--gold)}.clan-extra-grid>a.card{text-decoration:none;color:var(--ink)}.clan-extra-grid>a.card small{color:var(--muted);letter-spacing:0}.clan-extra-nav{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.clan-extra-nav a{text-decoration:none}</style>';
export function clanExtraPage({page,esc,csrf,notice,result,kind,admin=false,viewer='',split}){
 const entry=clanExtraFeatures.find(x=>x[0]===kind);
 if(!entry)return page('Unknown feature.',404);
 const [,path,title,,description]=entry,d=result?.ok?result.data:null;
 const href='/'+path;
 const hidden=(n,v)=>'<input type="hidden" name="'+esc(n)+'" value="'+esc(v)+'">';
 const form=(action,fields,label,klass='')=>'<form method="post" action="'+href+'" class="'+klass+'">'+hidden('csrf',csrf)+hidden('action',action)+fields+'<button type="submit">'+esc(label)+'</button></form>';
 const text=(n,label,max,area=false)=>'<label>'+esc(label)+(area?'<textarea name="'+n+'" maxlength="'+max+'" required></textarea>':'<input name="'+n+'" maxlength="'+max+'" required>')+'</label>';
 const num=(n,label,min,max,value)=>'<label>'+esc(label)+'<input name="'+n+'" type="number" inputmode="numeric" min="'+min+'" max="'+max+'" step="1" required value="'+esc(value)+'"></label>';
 const utc=n=>Number.isFinite(n)&&n>0?new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(n)+' UK':'';
 const fmt=n=>Number.isFinite(n)?new Intl.NumberFormat('en-GB').format(n):'Unavailable';
 const top='<h1>'+esc(title)+'</h1><p>'+esc(description)+'</p><div class="clan-extra-nav">'+(admin&&kind!=='memberhome'?'<a href="/member-dashboard">Member dashboard</a>':'')+(admin?'<a href="/feature-status">Feature library</a>':'')+(kind==='signups'&&admin?'<a href="/event-calendar">Event calendar</a>':'')+'</div>'+noticeHtml(notice,esc);
 const finish=(body,status=200)=>{
  const content=top+'<div data-member-tool="'+esc(kind)+'" data-owner="'+esc(viewer)+'"'+(!d?.enabled?' data-paused':'')+'>'+body+'</div><script src="/member-tools.js" defer></script>';
  return page(theme+clanExtraCss+'<style>[data-member-tool] output,[data-challenge]{display:block;white-space:pre-line;color:var(--gold);font-weight:600;margin:14px 0;line-height:1.8}[data-member-tool] article[hidden]{display:none}[data-member-tool] form label{min-width:0}[data-member-tool] :is(input,select,textarea){box-sizing:border-box;width:100%;max-width:100%;min-height:42px;background:#111318;color:var(--ink);border:1px solid #494954;border-radius:9px;padding:10px;font:inherit}[data-member-tool] button{min-height:42px;margin:4px 4px 4px 0;cursor:pointer}[data-member-tool] button[aria-pressed=true],[data-member-tool] .clan-extra-form>button{background:var(--gold);color:#21190b}[data-member-tool] button:disabled{opacity:.55;cursor:default}[data-member-tool] :is(article,output){overflow-wrap:anywhere}[data-member-tool] details summary{cursor:pointer}[data-member-tool] label{display:block;margin-block:8px}[data-member-tool] [data-rounds] div{border-bottom:1px solid var(--line);padding:6px 0}</style>'+(admin?shell(path,content):content),status)
 };
 if(!d)return finish('<section class="card"><p>'+esc(result?.message||'Bot service unavailable. Update all components and refresh.')+'</p></section>',503);
 if(!d.enabled)return finish('<section class="card"><h2>Feature paused</h2><p>Saved data is retained. '+(admin?'Enable this tool using its switch in the Feature library.':'Ask a clan administrator if you would like this tool enabled.')+'</p></section>');
 if(kind==='splits'){
  const x=split?.split;
  return finish('<section class="card"><h2>Calculate loot split</h2>'+form('clan-split',num('total','Total loot value (GP)',0,999999999999999,x?.total??0)+num('cost','Shared costs (GP)',0,999999999999999,x?.cost??0)+num('players','Players sharing',1,100,x?.players??2),'Calculate split','clan-extra-form')+(x?'<div class="clan-extra-grid"><section class="card"><h2>'+fmt(x.each)+' GP</h2><p>Each player receives</p></section><section class="card"><h2>'+fmt(x.net)+' GP</h2><p>Net loot · '+fmt(x.remainder)+' GP remaining after equal whole-GP shares.</p></section></div>':'')+'<p class="clan-extra-meta">Manually enter the agreed loot value and costs. No transfers or trades are performed.</p></section><section class="card" data-ledger data-count="'+esc(x?.players||0)+'" data-gp="'+esc(x?.each||0)+'"><h2>Payments</h2><p>Saved only in this browser for your Discord account. Select a player to mark their share paid or undo it.</p>'+(x?'<label>Drop<input data-drop maxlength="100"></label><label>All '+fmt(x.players)+' players, separated by commas<input data-players maxlength="1500"></label><button type="button" data-add-split>Track this split</button>':'')+'<output aria-live="polite"></output><div data-payments></div></section>');
 }
 if(kind==='memberhome'||kind==='achievements'){
  const x=d.summary||{},a=x.activity,l=x.loot,profile=x.profile;
  const badges='<div class="clan-extra-grid">'+(x.achievements||[]).map(b=>'<section class="card"><h2>'+esc(b.name)+'</h2><p class="clan-extra-status">'+(b.earned?'Unlocked':'Not yet earned')+'</p></section>').join('')+'</div>';
  const facts='<section class="card"><h2>'+esc(profile?.rsn||'No RuneScape name linked')+'</h2><p>'+esc(profile?.status==='approved'?'Staff-approved profile':profile?'Awaiting staff approval':'Link your name on My profile.')+'</p><a href="/my-profile">My profile</a></section><div class="clan-extra-grid"><section class="card"><h2>'+fmt(a?.xp)+'</h2><p>Recorded Discord XP</p></section><section class="card"><h2>'+fmt(l?.drops)+'</h2><p>Recorded approved-source drops</p></section><section class="card"><h2>'+fmt(l?.gp)+'</h2><p>Recorded GP value (known values only)</p></section></div><p class="clan-extra-meta">Discord XP is not OSRS XP. Loot attribution uses your staff-approved linked name; these are not complete game statistics.</p>';
  const visible=clanExtraFeatures.filter(f=>f[0]!=='memberhome'&&(f[0]!=='monthly'||admin)&&(!d.available||d.available.includes(f[0])));
  const links='<h2>Member tools</h2><a href="/bingo">Bingo boards</a>'+[...new Set(visible.map(f=>f[3]))].map(group=>'<details class="card"><summary>'+esc(group)+'</summary><div class="clan-extra-grid">'+visible.filter(f=>f[3]===group).map(f=>'<a class="card" href="/'+f[1]+'"><h2>'+esc(f[2])+'</h2><small>'+esc(f[4])+'</small></a>').join('')+'</div></details>').join('');
  const joined='<h2>My sign-ups</h2><div class="clan-extra-grid">'+(x.joins||[]).map(r=>'<section class="card"><h2>'+esc(r.title)+'</h2><p>'+esc(utc(r.due))+' · '+esc(r.status)+'</p></section>').join('')+'</div>'+(!(x.joins||[]).length?'<p>No sign-ups yet.</p>':'');
  return finish(kind==='memberhome'?facts+joined+'<h2>Achievements</h2>'+badges+links:'<p>Badges are calculated from recorded clan activity, not live OSRS milestones. A sign-up does not prove attendance.</p>'+badges);
 }
 if(kind==='monthly'){
  const x=d.monthly||{},v=x.totals||{},month=Number.isFinite(x.start)?new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric',timeZone:'UTC'}).format(x.start):'Current month';
  return finish('<h2>'+esc(month)+' · UTC</h2><div class="clan-extra-grid">'+[['Recorded drops',v.drops],['Valued drops',v.valued],['Known GP total',v.gp],['Biggest valued drop',v.biggest]].map(([label,n])=>'<section class="card"><h2>'+fmt(n)+'</h2><p>'+label+'</p></section>').join('')+'</div><section class="card"><h2>Top recorded players</h2><div class="esc-table-wrap"><table><thead><tr><th>Player</th><th>Drops</th><th>Known GP</th></tr></thead><tbody>'+(x.top||[]).map(r=>'<tr><td>'+esc(r.player)+'</td><td>'+fmt(r.drops)+'</td><td>'+fmt(r.gp)+'</td></tr>').join('')+'</tbody></table></div>'+(!(x.top||[]).length?'<p>No approved-source drops recorded this month.</p>':'')+'<p class="clan-extra-meta">Live month-to-date website recap, not a scheduled Discord report. Unknown prices are not estimated.</p></section>');
 }
 if(kind==='shop'){
  const x=d.shop;
  return finish('<section class="card"><h2>'+fmt(x.coins)+' clan coins</h2><p>'+(x.active?'Claim coins in Discord with !escdaily. Badges appear on your member dashboard. Purchases are permanent.':'Clan coins are paused. Purchases are unavailable.')+'</p></section><div class="clan-extra-grid">'+x.rewards.map(([badge,price])=>'<section class="card"><h2>✦ '+esc(badge)+'</h2>'+(x.owned.includes(badge)?'<p>Owned</p>':x.active&&x.coins>=price?'<details><summary>Review · '+fmt(price)+' coins</summary><p>Balance after purchase · '+fmt(x.coins-price)+'</p>'+form('clan-buy',hidden('badge',badge),'Spend '+fmt(price)+' coins')+'</details>':'<p>'+fmt(price)+' coins</p>')+'</section>').join('')+'</div>');
 }
 if(kind==='player'){
  const x=d.player;
  if(!x?.skills)return finish('<section class="card"><p>'+esc(x?.error||'No player data available.')+'</p><a href="/my-profile">My profile</a></section>');
  const label=k=>esc(k.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase()));
  const maxed=x.skills.filter(r=>r.level===99).length;
  const remaining=x.skills.reduce((n,r)=>n+Math.max(0,13034431-r.xp),0);
  const skills=x.skills.map(r=>'<tr><th>'+label(r.key)+'</th><td>'+fmt(r.level)+'</td><td>'+fmt(r.xp)+'</td><td>'+(r.level===99?'Maxed':fmt(Math.max(0,13034431-r.xp)))+'</td></tr>').join('');
  const bosses=x.bosses.map(r=>'<tr><th>'+label(r.key)+'</th><td>'+fmt(r.kills)+'</td></tr>').join('');
  return finish('<section class="card"><h2>'+esc(x.rsn)+'</h2><p>Wise Old Man snapshot · '+esc(utc(x.time)||'Date unavailable')+'</p><progress max="'+x.skills.length+'" value="'+maxed+'"></progress><p>'+maxed+' of '+x.skills.length+' reported skills at 99 · '+fmt(remaining)+' XP left across those skills</p><a href="/skill-planner">Plan a level</a> <a href="/personal-goals">My goals</a></section><div class="clan-extra-grid"><section class="card esc-table-wrap"><h2>Skills</h2><table><thead><tr><th>Skill</th><th>Level</th><th>XP</th><th>XP to 99</th></tr></thead><tbody>'+skills+'</tbody></table></section><section class="card"><h2>Boss kills</h2>'+(bosses?'<table><tbody>'+bosses+'</tbody></table>':'<p>No kill counts reported.</p>')+'</section></div>');
 }
 const local=['skills','tourney','trivia','pvm'].includes(kind);
 const out='<output aria-live="polite"></output>';
 if(kind==='trivia')return finish('<section class="card"><h2>Daily question</h2><div data-answers></div>'+out+'</section>');
 if(kind==='tourney')return finish('<section class="card"><h2>Draw the teams</h2><form class="clan-extra-form"><label>Players, one per line or separated by commas<textarea name="names" required maxlength="2400" placeholder="Alex, Sam, Jo, Kim"></textarea></label>'+num('size','Maximum players per team',1,32,1)+'<button>Shuffle and draw</button></form>'+out+'<div data-rounds></div></section>');
 if(local){
  const skill=kind==='skills';
  const pool=skill?'Agility|Attack|Construction|Cooking|Crafting|Defence|Farming|Firemaking|Fishing|Fletching|Herblore|Hitpoints|Hunter|Magic|Mining|Prayer|Ranged|Runecraft|Sailing|Slayer|Smithing|Strength|Thieving|Woodcutting':'Zulrah|Vorkath|General Graardor|Commander Zilyana|Dagannoth Rex|Giant Mole|Sarachnis|Cerberus|Kraken|Artio|Spindel|Calvar’ion|Phantom Muspah';
  const fields=skill?num('xp','Current XP',0,200000000,0)+num('level','Target level',2,99,99)+num('gain','XP per action',0.1,1000000,100).replace('step="1"','step="0.1"')+num('speed','Actions per hour',1,100000,600)+num('units','Supplies per action',0,10000,1)+num('cost','GP per supply',0,2147483647,0)+num('sale','Sale value per action (GP)',0,2147483647,0):num('kc','Kills since last drop',0,10000000,100)+num('rate','Drop rate · 1 in',2,10000000,512);
  return finish('<div class="clan-extra-grid"><section class="card"><h2>'+(skill?'Plan your next level':'Check your dry streak')+'</h2><p>'+(skill?'Enter prices for your method. Use zero for supplies you gather yourself.':'Use a constant drop rate with one independent roll per kill.')+'</p><form class="clan-extra-form" data-calc>'+fields+'<button>Calculate</button></form>'+out+'</section><section class="card"><h2>Challenge picks</h2><p data-challenge></p><button type="button" data-roll="'+pool+'">Roll another '+(skill?'skill':'boss')+'</button><p data-choice aria-live="polite"></p><a href="/'+(skill?'personal-goals':'bossing-groups')+'">'+(skill?'Set a private goal':'Find a group')+'</a></section></div>');
 }
 const scoreLabel={times:'Best time in whole seconds',kills:'Total kills',races:'XP gained',slots:'New collection slots',contests:'Points'}[kind];
 const scorePanel=(r,item,open)=>!scoreLabel?'':'<p>'+esc(scoreLabel)+' · self-reported</p><ol>'+(r.leaders||[]).map(a=>'<li>'+esc(a.name)+' · '+fmt(a.score)+'</li>').join('')+'</ol>'+(r.score?'<p>Your entry · '+fmt(r.score)+'</p>':'')+(open?form('clan-score',item+num('score',scoreLabel,1,999999999999,r.score||1),'Save my score','clan-extra-form'):'');
 const roleField='<label>My role<select name="role">'+['Flexible','Learner','Mentor','DPS','Tank','Support'].map(v=>'<option>'+v+'</option>').join('')+'</select></label>';
 const hints={raids:['Raid and difficulty','Meeting point, gear and experience'],mentors:['Boss or raid to teach','Requirements and meeting point'],lfg:['Game and platform','Region, voice chat and experience'],nights:['Game','How to join'],profiles:['Handle and platform','Games and availability · visible to members'],games:['Game','Why should we play?'],kudos:['My community role','How I help the clan'],personal:['My goal','My plan · only visible to me'],races:['Skill','Starting XP and scoring rules'],times:['Boss and team size','Timing rules'],kills:['Boss','Counting rules'],slots:['Collection category','What counts as a new slot?'],contests:['Game and challenge','Scoring rules'],calendar:['Game','Platforms and release details'],news:['Headline','Update']};
 const [label,detail]=hints[kind]||['Title','Description'];
 const group=['groups','signups','mentors','raids','nights','lfg'].includes(kind);
 const goal=['personal','goals'].includes(kind);
 const voting=['suggestions','games','kudos'].includes(kind);
 const search=(d.items||[]).length?'<label>Find an entry<input type="search" data-filter placeholder="Search names and descriptions"></label>'+out:'';
 const dated=['groups','signups','challenges','reminders','raids','mentors','lfg','nights','races','slots','contests','calendar'].includes(kind),capped=group,staff=!!scoreLabel||['news','calendar','signups','goals','challenges','hall'].includes(kind);
 const canCreate=!staff||d.admin;
 const creation=canCreate?'<details class="card"'+(!(d.items||[]).length?' open':'')+'><summary>Create '+esc(kind==='reminders'?'private reminder':'new entry')+'</summary>'+form('clan-create',text('title',label,100)+text('body',kind==='reminders'?'Reminder message':detail,600,true)+(dated?'<label>'+(scoreLabel?'Scoring deadline':'Scheduled time')+' (UTC)<input type="datetime-local" name="due" required></label>':hidden('due',''))+(capped?num('capacity','Available places (excluding organiser)',1,kind==='raids'?20:100,5):hidden('capacity',''))+(goal?num('target','Target amount',1,999999999999,100):hidden('target','')),'Create','clan-extra-form')+(kind==='reminders'?'<p class="clan-extra-meta">Only you can see your reminders. The bot sends one private Discord DM at or after the selected UTC time. If DMs are disabled, delivery may fail.</p>':'')+'</details>':'<p class="clan-extra-meta">Clan administrators create entries in this section.</p>';
 const cards=(d.items||[]).map(r=>{
  const item=hidden('item',r.id),open=r.status==='open'&&(!r.due||r.due>Date.now());
  const participants=r.roles||r.participants;
  const full=group&&r.capacity>0&&r.count>=r.capacity;
  const canJoin=(!full||r.mine)&&(group||voting||kind==='challenges')&&open&&!(kind==='kudos'&&r.owned);
  const count=group?fmt(r.count)+' / '+fmt(r.capacity)+' places'+(full?' · Full':' · '+fmt(r.capacity-r.count)+' left'):voting?fmt(r.count)+' votes':kind==='challenges'?fmt(r.count)+' participants':'';
  const progress=goal?'<progress max="'+esc(r.target)+'" value="'+esc(r.progress)+'" aria-label="Goal progress"></progress><p>'+fmt(r.progress)+' / '+fmt(r.target)+' · manually recorded</p>':'';
  const controls=(canJoin?form(r.mine?'clan-leave':'clan-join',item+(kind==='raids'&&!r.mine?roleField:''),r.mine?(voting?'Remove vote':'Leave'):(voting?(kind==='kudos'?'Endorse':'Vote'):kind==='challenges'?'Join challenge':'Reserve place')):'')+(goal&&r.status==='open'&&(d.admin||kind==='personal')?form('clan-progress',item+num('progress','Progress',0,r.target,r.progress),'Save progress'):'')+(r.status==='open'&&(r.owned||!['reminders','personal'].includes(kind)&&d.admin)?form('clan-close',item,kind==='reminders'?'Cancel':'Close'):'');
  return '<article class="card" data-entry="'+esc(r.id)+'" data-due="'+esc(r.due||0)+'"'+(open?' data-open':'')+(r.mine||r.owned||r.score!=null?' data-mine':'')+(group?' data-capacity="'+esc(r.capacity-r.count)+'"':'')+'><span class="clan-extra-status">'+esc(open?'Open':r.status==='open'?'Past date':r.status)+'</span><h2>'+esc(r.title)+'</h2><p>'+esc(r.body)+'</p><p class="clan-extra-meta">'+esc(kind==='reminders'?'Private reminder':r.name)+' '+esc(utc(r.due))+'</p>'+(count?'<p class="clan-extra-meta">'+esc(count)+'</p>':'')+(participants?.length?'<p class="clan-extra-meta">Joined: '+esc(participants.join(', '))+(r.count>participants.length?' +' + esc(r.count-participants.length)+' more':'')+'</p>':'')+progress+scorePanel(r,item,open)+(controls?'<div class="clan-extra-actions">'+controls+'</div>':'')+'</article>';
 }).join('');
 return finish(creation+search+'<div class="clan-extra-grid">'+cards+'</div>'+(!cards?'<section class="card"><p>Nothing recorded yet.</p></section>':''));
}
function featurePresetsPage({page,esc}){
 const presets=[
 ['Gaming community',['Looking for group','Game nights','Game voting','Gaming profiles','Tournament builder','Gaming challenges']],
 ['Skilling clan',['OSRS Player Hub','Skilling calculator','Skill races','Personal goals']],
 ['Casual clan',['Weekly reports','Recruitment & verification','Clan event sign-ups','Suggestions board']],
 ['PvM clan',['Raid teams','PvM planner','PvM mentors','Boss records','Bossing group finder','Loot split calculator','Loot tracker','Clan goals','Clan achievements','Clan challenges','Clan hall of fame','Monthly clan recap']],
 ['Community clan',['Reward shop','Daily trivia','Reputation','Welcome messages','XP & levels','Birthday announcements','Giveaways','Suggestions board','Personal reminders']],
 ['Recruitment',['Recruitment & verification','Application intake','Automatic join role','Member profiles & promotions']],
 ['Custom',['Choose only the tools you want in the Feature library']]
 ];
 return page(theme+clanExtraCss+shell('feature-presets','<h1>Feature setup presets</h1><p>Review recommendations for your clan. Nothing is enabled automatically and existing settings are not overwritten.</p><div class="clan-extra-grid">'+presets.map(([title,items])=>'<section class="card"><h2>'+esc(title)+'</h2><ul>'+items.map(i=>'<li style="margin:8px 0"><a style="display:inline-block" href="'+(i==='Member profiles & promotions'?'/member-profiles':i==='Automatic join role'?'/automation':title==='Custom'?'/feature-status':'/feature-status?find='+encodeURIComponent(i))+'">'+esc(i)+'</a></li>').join('')+'</ul><div class="clan-extra-actions"><a href="/feature-status">Review feature switches</a></div></section>').join('')+'</div>'));
}

export const routes = Object.fromEntries([['/feature-presets',featurePresetsPage],...clanExtraFeatures.map(([kind,path])=>['/'+path,context=>clanExtraPage({...context,kind})]),['/osrs-activity',osrsActivityPage],['/member-profiles',memberProfilesPage],['/event-calendar',calendarPage],['/clan-analytics',analyticsPage],['/notifications',c=>productionPage(c,true)],['/diagnostics',c=>productionPage(c,false)],['/setup-assistant',setupPage],['/feature-tests',featureTestsPage],['/staff-permissions',staffPage],['/backups',backupsPage],['/feature-status',featureStatusPage],['/automation-rules',rulesPage],['/voice-tools',c=>communityPage('voice-tools',c)],['/moderation-tools',c=>communityPage('moderation-tools',c)],['/support-tickets',c=>communityPage('support-tickets',c)],['/community-tools',c=>communityPage('community-tools',c)],['/announcements',c=>communityPage('announcements',c)],['/server-statistics',c=>communityPage('server-statistics',c)],['/automation',automationPage],...groups.map(group=>['/'+group.key,context=>hubPage(group,context)]),...areas.map(([key])=>[
  '/'+key,context=>{
    if(key==='recruitment')return recruitmentPage(context);
    const themed = {...context,page:(content,status)=>context.page(theme+shell(key,content+managementPanel(key,context)+pageGuide(key)),status)};
    return key==='system-health' ? healthPage(themed) : key==='clan-events' ? clanEvents(themed) : adminPage(key,themed);
  }
])]);

