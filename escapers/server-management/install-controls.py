#!/usr/bin/env python3
# Public source. Credentials are read locally and never printed.
CORE_SOURCE="import http from 'node:http';\nimport fs from 'node:fs';\nconst socket='/run/escapers-server-actions/control.sock';\nconst api='https://discord.com/api/v10';\nconst id=x=>typeof x==='string'&&/^\\d{17,20}$/.test(x);\nclass Refused extends Error {}\nconst requireIt=(v,msg)=>{if(!v)throw new Refused(msg)};\nconst permission=(bits,n)=>(bits&8n)!==0n||(bits&(1n<<BigInt(n)))!==0n;\nconst elevated=[1,2,3,4,5,7,13,17,18,19,22,23,24,25,27,28,29,30,31,33,34,36,37,38,40,41,42,43,44,45,46,47,48,49,50,51,52];\nconst sensitive=bits=>elevated.some(n=>(bits&(1n<<BigInt(n)))!==0n);\nconst clean=(v,min,max)=>typeof v==='string'&&v.length>=min&&v.length<=max&&!/[\\x00-\\x1f\\x7f]/.test(v);\nconst actions={\n 'nickname':{fields:['member','nickname'],permission:27},\n 'role-add':{fields:['member','role'],permission:28},\n 'role-remove':{fields:['member','role'],permission:28},\n 'role-create':{fields:['name','color'],permission:28},\n 'role-rename':{fields:['role','name'],permission:28},\n 'channel-create':{fields:['name','type','parent'],permission:4},\n 'channel-rename':{fields:['channel','name'],permission:4},\n 'timeout':{fields:['member','minutes'],permission:40,confirm:true},\n 'timeout-clear':{fields:['member'],permission:40},\n 'kick':{fields:['member'],permission:1,confirm:true},\n 'ban':{fields:['member'],permission:2,confirm:true},\n 'unban':{fields:['member'],permission:2,confirm:true}\n};\nexport async function execute({action,fields,actor,owner,guild,call,now=Date.now()}){\n requireIt(id(actor)&&id(owner)&&id(guild)&&actor===owner,'Configured server owner required.');\n requireIt(Object.hasOwn(actions,action),'Unknown action.');\n requireIt(fields&&typeof fields==='object'&&!Array.isArray(fields),'Invalid fields.');\n const spec=actions[action], expected=[...spec.fields,...(spec.confirm?['confirm']:[])];\n requireIt(Object.keys(fields).length===expected.length&&expected.every(k=>Object.hasOwn(fields,k)&&typeof fields[k]==='string'),'Invalid fields.');\n if(spec.confirm)requireIt(fields.confirm==='CONFIRM','Type CONFIRM to approve this action.');\n const g='/guilds/'+guild;\n const [server,me,roles]=await Promise.all([call(g),call('/users/@me'),call(g+'/roles')]);\n requireIt(server.id===guild&&server.owner_id===owner&&id(me.id)&&Array.isArray(roles),'Server identity or ownership could not be verified.');\n const own=await call(g+'/members/'+me.id),byId=new Map(roles.map(r=>[r.id,r]));\n const everyone=byId.get(guild);\n requireIt(everyone&&Array.isArray(own.roles),'Bot permissions unavailable.');\n function roleList(member){return [everyone,...member.roles.map(r=>byId.get(r)).filter(Boolean)]}\n function bits(member){return roleList(member).reduce((a,r)=>a|BigInt(r.permissions),0n)}\n function top(member){return Math.max(0,...roleList(member).map(r=>Number(r.position)))}\n const botTop=top(own);\n requireIt(permission(bits(own),spec.permission),'The bot is missing the required Discord permission.');\n const reason='Escapers website owner '+actor+' | '+action;\n const editRole=roleId=>{\n  requireIt(id(roleId)&&roleId!==guild,'Select a valid non-default role.');\n  const role=byId.get(roleId);\n  requireIt(role&&!role.managed&&Number.isFinite(role.position)&&role.position<botTop,'Role is managed or not strictly below the bot.');\n  requireIt(!sensitive(BigInt(role.permissions)),'Privileged roles must be managed directly in Discord.');\n  return role;\n };\n let target=null;\n if(Object.hasOwn(fields,'member')){\n  requireIt(id(fields.member)&&fields.member!==owner&&fields.member!==me.id,'Protected or invalid member.');\n  if(action!=='unban'){\n   target=await call(g+'/members/'+fields.member);\n   requireIt(target.user?.id===fields.member&&!target.user.bot&&Array.isArray(target.roles),'Only current human members are supported.');\n   requireIt(top(target)<botTop&&!sensitive(bits(target)),'Protected member or role hierarchy restriction.');\n  }\n }\n const memberPath=g+'/members/'+fields.member;\n switch(action){\n case 'nickname':\n  requireIt(clean(fields.nickname,0,32),'Nickname must be 0–32 characters.');\n  await call(memberPath,'PATCH',{nick:fields.nickname||null},reason);break;\n case 'role-add':case 'role-remove':\n  editRole(fields.role);\n  await call(memberPath+'/roles/'+fields.role,action==='role-add'?'PUT':'DELETE',undefined,reason);break;\n case 'role-create':\n  requireIt(clean(fields.name.trim(),1,100)&&/^#[0-9a-fA-F]{6}$/.test(fields.color),'Enter a valid role name and colour.');\n  await call(g+'/roles','POST',{name:fields.name.trim(),color:parseInt(fields.color.slice(1),16),permissions:'0',mentionable:false,hoist:false},reason);break;\n case 'role-rename':\n  editRole(fields.role);\n  requireIt(clean(fields.name.trim(),1,100),'Enter a valid role name.');\n  await call(g+'/roles/'+fields.role,'PATCH',{name:fields.name.trim()},reason);break;\n case 'channel-create':{\n  requireIt(clean(fields.name.trim(),1,100)&&['0','2','4'].includes(fields.type),'Select a valid channel name and type.');\n  const body={name:fields.name.trim(),type:Number(fields.type)};\n  if(fields.parent){requireIt(fields.type!=='4'&&id(fields.parent),'Invalid parent category.');const c=await call('/channels/'+fields.parent);requireIt(c.guild_id===guild&&c.type===4,'Category must belong to the configured server.');body.parent_id=fields.parent}\n  await call(g+'/channels','POST',body,reason);break;\n }\n case 'channel-rename':{\n  requireIt(id(fields.channel)&&clean(fields.name.trim(),1,100),'Enter a valid channel ID and name.');\n  const c=await call('/channels/'+fields.channel);\n  requireIt(c.guild_id===guild&&[0,2,4,5,13,15,16].includes(c.type),'Channel must belong to this server and not be a thread.');\n  await call('/channels/'+fields.channel,'PATCH',{name:fields.name.trim()},reason);break;\n }\n case 'timeout':\n  requireIt(['5','10','30','60','1440','10080'].includes(fields.minutes),'Choose a supported timeout duration.');\n  await call(memberPath,'PATCH',{communication_disabled_until:new Date(now+Number(fields.minutes)*60000).toISOString()},reason);break;\n case 'timeout-clear':\n  await call(memberPath,'PATCH',{communication_disabled_until:null},reason);break;\n case 'kick':\n  await call(memberPath,'DELETE',undefined,reason);break;\n case 'ban':\n  await call(g+'/bans/'+fields.member,'PUT',{delete_message_seconds:0},reason);break;\n case 'unban':\n  await call(g+'/bans/'+fields.member,'DELETE',undefined,reason);break;\n }\n return 'Discord confirmed '+action+'. Inventory refreshes every five minutes.';\n}\nfunction requestFactory(token){\n return async(path,method='GET',body,reason)=>{\n  const headers={Authorization:'Bot '+token};\n  if(body!==undefined)headers['Content-Type']='application/json';\n  if(reason)headers['X-Audit-Log-Reason']=encodeURIComponent(reason);\n  const r=await fetch(api+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(9000),redirect:'error'});\n  if(!r.ok)throw new Refused('Discord rejected the request (HTTP '+r.status+'). Check permissions and current server state.');\n  return r.status===204?null:r.json();\n };\n}\nfunction start(){\n const cfg=JSON.parse(fs.readFileSync('/etc/escapers-server-actions.json','utf8'));\n if(!id(cfg.guild)||!id(cfg.owner))throw Error('Invalid deployment configuration');\n let busy=false;\n const server=http.createServer(async(req,res)=>{\n  const reply=(status,message)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify({message}))};\n  if(req.method!=='POST'||req.url!=='/action')return reply(404,'Unavailable.');\n  if(busy)return reply(429,'Another action is in progress.');\n  busy=true;\n  let action='unknown',actor='unknown';\n  try{\n   const bearer=req.headers.authorization||'';\n   requireIt(/^Bearer [A-Za-z0-9._~-]{10,300}$/.test(bearer),'Sign in again.');\n   requireIt(req.headers['content-type']==='application/json','Invalid content type.');\n   const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>4096)return reply(413,'Request is too large.');chunks.push(chunk)}\n   const request=JSON.parse(Buffer.concat(chunks).toString('utf8'));\n   action=Object.hasOwn(actions,request.action)?request.action:'unknown';\n   const response=await fetch(api+'/users/@me',{headers:{Authorization:bearer},signal:AbortSignal.timeout(8000),redirect:'error'});\n   requireIt(response.ok,'Discord sign-in could not be verified.');\n   const user=await response.json();actor=id(user.id)?user.id:'unknown';\n   requireIt(actor===cfg.owner,'Configured server owner required.');\n   const bot=JSON.parse(fs.readFileSync('/home/ubuntu/escapers/app/local-config.json','utf8').replace(/^\\uFEFF/,''));\n   requireIt(String(bot.guildId)===cfg.guild&&typeof bot.token==='string'&&bot.token,'Server configuration changed. Reconfigure before continuing.');\n   const message=await execute({action:request.action,fields:request.fields,actor,owner:cfg.owner,guild:cfg.guild,call:requestFactory(bot.token)});\n   const target=['member','role','channel'].map(k=>request.fields[k]).find(id)||'-';\n   console.log('Website server action success: '+action+' actor='+actor+' target='+target);\n   return reply(200,message);\n  }catch(error){\n   console.warn('Website server action refused or unconfirmed: '+action+' actor='+actor);\n   return reply(error instanceof Refused?400:503,error instanceof Refused?error.message:'Action could not be confirmed. Check Discord before retrying.');\n  }finally{busy=false}\n });\n server.requestTimeout=10000;\n server.headersTimeout=10000;\n server.on('error',()=>{console.error('Control socket failure');process.exitCode=1});\n try{if(fs.lstatSync(socket).isSocket())fs.unlinkSync(socket);else throw Error('Unexpected socket path')}catch(e){if(e.code!=='ENOENT')throw e}\n server.listen(socket,()=>{fs.chmodSync(socket,0o660);console.log('Owner-only Discord controls ready')});\n}\nif(process.argv[1]&&process.argv[1].endsWith('/control.mjs'))start();\n"
VIEW_SOURCE="import http from 'node:http';\nconst socket='/run/escapers-server-actions/control.sock';\nconst definitions=[\n ['Members','/discord-members',[\n  ['nickname','Change nickname',[['member','Member ID'],['nickname','New nickname (blank resets it)']]],\n  ['role-add','Assign ordinary role',[['member','Member ID'],['role','Role ID']]],\n  ['role-remove','Remove ordinary role',[['member','Member ID'],['role','Role ID']]]]],\n ['Roles','/discord-roles',[\n  ['role-create','Create role with no permissions',[['name','Role name'],['color','Role colour','color']]],\n  ['role-rename','Rename ordinary role',[['role','Role ID'],['name','New name']]]]],\n ['Channels','/discord-channels',[\n  ['channel-create','Create channel',[['name','Channel name'],['type','Channel type','type'],['parent','Category ID (optional)']]],\n  ['channel-rename','Rename channel',[['channel','Channel ID'],['name','New name']]]]],\n ['Moderation','/discord-moderation',[\n  ['timeout','Timeout member',[['member','Member ID'],['minutes','Duration','minutes']],true],\n  ['timeout-clear','Remove timeout',[['member','Member ID']]],\n  ['kick','Kick member',[['member','Member ID']],true],\n  ['ban','Ban member without deleting messages',[['member','Member ID']],true],\n  ['unban','Unban by user ID',[['member','User ID']],true]]]\n];\nconst css='<style>.sc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr));gap:14px}.sc-grid section{background:#17171a;border:1px solid #39332a;border-radius:14px;padding:16px}.sc-grid details{border-top:1px solid #39332a;padding:12px 0}.sc-grid summary{cursor:pointer;font-weight:650;color:#e1bb75}.sc-grid form{display:grid;gap:10px;padding-top:12px}.sc-grid label{display:grid;gap:5px;color:#c4beb5;font-size:.88rem}.sc-grid input,.sc-grid select{box-sizing:border-box;width:100%;min-width:0;color:#f1eee8;background:#111113;border:1px solid #625038;border-radius:8px;padding:10px}.sc-grid button,.sc-link{background:#e1bb75;color:#241a0c;border-radius:8px;padding:10px 14px}.sc-grid .sc-danger{background:#a84444;color:#fff}.sc-note{padding:12px;background:#231f17;border:1px solid #655032;border-radius:8px;color:#e1bb75}.sc-grid a{background:#30271b;color:#e1bb75;padding:8px 10px}.sc-back{margin-bottom:12px}</style>';\nconst options=(items)=>items.map(([v,t])=>'<option value=\"'+v+'\">'+t+'</option>').join('');\nfunction field([name,label,type]){\n let input;\n if(type==='type')input='<select name=\"'+name+'\">'+options([['0','Text'],['2','Voice'],['4','Category']])+'</select>';\n else if(type==='minutes')input='<select name=\"'+name+'\">'+options([['5','5 minutes'],['10','10 minutes'],['30','30 minutes'],['60','1 hour'],['1440','1 day'],['10080','7 days']])+'</select>';\n else if(type==='color')input='<input name=\"'+name+'\" type=\"color\" value=\"#e1bb75\" required>';\n else{const optional=name==='parent'||name==='nickname',isId=['member','role','channel','parent'].includes(name);input='<input name=\"'+name+'\" maxlength=\"'+(isId?20:name==='nickname'?32:100)+'\" '+(isId?'inputmode=\"numeric\" pattern=\"[0-9]{17,20}\" ':'')+(optional?'':'required')+'>'}\n return '<label>'+label+input+'</label>';\n}\nexport function controlLink(){return css+'<section class=\"card\"><h2>Server controls</h2><p>Owner-only management for your configured Discord server.</p><a class=\"sc-link\" href=\"/discord-controls\">Open server controls</a></section>'}\nexport function renderControls({csrf,notice,esc}){\n const sections=definitions.map(([title,href,items])=>'<section><h2>'+title+'</h2><p><a href=\"'+href+'\">Open inventory and find IDs</a></p>'+items.map(([action,label,fields,danger])=>'<details><summary>'+label+'</summary><form method=\"post\" action=\"/discord-controls\"><input type=\"hidden\" name=\"csrf\" value=\"'+esc(csrf)+'\"><input type=\"hidden\" name=\"action\" value=\"'+action+'\">'+fields.map(field).join('')+(danger?'<label>Type CONFIRM to approve<input name=\"confirm\" required pattern=\"CONFIRM\" autocomplete=\"off\"></label>':'')+'<button type=\"submit\"'+(danger?' class=\"sc-danger\"':'')+'>'+label+'</button></form></details>').join('')+'</section>').join('');\n return css+'<a class=\"sc-back\" href=\"/\">Overview</a><h1>Discord server controls</h1><p class=\"sc-note\">Test-server owner only. IDs are checked against the configured server and current bot permissions. Privileged roles and members are protected. All actions are live; check the target carefully. The inventory can take five minutes to refresh.</p>'+(notice?'<p class=\"sc-note\" role=\"status\">'+esc(notice)+'</p>':'')+'<div class=\"sc-grid\">'+sections+'</div><p>Role permissions, channel access overwrites and deletions are not supported in this release. Use Discord for those settings.</p>';\n}\nexport function sendControl(token,action,fields){\n return new Promise((resolve,reject)=>{\n  const body=JSON.stringify({action,fields});\n  const request=http.request({socketPath:socket,path:'/action',method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)},signal:AbortSignal.timeout(65000)},async response=>{\n   try{const parts=[];let length=0;for await(const chunk of response){length+=chunk.length;if(length>2048)throw Error();parts.push(chunk)}const {message}=JSON.parse(Buffer.concat(parts).toString('utf8'));if(typeof message!=='string')throw Error();resolve(message)}catch(e){reject(e)}\n  });\n  request.on('error',reject);request.end(body);\n });\n}\n"
import os, pathlib, shutil, subprocess, tempfile, json, time
ROOT=pathlib.Path('/opt/escapers-updater')
SERVER=ROOT/'server.mjs'
VIEW=ROOT/'server-controls.mjs'
DIR=pathlib.Path('/opt/escapers-server-actions')
CORE=DIR/'control.mjs'
CONF=pathlib.Path('/etc/escapers-server-actions.json')
UNIT=pathlib.Path('/etc/systemd/system/escapers-server-actions.service')
def run(*args): subprocess.run(args,check=True)
def write(p,data,mode=0o644):
    fd,tmp=tempfile.mkstemp(prefix='.'+p.name+'.',dir=p.parent)
    try:
        with os.fdopen(fd,'w',encoding='utf-8') as f: f.write(data)
        os.chmod(tmp,mode)
        os.replace(tmp,p)
    finally:
        if os.path.exists(tmp): os.unlink(tmp)
def patch(s,old,new):
    if s.count(old)!=1: raise SystemExit('Website source differs from expected version; no changes applied.')
    return s.replace(old,new,1)
if os.geteuid()!=0: raise SystemExit('Run with sudo.')
original=SERVER.read_text()
if not (ROOT/'server-inventory.mjs').is_file(): raise SystemExit('Install and verify the server inventory first.')
if any(p.exists() for p in (VIEW,CORE,CONF,UNIT)): raise SystemExit('Previous control files exist; inspect before retrying.')
site=json.loads(pathlib.Path('/etc/escapers-web/site.json').read_text())
bot=json.loads(pathlib.Path('/home/ubuntu/escapers/app/local-config.json').read_text(encoding='utf-8-sig'))
if str(site['guildId'])!=str(bot['guildId']): raise SystemExit('Bot and website guilds do not match.')
s=patch(original,"import { inventoryLinks, renderInventory } from './server-inventory.mjs';","import { inventoryLinks, renderInventory } from './server-inventory.mjs';\nimport { controlLink, renderControls, sendControl } from './server-controls.mjs';")
s=patch(s,"    const manageRoute = req.method === 'POST' && url.pathname === '/manage';","    const manageRoute = req.method === 'POST' && url.pathname === '/manage';\n    const controlRoute = url.pathname === '/discord-controls';")
s=patch(s,"if (!updateRoute && !manageRoute && (req.method", "if (!updateRoute && !manageRoute && !controlRoute && (req.method")
s=patch(s,"    if (req.method === 'GET') {\n      const inventory = renderInventory", """    if (controlRoute) {
      if (!owner) return page(res,'Configured server owner required.',403);
      if (req.method === 'GET') {
        const notice=session.serverControlNotice;
        delete session.serverControlNotice;
        return page(res,renderControls({csrf:session.csrf,notice,esc}));
      }
      if (req.method !== 'POST') return page(res,'Method not allowed.',405);
      if (req.headers.origin!==origin || req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')
        return page(res,'Invalid request.',403);
      const form=await readManagementForm(req);
      if (!form) return page(res,'Invalid or oversized form.',400);
      const {csrf,action,...fields}=form;
      if (typeof csrf!=='string'||!/^[a-f0-9]{64}$/.test(csrf)||!crypto.timingSafeEqual(Buffer.from(csrf),Buffer.from(session.csrf)))
        return page(res,'Refresh and try again.',403);
      try { session.serverControlNotice=await sendControl(session.token,action,fields); }
      catch { session.serverControlNotice='Could not confirm action. Check Discord before retrying.'; }
      return redirect(res,'/discord-controls');
    }
    if (req.method === 'GET') {
      const inventory = renderInventory""")
s=patch(s,'      '+chr(36)+'{inventoryLinks()}','      '+chr(36)+'{inventoryLinks()}\n      '+chr(36)+"{owner ? controlLink() : ''}")
print('[1/4] Creating isolated owner-only control service',flush=True)
run('install','-d','-o','root','-g','root','-m','0755',str(DIR))
write(CORE,CORE_SOURCE)
write(VIEW,VIEW_SOURCE)
write(CONF,json.dumps({'owner':str(site['ownerId']),'guild':str(site['guildId'])})+'\n')
run('/usr/bin/node','--check',str(CORE))
run('/usr/bin/node','--check',str(VIEW))
write(UNIT,"""[Unit]
Description=Escapers owner-only Discord server controls
After=network-online.target
Wants=network-online.target
[Service]
User=ubuntu
Group=escapers-web
RuntimeDirectory=escapers-server-actions
RuntimeDirectoryMode=0750
UMask=0027
ExecStart=/usr/bin/node /opt/escapers-server-actions/control.mjs
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=read-only
[Install]
WantedBy=multi-user.target
""")
backup=ROOT/('server.mjs.pre-controls-'+str(int(time.time())))
shutil.copy2(SERVER,backup)
candidate=ROOT/'.server-controls-candidate.mjs'
try:
    print('[2/4] Checking control service and socket',flush=True)
    run('systemctl','daemon-reload')
    run('systemctl','enable','--now','escapers-server-actions')
    socket=pathlib.Path('/run/escapers-server-actions/control.sock')
    for i in range(30):
        if socket.is_socket(): break
        time.sleep(.2)
    if not socket.is_socket(): raise RuntimeError('Control socket not ready')
    check=subprocess.run(['runuser','-u','escapers-web','--','curl','-sS','--max-time','5','--unix-socket',str(socket),'-o','/dev/null','-w','%{http_code}','http://localhost/health'],check=True,capture_output=True,text=True)
    if check.stdout!='404': raise RuntimeError('Control socket access check failed')
    print('[3/4] Connecting website to controls',flush=True)
    write(candidate,s)
    run('/usr/bin/node','--check',str(candidate))
    os.replace(candidate,SERVER)
    run('systemctl','restart','escapers-web')
    run('curl','-fsS','--retry','5','--retry-connrefused','--retry-delay','1','--max-time','15','http://127.0.0.1:3000/health')
    run('curl','-fsS','--max-time','10','http://127.0.0.1:3000/health/website')
except Exception:
    shutil.copy2(backup,SERVER)
    subprocess.run(['systemctl','restart','escapers-web'])
    subprocess.run(['systemctl','disable','--now','escapers-server-actions'])
    for p in (VIEW,CORE,CONF,UNIT): p.unlink(missing_ok=True)
    subprocess.run(['systemctl','daemon-reload'])
    print('Previous website restored. No Discord changes were made.')
    raise SystemExit(1)
finally: candidate.unlink(missing_ok=True)
print('\n[4/4] SUCCESS: Owner-only Discord server controls installed. Sign in again.')
