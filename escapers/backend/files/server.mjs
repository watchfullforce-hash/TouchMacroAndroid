import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { inventoryLinks, renderInventory } from './server-inventory.mjs';
import { controlLink, renderControls, sendControl, renderBingo, sendBingo } from './server-controls.mjs';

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

function page(res, content, status=200) {
  res.writeHead(status, {'Content-Type':'text/html; charset=utf-8'});
  res.end(`<!doctype html><html lang="en">
  <head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Escapers Clan</title>
  <style>
  *{box-sizing:border-box}
  body{margin:0;background:#0d0e12;color:#eee;font:16px system-ui,sans-serif}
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
  <body><header>ESCAPERS / CLAN HUB</header>
  <main>${content}<footer>Escapers Clan Administration</footer></main>
  </body></html>`);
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

const managementSocket = '/var/lib/escapers-clan-events/manage.sock';
const managementRoutes = new Map([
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

async function readManagementForm(req) {
  let body = '';
  for await (const data of req) {
    body += data;
    if (Buffer.byteLength(body) > 16384) return null;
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
          if (Buffer.byteLength(text)>2048) throw Error('Invalid management response');
        }
        const {message}=JSON.parse(text);
        if (typeof message !== 'string') throw Error('Invalid management message');
        resolve({ok:response.statusCode===200,message});
      } catch (error) { reject(error); }
    });
    request.on('error',reject);
    request.end(body);
  });
}

const server = http.createServer(async (req,res) => {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; connect-src 'self'; img-src 'self' https://oldschool.runescape.wiki; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");

  try {
    const url = new URL(req.url, origin);
    const sid = getCookie(req,'__Host-session');

    if (req.method === 'GET' && url.pathname === '/health') {
      res.end('OK'); return;
    }

    if (req.method === 'GET' && url.pathname === '/login') {
      if (pending.size >= 1000) return page(res,'Try again shortly.',429);

      const state = random();
      const bingo=url.searchParams.get('bingo');
      const destination=bingo==='list'?'/bingo':/^[a-f0-9]{24}$/.test(bingo||'')?'/bingo?event='+bingo:'/';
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

      sessions.delete(sid);
      const id = random();
      const ttl = Math.min(3600,Number(token.expires_in));
      if (!Number.isFinite(ttl) || ttl <= 0) throw Error('Invalid token expiry');

      sessions.set(id,{
        user, token:token.access_token, csrf:random(),
        expires:Date.now()+ttl*1000
      });

      cookie(res,'__Host-session',id,ttl);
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
    if (req.method === 'GET' && url.pathname === '/website-update.js') {
      res.writeHead(200, {'Content-Type':'text/javascript; charset=utf-8'});
      return res.end(websiteScript);
    }
    if (req.method === 'GET' && url.pathname === '/update.js') {
      res.writeHead(200, {'Content-Type':'text/javascript; charset=utf-8'});
      return res.end(panelScript);
    }

    const manageRoute = req.method === 'POST' && url.pathname === '/manage';
    const controlRoute = url.pathname === '/discord-controls';
    const bingoRoute = url.pathname === '/bingo';
    const websitePage = url.pathname === '/website-updates';
    const featureRoute = /^\/[a-z][a-z0-9-]{0,63}$/.test(url.pathname) &&
      !websitePage && url.pathname !== '/logout';
    if (!updateRoute && !manageRoute && !controlRoute && !bingoRoute && (req.method !== 'GET' || (!featureRoute && !websitePage && url.pathname !== '/')))
      return page(res,'Page not found',404);

    const session = sessions.get(sid);
    if (!session || session.expires <= Date.now()) {
      sessions.delete(sid);
      if (updateRoute) return json(res,401,{error:'Sign in again to view update progress.'});
      if(bingoRoute){const event=url.searchParams.get('event');return page(res,'<h1>Escapers Bingo</h1><p>Sign in to access your assigned team and board.</p><a href="/login?bingo='+(/^[a-f0-9]{24}$/.test(event||'')?event:'list')+'">Login with Discord</a>');}
      return page(res,`
        <h1>Welcome to Escapers</h1>
        <p>Your clan. Your events. Your community.</p>
        <div class="card">
        <h2>Administration Portal</h2>
        <p>Sign in using your Discord account.</p>
        <a href="/login">Login with Discord</a>
        </div>`);
    }

    if(bingoRoute){
      if(req.method==='POST'){
        if(req.headers.origin!==origin||req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return page(res,'Invalid bingo request.',403);
        const form=await readManagementForm(req);
        if(!form)return page(res,'Invalid form.',400);
        const {csrf,action,returnStep,returnTile,...fields}=form;
        if(typeof csrf!=='string'||!/^[a-f0-9]{64}$/.test(csrf)||!crypto.timingSafeEqual(Buffer.from(csrf),Buffer.from(session.csrf)))return page(res,'Refresh and try again.',403);
        if(!['bingo-create','bingo-random','bingo-tile','bingo-team','bingo-assign','bingo-remove','bingo-publish','bingo-claim','bingo-undo','bingo-correct','bingo-close','bingo-delete','bingo-discord','bingo-sync','bingo-publish-discord','bingo-title','bingo-teams','bingo-configure'].includes(action))return page(res,'Invalid bingo action.',400);
        let result;
        try{result=await sendBingo(session.token,action,fields)}catch{result={ok:false,message:'Could not confirm change. Refresh before retrying.'}}
        session.bingoNotice=result.message;
        const event=result.ok&&action==='bingo-delete'?'':result.data?.event||fields.event;
        let step=['teams','board','send','manage'].includes(returnStep)?returnStep:'';
        if(action==='bingo-create'&&result.ok)step='teams';
        if(['bingo-publish-discord','bingo-publish'].includes(action)&&result.ok)step='';
        const tile=step==='board'&&/^\d{1,2}$/.test(returnTile||'')?'&tile='+returnTile:'';
        return redirect(res,/^[a-f0-9]{24}$/.test(event||'')?'/bingo?event='+event+(step?'&step='+step:'')+tile:action==='bingo-create'&&!result.ok?'/bingo?new=1':'/bingo');
      }
      if(req.method!=='GET')return page(res,'Method not allowed.',405);
      const event=url.searchParams.get('event');
      if(event&&!/^[a-f0-9]{24}$/.test(event))return page(res,'Invalid event link.',400);
      let result;
      try{result=await sendBingo(session.token,event?'bingo-view':'bingo-list',event?{event}:{})}catch{result={ok:false,message:'Bingo is temporarily unavailable.'}}
      const notice=session.bingoNotice;delete session.bingoNotice;
      return page(res,renderBingo({payload:{data:result.ok?result.data?.data:null,message:result.message},esc,csrf:session.csrf,notice,url,guild:guildId}),result.ok?200:403);
    }
    const guilds = await discord('/users/@me/guilds?limit=200',session.token);
    const guild = guilds.find(g => g.id === guildId);
    const owner = session.user.id === ownerId && guild?.owner === true;
    if (updateRoute) {
      if (!owner) return json(res,403,{error:'The configured Discord server owner is required.'});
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
    const admin = guild && (guild.owner ||
      (BigInt(guild.permissions || '0') & 8n) !== 0n);

    if (!admin)
      return page(res,`
        <h1>Access restricted</h1>
        <p>Escapers server administrator permission is required.</p><p><a href="/bingo">Open your Bingo events</a></p>
        <form method="post" action="/logout"><button>Sign out</button></form>`,403);

    if (controlRoute) {
      if (!owner) return page(res,'Configured server owner required.',403);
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
      try { message=await sendControl(session.token,action,fields); }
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
      if (req.headers.origin !== origin || req.headers['content-type']?.split(';')[0] !== 'application/x-www-form-urlencoded')
        return page(res,'Invalid management request.',403);
      const form = await readManagementForm(req);
      if (!form) return page(res,'Invalid or oversized form.',400);
      const {csrf,action,...fields}=form;
      if (typeof csrf !== 'string' || !/^[0-9a-f]{64}$/.test(csrf) ||
          !crypto.timingSafeEqual(Buffer.from(csrf),Buffer.from(session.csrf)))
        return page(res,'Refresh the page and try again.',403);
      if (typeof action==='string'&&action.startsWith('automation-')&&!owner) return page(res,'Server owner required.',403);
      const redirectTo=managementRoutes.get(action);
      if (!redirectTo) return page(res,'Unknown management action.',400);
      try {
        session.managementNotice={route:redirectTo,...await sendManagement(session.token,action,fields)};
      } catch {
        session.managementNotice={route:redirectTo,ok:false,message:'Could not confirm the change. Check the current settings before trying again.'};
      }
      return redirect(res,redirectTo);
    }

    if (websitePage) {
      if (!owner) return page(res,'Access restricted.',403);
      return page(res,`<a href="/">Back to dashboard</a><h1>Website updates</h1>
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
      const notice = session.managementNotice?.route === url.pathname ? session.managementNotice : null;
      if (notice) delete session.managementNotice;
      return typeof route === 'function'
        ? route({esc,management:fs.existsSync(managementSocket), csrf:session.csrf, notice,owner,guild:guildId,
            page:(content,status) => page(res,content,status)})
        : page(res,'Page not found',404);
    }

    const version = updateStatus().version;
    const updater = owner ? `
      <section class="card" id="bot-update" data-csrf="${session.csrf}">
        <h2>Bot updates</h2>
        <button type="button" id="update-button" disabled>Update bot</button>
        <p id="update-status" role="status">Loading update status…</p>
        <progress id="update-progress" max="8" value="0" aria-label="Update progress"></progress>
        <ol id="update-stages">${stages.map(stage => `<li>${stage}</li>`).join('')}</ol>
        <noscript>Enable JavaScript to use bot updates.</noscript>
      </section><script src="/update.js" defer></script>` : '';

    const cards = [
      ['Loot Tracker','Drops and rankings'],
      ['Recruitment','Manage applications'],
      ['Giveaways','Create clan giveaways'],
      ['Weekly Reports','Clan performance'],
      ['Settings','Configure Escapers'],
      ['Audit Log','Administration history']
    ];

    return page(res,`
      <small>ADMINISTRATION DASHBOARD</small>
      <h1>Welcome, ${esc(session.user.global_name || session.user.username)}</h1>
      <p>${esc(guild.name)} | ${guild.owner?'Server Owner':'Administrator'} | <span id="bot-version">V${esc(version)}</span></p>
      ${updater}
      ${owner ? '<p><a href="/website-updates">Website updates</a></p>' : ''}
      ${inventoryLinks()}
      ${owner ? controlLink() : ''}
      ${feature.dashboard({esc})}
      <div class="grid">${cards.map(([name,desc]) =>
        `<div class="card"><h2>${name}</h2><p>${desc}</p><small>Coming soon</small></div>`
      ).join('')}</div>
      <p>Clan management features are coming soon.</p>
      <form method="post" action="/logout"><button>Sign out</button></form>`);
  } catch {
    console.error('Website request failed');
    if (['/api/bot-update','/api/website-update','/api/combined-update'].includes(req.url?.split('?')[0]))
      return json(res,503,{error:'Update status is temporarily unavailable.'});
    page(res,'<h1>Unable to complete request</h1><p>Please try again.</p><a href="/login">Sign in again</a>',503);
  }
});

server.listen(3000,'127.0.0.1',()=>{
  console.log('Escapers website running on localhost:3000');
});
