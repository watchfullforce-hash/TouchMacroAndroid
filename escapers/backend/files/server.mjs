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


const portalSections=[
 ['/', 'Home','home',['/']],
 ['/clan-hub','Clan','clan',['/clan-hub','/bingo','/clan-events','/loot-tracker','/recruitment','/giveaways','/weekly-reports','/member-insights']],
 ['/discord-hub','Discord','discord',['/discord-hub','/discord-members','/discord-roles','/discord-channels','/discord-moderation','/automation','/discord-controls','/moderation-tools','/support-tickets','/community-tools','/announcements','/server-statistics','/voice-tools','/automation-rules']],
 ['/administration-hub','Settings','settings',['/administration-hub','/settings','/audit-log','/system-health','/website-updates']]
];
const portalIcons={
 home:'<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-6h6v6"/>',
 clan:'<path d="M8 3h8v6a4 4 0 0 1-8 0zM8 5H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v5m-5 3h10"/>',
 discord:'<path d="M4 4h16v13H9l-5 4z"/><path d="M8 10h.01M12 10h.01M16 10h.01" stroke-width="3"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/><circle cx="12" cy="12" r="7"/>',
 bingo:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18m6-18v18M3 9h18M3 15h18"/>'
};
function portalIcon(key){return '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+portalIcons[key]+'</svg>'}
function portalHeader(ctx){
 const brand='<a class="portal-brand" href="'+(ctx?.admin?'/':ctx?'/bingo':'/')+'"><span class="portal-mark">E</span><span>Escapers</span></a>';
 if(!ctx)return '<header class="portal-top"><div class="portal-top-inner">'+brand+'</div></header>';
 const entries=ctx.admin?portalSections:[['/bingo','Bingo','bingo',['/bingo']]];
 const tabs='<nav class="portal-nav" aria-label="Main navigation">'+entries.map(([href,label,icon,paths])=>'<a href="'+href+'"'+(paths.includes(ctx.path)?' aria-current="page"':'')+'>'+portalIcon(icon)+'<span>'+label+'</span></a>').join('')+'</nav>';
 return '<header class="portal-top"><div class="portal-top-inner">'+brand+'<span class="portal-server">'+esc(ctx.server||'Clan portal')+'</span><details class="portal-account"><summary aria-label="Account menu">'+esc(ctx.name||'Account')+'</summary><div><small>'+esc(ctx.admin?'Administrator':'Clan member')+'</small><form method="post" action="/logout"><button type="submit">Sign out</button></form></div></details></div>'+tabs+'</header>';
}
const portalCss="<style>\n:root{color-scheme:dark;--canvas:#101114;--surface:#191b20;--line:#303137;--ink:#f4f2ed;--muted:#b6b6bd;--gold:#e4bc73;--gold-text:#21180d}\nhtml{scroll-padding-top:125px}body.portal{margin:0;background:var(--canvas);color:var(--ink);font:15px/1.5 system-ui,sans-serif}\nbody.portal .portal-top{position:sticky;top:0;z-index:20;background:#131419;border-bottom:1px solid var(--line);padding:0;letter-spacing:0;font-weight:400;box-shadow:0 3px 15px #0003}\n.portal-top-inner{max-width:1120px;margin:auto;padding:9px 16px;display:flex;align-items:center;gap:12px;min-width:0}\nbody.portal .portal-brand{display:flex;align-items:center;gap:9px;padding:0;background:none;border:0;font-size:1.12rem;font-weight:800;color:var(--ink);letter-spacing:-.03em;white-space:nowrap}\n.portal-mark{width:30px;height:30px;display:grid;place-items:center;background:#382b1a;border:1px solid #755932;border-radius:8px;color:var(--gold);font:800 19px/1 system-ui}\n.portal-server{font-size:.8rem;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}\n.portal-account{margin-left:auto;position:relative;min-width:0;max-width:46%}.portal-account summary{cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--muted);padding:8px;font-size:.8rem;list-style:none}.portal-account summary:after{content:\" ▾\"}.portal-account summary::-webkit-details-marker{display:none}.portal-account>div{position:absolute;right:0;top:100%;background:#1d1e23;border:1px solid #414149;border-radius:10px;padding:12px;min-width:155px;box-shadow:0 10px 30px #0008}.portal-account small{display:block;margin-bottom:8px;color:var(--muted)}\nbody.portal .portal-nav{max-width:1120px;margin:auto;display:flex;gap:4px;padding:0 12px 6px}body.portal .portal-nav a{flex:1;display:flex;align-items:center;justify-content:center;gap:7px;min-height:44px;background:transparent;border:0;border-radius:8px;color:#b6b6bd;font-size:.85rem;font-weight:650;padding:8px 4px}body.portal .portal-nav a[aria-current=page]{background:#30281e;color:var(--gold)}body.portal .portal-nav a:hover{background:#24252a}\nbody.portal main{max-width:1120px;margin:auto;padding:18px 16px 32px;min-width:0}\nbody.portal h1{font-size:clamp(1.65rem,4vw,2.15rem);line-height:1.15;letter-spacing:-.035em;margin:8px 0 10px}body.portal h2{font-size:1.1rem;line-height:1.3;margin:0 0 10px;letter-spacing:-.015em}body.portal h3{font-size:1rem;line-height:1.3}\nbody.portal p{color:var(--muted);line-height:1.5;margin:8px 0 14px;overflow-wrap:anywhere}body.portal small{letter-spacing:0;color:var(--muted)}\nbody.portal :is(.card,.b-panel,.si-entry,.sc-grid section){background:var(--surface);border:1px solid var(--line);box-shadow:none;border-radius:12px;padding:14px}\nbody.portal :where(a,button){border:1px solid #414149;border-radius:8px;background:#24262c;color:var(--ink);padding:10px 13px;font:650 .86rem/1.35 system-ui,sans-serif;text-decoration:none;cursor:pointer}\nbody.portal :where(input:not([type=hidden]),select,textarea){font:inherit;color:var(--ink);background:#121318;border:1px solid #484950;border-radius:8px;padding:10px;max-width:100%;min-width:0}\nbody.portal :where(input:not([type=hidden]),select,textarea,button){min-height:42px}\nbody.portal :where(a,button,input,select,textarea,summary):focus-visible{outline:2px solid var(--gold);outline-offset:3px}\nbody.portal :is(button[type=submit],.b-primary,.portal-primary,#bundled-update>button){background:var(--gold);border-color:var(--gold);color:var(--gold-text)}\nbody.portal :is(.danger,.b-danger,.sc-danger){background:#823d41!important;border-color:#ab5c60!important;color:#fff!important}\nbody.portal :is(.grid,.esc-metrics,.esc-summary){gap:10px;margin:12px 0;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr))}\nbody.portal .esc-shell{display:block;margin:0}.portal-crumb{display:flex;align-items:center;gap:8px;margin:0 0 14px;color:var(--muted);font-size:.82rem}body.portal .portal-crumb a{background:transparent;border:0;padding:4px 0;color:var(--gold)}\nbody.portal .esc-primary,body.portal .esc-subnav,body.portal .si-nav{display:none}\nbody.portal .esc-content>a[href=\"/\"]{display:none}\nbody.portal .esc-tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}\nbody.portal .esc-tool{display:flex;align-items:center;gap:10px;padding:12px;background:var(--surface);border-color:var(--line);min-height:65px}\nbody.portal .esc-tool strong{font-size:.92rem;line-height:1.25}body.portal .esc-tool small{font-size:.77rem;line-height:1.3;margin-top:3px}body.portal .esc-module-icon{width:32px;height:32px;flex-shrink:0;border-radius:8px;background:#30281e;color:var(--gold)}\nbody.portal .esc-stat{background:var(--surface);border-color:var(--line);padding:12px}body.portal .esc-stat strong{font-size:1.25rem}\nbody.portal .portal-section-label{font-size:.86rem;color:var(--muted);font-weight:650;margin:20px 0 8px}\n.portal-shortcuts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0}\nbody.portal .portal-shortcut{display:flex;align-items:center;gap:10px;min-width:0;background:var(--surface);border-color:var(--line);padding:14px}.portal-shortcut>span:first-child{color:var(--gold);font-size:1.3rem;width:24px;text-align:center;flex-shrink:0}.portal-shortcut>span:nth-child(2){min-width:0;flex:1}.portal-shortcut strong{display:block;font-size:.92rem}.portal-shortcut small{display:block;margin-top:3px;font-weight:400}\n.portal-welcome{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}.portal-welcome h1{margin-top:0}.portal-welcome p{font-size:.85rem;margin:0}.portal-version{font-size:.72rem;color:var(--muted);border:1px solid var(--line);padding:4px 7px;border-radius:6px;white-space:nowrap}\nbody.portal .auto-grid{grid-template-columns:minmax(0,1fr);gap:8px}body.portal .auto-card{padding:0}body.portal .auto-card>summary{display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;padding:15px;list-style:none;font-weight:650}body.portal .auto-card>summary::-webkit-details-marker{display:none}.auto-state{font-size:.78rem;color:var(--muted);font-weight:500}.auto-state.on{color:#91cfa3}.auto-card>div{padding:0 15px 15px;border-top:1px solid var(--line)}.auto-card[open]>summary{color:var(--gold)}\nbody.portal .b-wrap{--surface:#191b20;--line:#303137;--gold:#e4bc73}body.portal .b-tile{min-height:96px;background:#29241d;border-color:#514534}body.portal .b-tile.done{background:#203a28;border-color:#548b60}body.portal .b-wizard{margin:10px 0}body.portal .b-panel{margin:10px 0}body.portal .b-score .b-panel{margin:0}body.portal .b-tile .b-claim{background:transparent;color:inherit;border:0;padding:0}\nbody.portal .si-entry{padding:12px}body.portal .si-entry details{margin-top:7px}body.portal .si-entry summary{padding:7px 0}body.portal .si-search{margin:10px 0}body.portal .si-note{font-size:.8rem}\nbody.portal #bundled-update>.grid{grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));margin:12px 0}body.portal #bundled-update>.grid>section{border:1px solid var(--line);border-radius:9px;padding:12px}body.portal #bundled-update h2{font-size:.95rem}body.portal #bundled-update p{font-size:.85rem}\nbody.portal footer{border-top:1px solid var(--line);padding-top:12px;margin-top:25px;font-size:.75rem;color:var(--muted)}body.portal table{font-size:.85rem}body.portal th,body.portal td{border-color:var(--line)}\n@media(max-width:600px){body.portal main{padding:14px 12px 25px}body.portal .portal-top-inner{padding:8px 12px}.portal-server{display:none}body.portal .portal-nav a{flex-direction:column;gap:3px;font-size:.73rem;padding:6px 2px;min-height:49px}body.portal .portal-nav a svg{width:19px;height:19px}body.portal .esc-tools{grid-template-columns:1fr}body.portal .portal-shortcut{padding:11px;gap:7px}.portal-shortcut small{font-size:.72rem}body.portal .esc-summary,body.portal .esc-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}body.portal .b-tile{min-height:88px}body.portal .management-controls form{display:grid;gap:8px}body.portal .management-controls label{min-width:0}body.portal .si-search label{min-width:105px}}\n@media(max-width:350px){body.portal .portal-shortcuts{grid-template-columns:1fr}}\n@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}\n</style>";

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
  <body class="portal">${portalHeader(res.portal)}
  <main>${content}<footer>Escapers · Clan management</footer></main>${portalCss}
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

function hasPortalAdmin(guild){
 try{return !!guild&&(guild.owner===true||(BigInt(guild.permissions||'0')&8n)!==0n)}catch{return false}
}
const bingoPlayerWrites=new Set(['bingo-claim','bingo-undo']);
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
        <h2>Get started</h2>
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
        if(!bingoPlayerWrites.has(action)){
          const memberships=await discord('/users/@me/guilds?limit=200',session.token);
          if(!hasPortalAdmin(memberships.find(g=>g.id===guildId))){
            res.portal={admin:false,path:'/bingo',name:session.user.global_name||session.user.username};
            return page(res,'<h1>Administrator access required</h1><p>Clan members can claim or undo their own drops, but cannot manage events.</p><a href="/bingo">Return to Bingo</a>',403);
          }
        }
        let result;
        try{result=await sendBingo(session.token,action,fields)}catch{result={ok:false,message:'Could not confirm change. Refresh before retrying.'}}
        session.bingoNotice=result.message;
        const event=result.ok&&action==='bingo-delete'?'':result.data?.event||fields.event;
        let step=['teams','board','send','manage','delete'].includes(returnStep)?returnStep:'';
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
      res.portal={admin:result.ok&&result.data?.data?.owner===true,path:'/bingo',name:session.user.global_name||session.user.username};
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
    const admin = hasPortalAdmin(guild);
    if(!admin){
      if(guild&&req.method==='GET'&&url.pathname==='/')return redirect(res,'/bingo');
      res.portal={admin:false,path:'/bingo',name:session.user.global_name||session.user.username};
      return page(res,'<h1>Bingo member access</h1><p>This area is restricted to Discord administrators. Your Bingo boards and leaderboards are available below.</p><a class="portal-primary" href="/bingo">Open Bingo</a>',403);
    }

    res.portal={admin:true,path:url.pathname,name:session.user.global_name||session.user.username,server:guild.name};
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
      const notice = session.managementNotice?.route === url.pathname ? session.managementNotice : null;
      if (notice) delete session.managementNotice;
      return typeof route === 'function'
        ? route({esc,management:fs.existsSync(managementSocket), csrf:session.csrf, notice,owner,guild:guildId,
            page:(content,status) => page(res,content,status)})
        : page(res,'Page not found',404);
    }

    let version='';try{version=updateStatus().version}catch{}
    return page(res,'<div class="portal-welcome"><div><h1>Hi, '+esc(session.user.global_name||session.user.username)+'</h1><p>'+esc(guild.name)+' · '+(guild.owner?'Server owner':'Administrator')+'</p></div>'+(version?'<span class="portal-version">Bot v'+esc(version)+'</span>':'')+'</div>'+feature.dashboard({esc,owner}));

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
