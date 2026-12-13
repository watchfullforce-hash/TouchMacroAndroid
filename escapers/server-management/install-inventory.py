#!/usr/bin/env python3
# Public source only; reads private credentials locally on the server.
EXPORTER_SOURCE="import fs from 'node:fs';\nconst root='/var/lib/escapers-server-inventory';\nconst valid=v=>typeof v==='string'&&/^\\d{17,20}$/.test(v);\nasync function main(){\n const cfg=JSON.parse(fs.readFileSync('/home/ubuntu/escapers/app/local-config.json','utf8').replace(/^\\uFEFF/,''));\n const guild=String(cfg.guildId);\n if(!valid(guild)||typeof cfg.token!=='string'||!cfg.token)throw Error('Invalid bot configuration');\n const g='/guilds/'+guild;\n async function api(route){\n  const res=await fetch('https://discord.com/api/v10'+route,{headers:{Authorization:'Bot '+cfg.token},signal:AbortSignal.timeout(12000),redirect:'error'});\n  if(!res.ok)throw Error('Discord HTTP '+res.status+' '+route.replace(/\\d{17,20}/g,':id').split('?')[0]);\n  return res.json();\n }\n const [server,me,roles,channels]=await Promise.all([api(g+'?with_counts=true'),api('/users/@me'),api(g+'/roles'),api(g+'/channels')]);\n if(server.id!==guild||!valid(me.id)||!Array.isArray(roles)||!Array.isArray(channels))throw Error('Invalid inventory');\n const own=await api(g+'/members/'+me.id);\n const ids=new Set([guild,...(own.roles||[])]);\n const ownRoles=roles.filter(r=>ids.has(r.id));\n const bits=ownRoles.reduce((a,r)=>a|BigInt(r.permissions),0n);\n const permissions=[['Manage Roles',28],['Manage Channels',4],['Manage Nicknames',27],['Kick Members',1],['Ban Members',2],['Moderate Members',40],['View Audit Log',7],['Manage Messages',13]].map(([name,bit])=>({name,allowed:(bits&8n)!==0n||(bits&(1n<<BigInt(bit)))!==0n}));\n const members=[],seen=new Set();let after='',complete=false;\n for(let i=0;i<5;i++){\n  const batch=await api(g+'/members?limit=1000'+(after?'&after='+after:''));\n  if(!Array.isArray(batch)||batch.length>1000)throw Error('Invalid members');\n  for(const m of batch){const u=m.user;if(!u||!valid(u.id)||seen.has(u.id))continue;seen.add(u.id);members.push({id:u.id,name:String(u.username||''),display:String(m.nick||u.global_name||u.username||''),bot:!!u.bot,roles:(m.roles||[]).filter(valid),timeout:Date.parse(m.communication_disabled_until||'')||null});}\n  if(batch.length<1000){complete=true;break}\n  const next=batch.at(-1)?.user?.id;if(!valid(next)||next===after)throw Error('Invalid pagination');after=next;\n }\n const snapshot={guild,generated:Date.now(),complete,memberCount:Number.isFinite(server.approximate_member_count)?server.approximate_member_count:null,permissions,botPosition:Math.max(0,...ownRoles.map(r=>Number(r.position)||0)),members,roles:roles.filter(r=>valid(r.id)).map(r=>({id:r.id,name:String(r.name||''),position:Number(r.position)||0,managed:!!r.managed})),channels:channels.filter(c=>valid(c.id)).map(c=>({id:c.id,name:String(c.name||''),type:Number(c.type),parent:valid(c.parent_id)?c.parent_id:null,position:Number(c.position)||0}))};\n const tmp=root+'/.inventory-'+process.pid+'.tmp';\n try{fs.writeFileSync(tmp,JSON.stringify(snapshot),{mode:0o640,flag:'wx'});fs.renameSync(tmp,root+'/inventory.json')}finally{try{fs.unlinkSync(tmp)}catch{}}\n console.log('Inventory refreshed: '+members.length+' members, '+roles.length+' roles, '+channels.length+' channels');\n}\nmain().catch(e=>{const m=String(e.message||'');console.error(/^Discord HTTP \\d{3} [a-z/:_-]+$/.test(m)?m:'Inventory refresh failed: check bot configuration, network and permissions.');process.exitCode=1});\n"
UI_SOURCE="import fs from 'node:fs';\nconst sections=[['discord-members','Members'],['discord-roles','Roles'],['discord-channels','Channels'],['discord-moderation','Moderation']];\nconst css='<style>.si-nav{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}.si-nav a,.si-search button{background:#30271b;color:#e1bb75;border:1px solid #655032;padding:10px 14px;border-radius:8px}.si-nav a[aria-current=page]{background:#e1bb75;color:#18120a}.si-table{overflow-x:auto;background:#17171a;border:1px solid #35302b;border-radius:12px;padding:0 12px}.si-table table{width:100%;min-width:420px}.si-table td,.si-table th{padding:12px 6px}.si-table small{display:block;color:#aaa}.si-search{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:16px 0}.si-search input{background:#141414;border:1px solid #655032;color:#eee;padding:10px;border-radius:8px;max-width:100%}.si-note{font-size:.9rem;color:#b7b1a8}.si-yes{color:#80d9a1}.si-no{color:#e6a09a}</style>';\nfunction nav(active=''){return '<nav class=\"si-nav\"><a href=\"/\">Overview</a>'+sections.map(([key,title])=>'<a href=\"/'+key+'\"'+(key===active?' aria-current=\"page\"':'')+'>'+title+'</a>').join('')+'</nav>'}\nexport function inventoryLinks(){return css+'<section class=\"card\"><h2>Discord server management</h2><p>Members, roles, channels and moderation status.</p>'+nav()+'</section>'}\nfunction table(head,rows){return rows.length?'<div class=\"si-table\"><table><thead><tr>'+head.map(h=>'<th scope=\"col\">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p>No matching records.</p>'}\nexport function renderInventory({url,guild,esc,reader=fs.readFileSync}){\n const key=url.pathname.slice(1),section=sections.find(([k])=>k===key);if(!section)return null;\n const prefix=css+nav(key)+'<h1>'+section[1]+'</h1>';\n let s;try{s=JSON.parse(reader('/var/lib/escapers-server-inventory/inventory.json','utf8'));if(s.guild!==guild||!Number.isFinite(s.generated)||Math.abs(s.generated)>8.64e15||!Array.isArray(s.members)||!Array.isArray(s.roles)||!Array.isArray(s.channels)||!Array.isArray(s.permissions))throw Error()}catch{return prefix+'<p>Waiting for a valid Discord inventory.</p>'}\n const q=(url.searchParams.get('q')||'').trim().slice(0,80),term=q.toLowerCase(),match=(...xs)=>!term||xs.some(x=>String(x??'').toLowerCase().includes(term));\n const roles=new Map(s.roles.map(r=>[r.id,r.name])),channels=new Map(s.channels.map(c=>[c.id,c.name]));\n const roleNames=m=>m.roles.map(r=>roles.get(r)||'Unknown role').join(', ')||'No additional roles';\n const stamp=t=>Number.isFinite(t)&&Math.abs(t)<=8.64e15?esc(new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/London'}).format(t)):'—';\n const timeout=m=>m.timeout>Date.now()?stamp(m.timeout):'—';\n const member=m=>esc(m.display)+'<small>'+esc(m.name)+' · '+esc(m.id)+'</small>';\n let rows,head,extra='';\n if(key==='discord-members'){rows=s.members.filter(m=>match(m.display,m.name,m.id,roleNames(m))).map(m=>[member(m),esc(roleNames(m)),m.bot?'Bot':'Member',timeout(m)]);head=['Member','Roles','Type','Timeout until (UK)'];extra='<p>'+s.members.length+' members in snapshot'+(s.complete?'':' (partial list, up to 5,000)')+'.</p>'}\n else if(key==='discord-roles'){rows=[...s.roles].sort((a,b)=>b.position-a.position).filter(r=>match(r.name,r.id)).map(r=>[esc(r.name)+'<small>'+esc(r.id)+'</small>',esc(r.position),r.managed?'Managed integration':r.id===guild?'Everyone':r.position>=s.botPosition?'At/above bot role':'Below bot role']);head=['Role','Position','Hierarchy'];extra='<p>Bot highest role position: '+esc(s.botPosition)+'. Position alone does not establish editing permissions.</p>'}\n else if(key==='discord-channels'){const types={0:'Text',2:'Voice',4:'Category',5:'Announcements',13:'Stage',15:'Forum',16:'Media'};rows=[...s.channels].sort((a,b)=>a.position-b.position).filter(c=>match(c.name,c.id,channels.get(c.parent))).map(c=>[esc(c.name)+'<small>'+esc(c.id)+'</small>',esc(types[c.type]||'Other'),esc(channels.get(c.parent)||'—'),esc(c.position)]);head=['Channel','Type','Category','Position'];extra='<p>Active threads are not included.</p>'}\n else{rows=s.members.filter(m=>m.timeout>Date.now()&&match(m.name,m.display,m.id)).map(m=>[member(m),timeout(m)]);head=['Member','Timeout until (UK)'];extra='<h2>Server-wide bot permissions</h2>'+table(['Permission','Status'],s.permissions.map(p=>[esc(p.name),p.allowed?'<strong class=\"si-yes\">Granted</strong>':'<strong class=\"si-no\">Missing</strong>']))+'<p class=\"si-note\">Channel restrictions and role hierarchy still apply.</p><h2>Active timeouts</h2>'}\n const max=Math.max(1,Math.ceil(rows.length/50)),p=Math.min(max,Math.max(1,parseInt(url.searchParams.get('p')||'1',10)||1)),link=n=>esc(url.pathname+'?q='+encodeURIComponent(q)+'&p='+n);\n return prefix+'<p class=\"si-note\">Read-only inventory · Refreshed '+stamp(s.generated)+' (UK)'+(Date.now()-s.generated>12*60000?' · Refresh overdue':'')+'. Editing is not enabled yet.</p>'+extra+'<form class=\"si-search\" method=\"get\" action=\"'+esc(url.pathname)+'\"><label for=\"si-q\">Search</label><input id=\"si-q\" name=\"q\" maxlength=\"80\" value=\"'+esc(q)+'\"><button type=\"submit\">Search</button><a href=\"'+esc(url.pathname)+'\">Clear</a></form>'+table(head,rows.slice((p-1)*50,p*50))+'<p>'+(p>1?'<a href=\"'+link(p-1)+'\">Previous</a> ':'')+'Page '+p+' of '+max+' · '+rows.length+' matches '+(p<max?'<a href=\"'+link(p+1)+'\">Next</a>':'')+'</p>';\n}\n"
import os, pathlib, shutil, subprocess, tempfile, json, time
ROOT=pathlib.Path('/opt/escapers-updater')
SERVER=ROOT/'server.mjs'
UI=ROOT/'server-inventory.mjs'
DIR=pathlib.Path('/opt/escapers-server-inventory')
EXPORT=DIR/'exporter.mjs'
STATE=pathlib.Path('/var/lib/escapers-server-inventory')
SERVICE=pathlib.Path('/etc/systemd/system/escapers-server-inventory.service')
TIMER=pathlib.Path('/etc/systemd/system/escapers-server-inventory.timer')
def run(*args): subprocess.run(args,check=True)
def write(path,data,mode=0o644):
    fd,tmp=tempfile.mkstemp(prefix='.'+path.name+'.',dir=path.parent)
    try:
        with os.fdopen(fd,'w',encoding='utf-8') as f: f.write(data)
        os.chmod(tmp,mode)
        os.replace(tmp,path)
    finally:
        if os.path.exists(tmp): os.unlink(tmp)
def patch(s,old,new):
    if s.count(old)!=1: raise SystemExit('Website source differs from expected version; no changes applied.')
    return s.replace(old,new,1)
if os.geteuid()!=0: raise SystemExit('Run with sudo.')
original=SERVER.read_text()
marker="import { inventoryLinks, renderInventory } from './server-inventory.mjs';"
if marker in original: raise SystemExit('Inventory already integrated; no changes applied.')
s=patch(original,"import crypto from 'node:crypto';","import crypto from 'node:crypto';\n"+marker)
s=patch(s,"    if (manageRoute) {","""    if (req.method === 'GET') {
      const inventory = renderInventory({url,guild:guildId,esc});
      if (inventory !== null) return page(res,inventory);
    }

    if (manageRoute) {""")
s=patch(s,'      '+chr(36)+'{feature.dashboard({esc})}','      '+chr(36)+'{inventoryLinks()}\n      '+chr(36)+'{feature.dashboard({esc})}')
if any(p.exists() for p in (UI,EXPORT,SERVICE,TIMER)): raise SystemExit('Previous inventory files exist; inspect before retrying.')
print('[1/4] Installing read-only inventory service',flush=True)
run('install','-d','-o','root','-g','root','-m','0755',str(DIR))
run('install','-d','-o','ubuntu','-g','escapers-web','-m','2750',str(STATE))
write(EXPORT,EXPORTER_SOURCE)
write(UI,UI_SOURCE)
run('/usr/bin/node','--check',str(EXPORT))
run('/usr/bin/node','--check',str(UI))
write(SERVICE,"""[Unit]
Description=Escapers read-only Discord inventory
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
User=ubuntu
Group=escapers-web
UMask=0027
ExecStart=/usr/bin/node /opt/escapers-server-inventory/exporter.mjs
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=read-only
ReadWritePaths=/var/lib/escapers-server-inventory
TimeoutStartSec=120
""")
write(TIMER,"""[Unit]
Description=Refresh Escapers Discord inventory
[Timer]
OnBootSec=45s
OnUnitActiveSec=5min
AccuracySec=15s
[Install]
WantedBy=timers.target
""")
run('systemctl','daemon-reload')
print('[2/4] Collecting first Discord inventory',flush=True)
try:
    run('systemctl','start','escapers-server-inventory.service')
    snapshot=json.loads((STATE/'inventory.json').read_text())
    site=json.loads(pathlib.Path('/etc/escapers-web/site.json').read_text())
    if snapshot['guild']!=site['guildId']: raise RuntimeError('Guild mismatch')
except Exception:
    print('Inventory failed. Website and bot unchanged. Check: sudo journalctl -u escapers-server-inventory.service -n 15 --no-pager')
    for p in (UI,EXPORT,SERVICE,TIMER): p.unlink(missing_ok=True)
    run('systemctl','daemon-reload')
    raise SystemExit(1)
print('[3/4] Connecting website pages',flush=True)
backup=ROOT/('server.mjs.pre-inventory-'+str(int(time.time())))
shutil.copy2(SERVER,backup)
candidate=ROOT/'.server-inventory-candidate.mjs'
try:
    write(candidate,s)
    run('/usr/bin/node','--check',str(candidate))
    os.replace(candidate,SERVER)
    run('systemctl','restart','escapers-web')
    run('curl','-fsS','--retry','5','--retry-connrefused','--retry-delay','1','--max-time','15','http://127.0.0.1:3000/health')
    run('curl','-fsS','--max-time','10','http://127.0.0.1:3000/health/website')
    run('systemctl','enable','--now','escapers-server-inventory.timer')
except Exception:
    shutil.copy2(backup,SERVER)
    subprocess.run(['systemctl','restart','escapers-web'])
    subprocess.run(['systemctl','disable','--now','escapers-server-inventory.timer'])
    print('Previous website restored. Inventory installation failed.')
    raise SystemExit(1)
finally: candidate.unlink(missing_ok=True)
print('\n[4/4] SUCCESS: Discord inventory pages installed. Sign in again if needed.')
