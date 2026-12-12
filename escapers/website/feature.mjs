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


export const version = '0.1.1';
export function dashboard() {
  return `<section class="card clan-events"><h2>Clan Events</h2>
    <p>Skill of the Week and Boss of the Week standings</p>
    <a href="/clan-events">View clan events</a></section>`;
}
export const routes = {'/clan-events': clanEvents};

