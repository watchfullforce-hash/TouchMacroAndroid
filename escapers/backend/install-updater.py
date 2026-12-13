#!/usr/bin/python3
"""One-time bootstrap. Fixed paths; no remotely supplied root commands."""
import json, os, pathlib, pwd, shutil, stat, subprocess, tempfile, time
RUNNER_SOURCE="#!/usr/bin/python3\n\"\"\"Fixed privileged installer. Only known JS files; never executes release code as root.\"\"\"\nimport hashlib\nimport json\nimport os\nfrom pathlib import Path\nimport pwd\nimport re\nimport shutil\nimport signal\nimport stat\nimport subprocess\nimport tempfile\nimport time\n\nROOT=Path('/var/lib/escapers-backend-release')\nREQUEST=ROOT/'queue/request'\nSTATUS=ROOT/'status/result.json'\nINSTALLED=ROOT/'installed.json'\nTX=ROOT/'transaction'\nREPO='https://github.com/watchfullforce-hash/TouchMacroAndroid.git'\nBRANCH='refs/heads/escapers-updates'\nVERSION=r'[0-9]{1,9}\\.[0-9]{1,9}\\.[0-9]{1,9}'\nFILES={\n 'server.mjs':Path('/opt/escapers-updater/server.mjs'),\n 'server-controls.mjs':Path('/opt/escapers-updater/server-controls.mjs'),\n 'server-inventory.mjs':Path('/opt/escapers-updater/server-inventory.mjs'),\n 'combined-update.js':Path('/opt/escapers-updater/combined-update.js'),\n 'control.mjs':Path('/opt/escapers-server-actions/control.mjs'),\n 'exporter.mjs':Path('/opt/escapers-server-inventory/exporter.mjs'),\n 'export.mjs':Path('/opt/escapers-clan-events/export.mjs'),\n}\nENV={'PATH':'/usr/bin:/bin','HOME':'/','LANG':'C.UTF-8','GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':'/dev/null','GIT_TERMINAL_PROMPT':'0'}\nos.umask(0o077)\n\ndef run(*args,timeout=30):\n    return subprocess.run(args,stdin=subprocess.DEVNULL,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,cwd='/',env=ENV,timeout=timeout,check=True).stdout\n\ndef sync_dir(p):\n    fd=os.open(p,os.O_RDONLY|os.O_DIRECTORY)\n    try: os.fsync(fd)\n    finally: os.close(fd)\n\ndef write(p,data,mode=0o600):\n    fd,tmp=tempfile.mkstemp(prefix='.'+p.name+'.',dir=p.parent)\n    try:\n        with os.fdopen(fd,'wb') as f:\n            f.write(data)\n            f.flush()\n            os.fchmod(f.fileno(),mode)\n            os.fsync(f.fileno())\n        os.replace(tmp,p)\n        sync_dir(p.parent)\n    finally:\n        Path(tmp).unlink(missing_ok=True)\n\ndef put(p,obj,mode=0o600):\n    write(p,json.dumps(obj,sort_keys=True).encode(),mode)\n\ndef read(p):\n    return json.loads(p.read_bytes())\n\ndef safe_target(p):\n    for directory in p.parents:\n        info=directory.lstat()\n        if not stat.S_ISDIR(info.st_mode) or info.st_uid!=0 or info.st_mode&0o022:\n            raise ValueError('Unsafe install directory')\n    info=p.lstat()\n    if not stat.S_ISREG(info.st_mode) or info.st_uid!=0 or info.st_mode&0o022:\n        raise ValueError('Unsafe install target')\n\ndef version(v):\n    if not isinstance(v,str) or not re.fullmatch(VERSION,v):\n        raise ValueError('Invalid version')\n    return tuple(map(int,v.split('.')))\n\ndef get_manifest(current):\n    output=run('/usr/bin/git','ls-remote','--exit-code',REPO,BRANCH,timeout=25).decode().split()\n    if len(output)!=2 or output[1]!=BRANCH or not re.fullmatch(r'[0-9a-f]{40}',output[0]):\n        raise ValueError('Invalid release commit')\n    base='https://raw.githubusercontent.com/watchfullforce-hash/TouchMacroAndroid/'+output[0]+'/escapers/backend/'\n    def download(relative,limit):\n        data=run('/usr/bin/curl','--disable','--fail','--silent','--proto','=https','--max-time','20','--max-filesize',str(limit),base+relative,timeout=25)\n        if len(data)>limit: raise ValueError('Release exceeds size limit')\n        return data\n    manifest=json.loads(download('manifest.json',16384))\n    target=manifest['version']\n    version(target)\n    entries=manifest['files']\n    if not isinstance(entries,dict) or not entries or not set(entries)<=FILES.keys():\n        raise ValueError('Unexpected release file')\n    if not set(current['files'])<=entries.keys():\n        raise ValueError('Noncumulative release')\n    for name,entry in entries.items():\n        if not isinstance(entry,dict) or set(entry)!={'sha256','size'} or not isinstance(entry['sha256'],str) or not re.fullmatch(r'[0-9a-f]{64}',entry['sha256']) or type(entry['size']) is not int or not 0<entry['size']<=524288:\n            raise ValueError('Invalid file metadata')\n    return manifest,download\n\ndef as_web(*args,timeout=30):\n    u=pwd.getpwnam('escapers-web')\n    return run('/usr/bin/setpriv','--reuid='+str(u.pw_uid),'--regid='+str(u.pw_gid),'--clear-groups',*args,timeout=timeout)\n\ndef service(action,name,timeout=90):\n    run('/usr/bin/systemctl','--no-ask-password',action,name,timeout=timeout)\n\ndef website_health():\n    for attempt in range(25):\n        try:\n            args=('/usr/bin/curl','--disable','--noproxy','*','--silent','--fail','--max-time','3')\n            if run(*args,'http://127.0.0.1:3000/health',timeout=5)!=b'OK': raise ValueError()\n            value=run(*args,'http://127.0.0.1:3000/health/website',timeout=5).decode()\n            version(value)\n            return\n        except Exception:\n            time.sleep(1)\n    raise RuntimeError('Website health check failed')\n\ndef actions_health():\n    for attempt in range(20):\n        try:\n            service('is-active','escapers-server-actions.service',timeout=5)\n            status=as_web('/usr/bin/curl','--disable','--silent','--max-time','3','--unix-socket','/run/escapers-server-actions/control.sock','-o','/dev/null','-w','%{http_code}','http://localhost/health',timeout=5)\n            if status==b'404': return\n        except Exception: pass\n        time.sleep(1)\n    raise RuntimeError('Management socket check failed')\n\ndef restart(names):\n    if 'control.mjs' in names:\n        service('restart','escapers-server-actions.service')\n    if 'exporter.mjs' in names:\n        service('start','escapers-server-inventory.service',timeout=125)\n    if 'export.mjs' in names:\n        service('start','escapers-clan-events.service',timeout=125)\n    if any(n in names for n in ('server.mjs','server-controls.mjs','server-inventory.mjs','combined-update.js')):\n        service('restart','escapers-web.service')\n    website_health()\n    actions_health()\n\ndef finish_transaction():\n    TX.rename(ROOT/('backup-'+str(time.time_ns())))\n    sync_dir(ROOT)\n    # Retain the three most recent private backend backups.\n    backups=sorted(ROOT.glob('backup-*'),key=lambda p:p.name,reverse=True)\n    for old in backups[3:]:\n        if old.is_dir() and not old.is_symlink(): shutil.rmtree(old)\n\ndef restore():\n    previous=read(TX/'previous.json')\n    names=previous['names']\n    if not names or not set(names)<=FILES.keys(): raise ValueError('Invalid recovery record')\n    for name in names:\n        safe_target(FILES[name])\n        write(FILES[name],(TX/name).read_bytes(),0o644)\n    restart(names)\n    put(INSTALLED,previous['installed'])\n    finish_transaction()\n    return previous['installed']\n\ndef update():\n    current=read(INSTALLED)\n    step=0\n    def report(state,message):\n        put(STATUS,dict(state=state,stage=step,version=current['version'],updatedAt=time.time_ns()//1000000,message=message),0o644)\n        print('Backend: '+state+' stage '+str(step),flush=True)\n    try:\n        if TX.exists():\n            report('rollback','Recovering interrupted backend update.')\n            current=restore()\n            report('restored','Previous backend restored. Press Update Everything to retry.')\n            return 1\n        step=1\n        report('running','Checking the pinned GitHub release.')\n        manifest,download=get_manifest(current)\n        target=manifest['version']\n        if version(target)<=version(current['version']):\n            report('current','Backend is up to date.')\n            return 0\n        step=2\n        report('running','Verifying release files and checksums.')\n        with tempfile.TemporaryDirectory(prefix='candidate-',dir=ROOT) as tmp:\n            candidate=Path(tmp)\n            candidate.chmod(0o755)\n            names=list(manifest['files'])\n            for name,entry in manifest['files'].items():\n                safe_target(FILES[name])\n                data=download('files/'+name,entry['size'])\n                if len(data)!=entry['size'] or hashlib.sha256(data).hexdigest()!=entry['sha256']:\n                    raise ValueError('Checksum mismatch')\n                write(candidate/name,data,0o644)\n            step=3\n            report('running','Checking JavaScript syntax under a restricted account.')\n            for name in names:\n                as_web('/usr/bin/node','--check',str(candidate/name),timeout=15)\n            step=4\n            report('running','Backing up current backend files.')\n            with tempfile.TemporaryDirectory(prefix='checkpoint-',dir=ROOT) as cp:\n                checkpoint=Path(cp)\n                saved=checkpoint/'saved'\n                saved.mkdir(mode=0o700)\n                for name in names:\n                    write(saved/name,FILES[name].read_bytes())\n                put(saved/'previous.json',{'installed':current,'names':names})\n                saved.rename(TX)\n                sync_dir(ROOT)\n            step=5\n            report('running','Installing approved files and checking services.')\n            for name in names:\n                write(FILES[name],(candidate/name).read_bytes(),0o644)\n            restart(names)\n            current={'version':target,'files':names}\n            put(INSTALLED,current)\n            finish_transaction()\n            report('success','Backend installed and health checks passed. Sign in again if needed.')\n            return 0\n    except Exception as exc:\n        print('Backend update failed at stage '+str(step)+' ('+type(exc).__name__+').',flush=True)\n        if TX.exists():\n            report('rollback','Health check or installation failed; restoring previous files.')\n            try:\n                current=restore()\n                report('restored','Previous backend restored after update failure at stage '+str(step)+'.')\n            except Exception:\n                report('recovery_failed','Recovery could not be confirmed. Contact the server operator.')\n        else:\n            report('failed','Backend update stopped at stage '+str(step)+' ('+type(exc).__name__+'). No pending transaction.')\n        return 1\n    finally:\n        REQUEST.unlink(missing_ok=True)\n\ndef interrupted(_sig,_frame):\n    raise RuntimeError('Interrupted')\n\nif __name__=='__main__':\n    signal.signal(signal.SIGTERM,interrupted)\n    if os.path.lexists(REQUEST):\n        raise SystemExit(update())\n"
P=pathlib.Path
WEB=P('/opt/escapers-updater/server.mjs')
JS=P('/opt/escapers-updater/combined-update.js')
COMBINED=P('/opt/escapers-update-all/runner.py')
ROOT=P('/var/lib/escapers-backend-release')
DIR=P('/opt/escapers-backend-release')
SERVICE=P('/etc/systemd/system/escapers-backend-release.service')
PATHUNIT=P('/etc/systemd/system/escapers-backend-release.path')
DROP=P('/etc/systemd/system/escapers-update-all.service.d/90-backend-release.conf')
def run(*args,timeout=120):
    return subprocess.run(args,check=True,timeout=timeout,stdin=subprocess.DEVNULL)
def active(unit):
    return subprocess.run(['/usr/bin/systemctl','is-active','--quiet',unit]).returncode==0
def write(p,data,mode=0o644):
    fd,tmp=tempfile.mkstemp(prefix='.'+p.name+'.',dir=p.parent)
    try:
        with os.fdopen(fd,'wb') as f:
            f.write(data.encode() if isinstance(data,str) else data)
            f.flush()
            os.fchmod(f.fileno(),mode)
            os.fsync(f.fileno())
        os.replace(tmp,p)
    finally:
        P(tmp).unlink(missing_ok=True)
def patch(s,a,b):
    if s.count(a)!=1: raise RuntimeError('Installed source differs at expected integration point.')
    return s.replace(a,b,1)
if os.geteuid()!=0: raise SystemExit('Run with sudo.')
if any(p.exists() for p in (ROOT,DIR,SERVICE,PATHUNIT,DROP)):
    raise SystemExit('Backend updater files already exist. No changes made.')
for p in (WEB,JS,COMBINED,P('/opt/escapers-updater/server-controls.mjs'),P('/opt/escapers-server-actions/control.mjs')):
    info=p.lstat()
    if not stat.S_ISREG(info.st_mode) or info.st_uid!=0 or info.st_mode&0o022:
        raise SystemExit('Unexpected source file permissions. No changes made.')
web=WEB.read_text()
js=JS.read_text()
combined=COMBINED.read_text()
web=patch(web,"renderControls({csrf:session.csrf,notice,esc})","renderControls({csrf:session.csrf,notice,esc,guild:guildId})")
web=patch(web,'''            <section data-component="Website"><h2>Website</h2><p>Waiting for check</p>
              <progress max="4" value="0" aria-label="Website update progress"></progress></section>''','''            <section data-component="Website"><h2>Website</h2><p>Waiting for check</p>
              <progress max="4" value="0" aria-label="Website update progress"></progress></section>
            <section data-component="Backend"><h2>Backend &amp; management</h2><p>Waiting for check</p>
              <progress max="5" value="0" aria-label="Backend update progress"></progress></section>''')
web=patch(web,'''          </div>
        </section><script src="/website-update.js" defer></script>''','''          </div>
          <p>Backend updates may restart the website. Sign in again and reopen this page to see the result.</p>
          <details><summary>Update diagnostics</summary><textarea id="update-diagnostics" readonly rows="8" style="width:100%;background:#101113;color:#eee;border:1px solid #4b4030;padding:10px"></textarea><button type="button" id="copy-diagnostics">Copy diagnostics</button></details>
        </section><script src="/website-update.js" defer></script>''')
js=patch(js,"  Website: ['Check GitHub','Download and verify','Validate website','Apply and check'],","  Website: ['Check GitHub','Download and verify','Validate website','Apply and check'],\n  Backend: ['Check GitHub','Verify release files','Check syntax','Back up backend','Install and check'],")
js=patch(js,"const component = status.stage === 2 ? 'website' : 'bot';","const component = status.stage === 3 ? 'backend' : status.stage === 2 ? 'website' : 'bot';")
js=patch(js,"  idle:'Ready to check the bot and website.',","  idle:'Ready to check the bot, website and backend.',")
js=patch(js,"  current:'The bot and website are up to date.',","  current:'All components are up to date.',")
js=patch(js,"  success:'Both updates finished.',","  success:'All component updates finished.',")
js=patch(js,"    output.textContent = info ? [label,info.version && 'v'+info.version].filter(Boolean).join(' · ') : 'Waiting for check';","    output.textContent = info ? [label,info.version && 'v'+info.version,info.message].filter(Boolean).join(' · ') : 'Waiting for check';")
js=patch(js,"  if (button.disabled) timer = setTimeout(refresh,4000);","  const diagnostics=panel.querySelector('#update-diagnostics');\n  if(diagnostics)diagnostics.value=JSON.stringify(status,null,2);\n  if (button.disabled) timer = setTimeout(refresh,4000);")
js=patch(js,"button.addEventListener('click',async () => {","panel.querySelector('#copy-diagnostics')?.addEventListener('click',async()=>{\n const d=panel.querySelector('#update-diagnostics');\n try{await navigator.clipboard.writeText(d.value)}catch{d.focus();d.select()}\n});\nbutton.addEventListener('click',async () => {")
js=patch(js,"    meter.value = info?.state === 'success' ? labels.length : (info?.stage ?? 0);","    meter.value = ['success','current'].includes(info?.state) ? labels.length : (info?.stage ?? 0);")
combined=patch(combined,"    ('Website', Path('/var/lib/escapers-web-release')),","    ('Website', Path('/var/lib/escapers-web-release')),\n    ('Backend', Path('/var/lib/escapers-backend-release')),")
combined=patch(combined,"(28*60 if name == 'Bot' else 4*60)","(28*60 if name == 'Bot' else 8*60 if name == 'Backend' else 4*60)")
combined=patch(combined,"                    shown = {key:status[key] for key in ('state','stage','version')}","                    shown = {key:status[key] for key in ('state','stage','version')}\n                    if name == 'Backend' and isinstance(status.get('message'),str):\n                        shown['message']=status['message'][:300]")
compile(combined,str(COMBINED),'exec')
compile(RUNNER_SOURCE,'backend-runner.py','exec')
queue_paths=[P('/var/lib/escapers-updater/queue/request'),P('/var/lib/escapers-web-release/queue/request'),P('/var/lib/escapers-update-all/queue/request')]
units=['escapers-bot-update.service','escapers-site-release.service','escapers-update-all.service']
if any(os.path.lexists(p) for p in queue_paths) or any(active(u) for u in units):
    raise SystemExit('Another update is in progress. Run this installer once it has finished.')
backup=P(tempfile.mkdtemp(prefix='escapers-backend-bootstrap-',dir='/var/backups'))
for name,p in [('server.mjs',WEB),('combined-update.js',JS),('runner.py',COMBINED)]:
    shutil.copy2(p,backup/name)
path_was_active=active('escapers-update-all.path')
changed=False
print('[1/5] Backed up existing updater',flush=True)
try:
    run('/usr/bin/systemctl','stop','escapers-update-all.path')
    if any(os.path.lexists(p) for p in queue_paths) or any(active(u) for u in units):
        raise RuntimeError('Another update started. Try again after it completes.')
    DIR.mkdir(mode=0o755)
    ROOT.mkdir(mode=0o755)
    (ROOT/'status').mkdir(mode=0o755)
    for directory in (DIR,ROOT,ROOT/'status'): directory.chmod(0o755)
    (ROOT/'queue').mkdir(mode=0o770)
    os.chown(ROOT/'queue',0,pwd.getpwnam('escapers-update-all').pw_gid)
    (ROOT/'queue').chmod(0o2770)
    write(ROOT/'installed.json',json.dumps({'version':'0.0.0','files':[]}),0o600)
    write(ROOT/'status/result.json',json.dumps({'state':'idle','stage':0,'version':'0.0.0','updatedAt':int(time.time()*1000),'message':'Ready for the first backend release.'}))
    write(DIR/'runner.py',RUNNER_SOURCE)
    print('[2/5] Installed fixed backend release worker',flush=True)
    write(SERVICE,'''[Unit]
Description=Escapers fixed backend release installer
After=network-online.target
Wants=network-online.target
[Service]
Type=oneshot
User=root
Group=root
ExecStart=/usr/bin/python3 /opt/escapers-backend-release/runner.py
TimeoutStartSec=7min
UMask=0077
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
NoNewPrivileges=true
ReadWritePaths=/var/lib/escapers-backend-release /opt/escapers-updater /opt/escapers-server-actions /opt/escapers-server-inventory /opt/escapers-clan-events
''')
    write(PATHUNIT,'''[Unit]
Description=Watch for Escapers backend release requests
[Path]
PathExists=/var/lib/escapers-backend-release/queue/request
Unit=escapers-backend-release.service
[Install]
WantedBy=multi-user.target
''')
    DROP.parent.mkdir(mode=0o755,exist_ok=True)
    write(DROP,'''[Service]
ReadWritePaths=/var/lib/escapers-backend-release/queue
TimeoutStartSec=45min
''')
    # Verify candidate syntax before replacing live sources.
    with tempfile.TemporaryDirectory(prefix='validate-',dir=DIR) as tmp:
        td=P(tmp)
        td.chmod(0o755)
        write(td/'server.mjs',web)
        write(td/'combined-update.js',js)
        user=pwd.getpwnam('escapers-web')
        for p in (td/'server.mjs',td/'combined-update.js'):
            run('/usr/bin/setpriv','--reuid='+str(user.pw_uid),'--regid='+str(user.pw_gid),'--clear-groups','/usr/bin/node','--check',str(p),timeout=15)
    print('[3/5] Connecting third update stage and diagnostics',flush=True)
    changed=True
    write(WEB,web)
    write(JS,js)
    write(COMBINED,combined)
    run('/usr/bin/systemctl','daemon-reload')
    run('/usr/bin/systemctl','enable','--now','escapers-backend-release.path')
    run('/usr/bin/systemctl','restart','escapers-web.service')
    print('[4/5] Checking website and queue permissions',flush=True)
    run('/usr/bin/curl','--disable','-fsS','--retry','8','--retry-connrefused','--retry-delay','1','--max-time','15','http://127.0.0.1:3000/health')
    run('/usr/bin/curl','--disable','-fsS','--max-time','10','http://127.0.0.1:3000/health/website')
    u=pwd.getpwnam('escapers-update-all')
    run('/usr/bin/setpriv','--reuid='+str(u.pw_uid),'--regid='+str(u.pw_gid),'--clear-groups','/usr/bin/test','-w',str(ROOT/'queue'))
    run('/usr/bin/systemctl','start','escapers-update-all.path')
except Exception as e:
    print('Installation failed ('+type(e).__name__+'). Restoring original updater.',flush=True)
    subprocess.run(['/usr/bin/systemctl','disable','--now','escapers-backend-release.path'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    if changed:
        for name,p in [('server.mjs',WEB),('combined-update.js',JS),('runner.py',COMBINED)]:
            shutil.copy2(backup/name,p)
    for p in (SERVICE,PATHUNIT,DROP): p.unlink(missing_ok=True)
    for p in (ROOT,DIR):
        if p.exists(): shutil.rmtree(p)
    subprocess.run(['/usr/bin/systemctl','daemon-reload'])
    if changed: subprocess.run(['/usr/bin/systemctl','restart','escapers-web.service'])
    if path_was_active: subprocess.run(['/usr/bin/systemctl','start','escapers-update-all.path'])
    raise SystemExit(1)
print('\n[5/5] SUCCESS: Update Everything now includes backend releases. Sign in again, open Website updates and press Update Everything.',flush=True)
print('Private backup: '+str(backup))
