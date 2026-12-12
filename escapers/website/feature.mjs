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

export function dashboard() {
  return `<style>main:has(#clan-dashboard-cards) > .grid:not(#clan-dashboard-cards),
    main:has(#clan-dashboard-cards) > .grid:not(#clan-dashboard-cards) + p{display:none}
    #clan-admin-data{overflow-x:auto} #clan-admin-data a{padding:.35rem .65rem}</style>
    <div class="grid" id="clan-dashboard-cards">${areas.map(([path,title,desc]) =>
      `<section class="card"><h2>${title}</h2><p>${desc}</p><a href="/${path}">Open ${title}</a></section>`
    ).join('')}</div>`;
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

export const version = '0.1.2';
export const routes = Object.fromEntries(areas.map(([key])=>[
  '/'+key,key==='clan-events' ? clanEvents : context=>adminPage(key,context)
]));

