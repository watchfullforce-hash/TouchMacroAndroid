import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {featureStatusRows,renderFeatureCards,routes as featureRoutes} from './feature.mjs';
const require=createRequire(import.meta.url);
const {JSDOM}=require(process.env.ESCAPERS_UI_DEPS+'/node_modules/jsdom');
const source=fs.readFileSync(new URL('../backend/files/server.mjs',import.meta.url),'utf8');
const part=source.slice(source.indexOf('const portalGroups='),source.indexOf('function updateStatus('));
const {portalControlsScript,portalMenuScript,page,servePortalAsset,portalAssetVersions}=new Function('esc',part+'\nreturn {portalControlsScript,portalMenuScript,page,servePortalAsset,portalAssetVersions};')(s=>String(s??''));
const make=(html,openPanels=true)=>{const dom=new JSDOM('<main>'+html+'</main>',{runScripts:'outside-only',url:'https://example.test/'});if(openPanels)for(const d of dom.window.document.querySelectorAll('details'))d.open=true;dom.window.eval(portalControlsScript);return dom};
const wrap=(action,fields,path='/manage')=>'<form method="post" action="'+path+'"><input type="hidden" name="action" value="'+action+'"><input type="hidden" name="csrf" value="token">'+fields+'<button type="submit">Save</button></form>';
const binary=(name,value=0)=>'<label>Feature <select name="'+name+'"><option value="0"'+(value===0?' selected':'')+'>Disabled</option><option value="1"'+(value===1?' selected':'')+'>Enabled</option></select></label>';
const confirm='<label>Type CONFIRM<input name="confirm" required pattern="CONFIRM"></label>';
test('redesigned feature library combines category, text, and status filters',()=>{
 const now=Date.now(),snapshot={generated:now,schema:1,weekly:{enabled:1}};
 const controls='<input id="feature-status-search" type="search" hidden><select id="feature-status-filter" hidden><option value="all">All</option><option value="on">Enabled</option></select><button data-feature-category-pick="Clan" hidden>Clan</button><p id="feature-status-count"></p>';
 const dom=make(controls+renderFeatureCards({rows:featureStatusRows(snapshot,false,now),snapshot,esc:String}));
 const w=dom.window,d=w.document;
 d.querySelector('[data-feature-category-pick]').click();
 assert.ok([...d.querySelectorAll('[data-feature-state]:not([hidden])')].every(row=>row.dataset.featureCategory==='Clan'));
 const search=d.querySelector('input[type=search]'),status=d.querySelector('select');
 search.value='reports';search.dispatchEvent(new w.Event('input'));
 status.value='on';status.dispatchEvent(new w.Event('change'));
 assert.deepEqual([...d.querySelectorAll('[data-feature-state]:not([hidden]) h3')].map(h=>h.textContent),['Weekly reports']);
 dom.window.close();
});
test('focused Welcome settings previews edits and preserves the existing submit fields',()=>{
 const guild='123456789012345678',channel='123456789012345679';
 const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
 const reader=path=>JSON.stringify(path.endsWith('/admin.json')?{guild,automation:{welcome:{channel,enabled:true,message:'Hi {user} at {server}'}}}:{guild,channels:[{id:channel,type:0,name:'welcome'}],roles:[]});
 const html=featureRoutes['/automation']({page:x=>x,owner:true,guild,esc,reader,csrf:'token',management:true,focusFeature:'welcome'});
 const dom=make(html),w=dom.window,d=w.document;
 assert.match(d.querySelector('[data-portal-template-preview]').textContent,/Hi Example Member at Escapers/);
 const input=d.querySelector('[name=message]');
 input.value='<hello> {user}';input.dispatchEvent(new w.Event('input',{bubbles:true}));
 assert.equal(d.querySelector('[data-portal-template-preview]').textContent,'<hello> Example Member');
 assert.deepEqual(Object.fromEntries(new w.FormData(input.form)),{csrf:'token',action:'automation-welcome',channel,enabled:'1',message:'<hello> {user}'});
 assert.equal(d.querySelector('[data-portal-template-preview]').children.length,0);
 dom.window.close();
});
test('feature cards send only the desired new state and respect feature visibility and setup',()=>{
 const id='123456789012345678',now=Date.now();
 const snapshot={schema:1,generated:now,weekly:{enabled:1,channel:id},automation:{welcome:{enabled:false,channel:id,message:'Hi'},spam:{enabled:false,channel:id,mode:'timeout'}}};
 const render=(owner,management)=>make(renderFeatureCards({rows:featureStatusRows(snapshot,owner,now),snapshot,management,csrf:'token',esc:String}));
 const owner=render(true,true),w=owner.window,d=w.document;
 const switches=[...d.querySelectorAll('[role=switch]')];
 assert.deepEqual(switches.map(s=>s.getAttribute('aria-label')),['Welcome messages','Weekly reports']);
 assert.deepEqual(Object.fromEntries(new w.FormData(switches[0].form)),{csrf:'token',action:'automation-welcome',quick:'1',enabled:'1'});
 for(const button of switches){
  assert.equal(button.form.querySelectorAll('button').length,1);
  assert.equal(button.form.querySelector('[role=status], .portal-save-note'),null);
  assert.equal(button.form.textContent.trim(),'');
 }
 assert.deepEqual(Object.fromEntries(new w.FormData(switches[1].form)),{csrf:'token',action:'report-schedule',quick:'1',enabled:'0'});
 assert.equal(d.querySelector('a[aria-label="Settings for Anti-spam"]').getAttribute('href'),'/automation?feature=spam#feature-spam');
 assert.equal(d.querySelector('a[aria-label="Open OSRS Bingo"]').getAttribute('href'),'/bingo');
 owner.window.close();
 const admin=render(false,true),offline=render(true,false);
 assert.equal(admin.window.document.querySelectorAll('[role=switch]').length,1);
 assert.equal(offline.window.document.querySelectorAll('[role=switch]').length,0);
 admin.window.close();offline.window.close();
});
test('feature previews escape saved data and show setup and delivery from the matching feature',()=>{
 const now=Date.now(),guild='123456789012345678',channel='123456789012345679',message='123456789012345680';
 const snapshot={schema:1,guild,generated:now,weekly:{enabled:1,channel},automation:{welcome:{enabled:false,channel,message:'Hi {user} <img src=x>'}},featureCards:{
  results:{weekly:{result:'Report posted',at:now,channel,message}},channelAccess:{[channel]:{SendMessages:false}}
 }};
 const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
 const dom=make(renderFeatureCards({rows:featureStatusRows(snapshot,true,now),snapshot,inventory:{generated:now,roles:[],channels:[{id:channel,type:0,name:'reports'}]},management:true,csrf:'token',esc}));
 const cards=Array.from(dom.window.document.querySelectorAll('.esc-feature'));
 const card=name=>cards.find(c=>c.querySelector('h3').textContent===name);
 const welcome=card('Welcome messages'),weekly=card('Weekly reports');
 assert.match(welcome.querySelector('.feature-preview-output').textContent,/Hi Example Member <img src=x>/);
 assert.equal(welcome.querySelector('img'),null);
 assert.equal(welcome.querySelector('[role=switch]'),null);
 assert.match(weekly.querySelector('.feature-setup').textContent,/Send Messages for #reports/);
 assert.equal(weekly.querySelector('.feature-fix').getAttribute('href'),'/weekly-reports#management-settings');
 assert.equal(weekly.querySelector('.feature-result a').getAttribute('href'),'https://discord.com/channels/'+guild+'/'+channel+'/'+message);
 assert.equal(weekly.querySelector('[role=switch]').getAttribute('aria-checked'),'true');
 dom.window.close();
});
test('switch changes exactly one submitted field and never auto-submits',()=>{const dom=make(wrap('community-xp',binary('enabled')+confirm));const w=dom.window,d=w.document,form=d.querySelector('form'),sw=d.querySelector('[role="switch"]');let submitted=0;form.addEventListener('submit',e=>{submitted++;e.preventDefault()});assert.equal(sw.checked,false);assert.equal(sw.closest('label').control,sw);d.querySelector('.portal-toggle-track').click();assert.deepEqual(new w.FormData(form).getAll('enabled'),['1']);assert.equal(submitted,0);assert.match(d.querySelector('.portal-save-note').textContent,/Unsaved/);sw.click();assert.deepEqual(new w.FormData(form).getAll('enabled'),['0']);assert.equal(submitted,0);dom.window.close()});
test('checkboxes preserve independent settings and acknowledgement sends existing confirmation value',()=>{const dom=make(wrap('expansion-voice',binary('enabled',1)+binary('track')+confirm));const w=dom.window,d=w.document,form=d.querySelector('form'),check=d.querySelector('.portal-checkbox-wrap input'),ack=d.querySelector('.portal-acknowledge input');assert.equal(form.checkValidity(),false);check.click();ack.click();assert.equal(form.checkValidity(),true);const data=new w.FormData(form);assert.deepEqual(data.getAll('enabled'),['1']);assert.deepEqual(data.getAll('track'),['1']);assert.deepEqual(data.getAll('confirm'),['CONFIRM']);ack.click();assert.equal(form.checkValidity(),false);dom.window.close()});
test('typed confirmation retained for deletion, acceptance, publication and moderation',()=>{for(const action of ['recruit-accept','rule-delete','onboarding-save','community-moderation','community-embed','bingo-delete']){const dom=make(wrap(action,confirm,action.startsWith('bingo')?'/bingo':'/manage'));assert.equal(dom.window.document.querySelector('.portal-acknowledge'),null);assert.equal(dom.window.document.querySelector('[name="confirm"]').required,true);dom.window.close()}});
test('sliders use existing input values and discrete choices without duplicate names',()=>{const dom=make(wrap('automation-spam','<label>Threshold<select name="threshold"><option value="5">5</option><option value="6" selected>6</option><option value="8">8</option></select></label><label>Daily<input type="number" name="daily" min="1" max="500" value="50"></label>'));const w=dom.window,d=w.document,form=d.querySelector('form'),[discrete,range]=d.querySelectorAll('.portal-range');discrete.value='2';discrete.dispatchEvent(new w.Event('input'));range.value='125';range.dispatchEvent(new w.Event('input'));assert.deepEqual(new w.FormData(form).getAll('threshold'),['8']);assert.deepEqual(new w.FormData(form).getAll('daily'),['125']);assert.equal(d.querySelector('[name="daily"]').value,'125');dom.window.close()});
test('Bingo announcement checkbox submits original value without affecting player actions',()=>{const dom=make(wrap('bingo-discord',binary('announcements',1)+confirm,'/bingo')+wrap('bingo-claim','<input name="tile" value="1">','/bingo'));const w=dom.window,d=w.document,check=d.querySelector('.portal-checkbox-wrap input');check.click();assert.deepEqual(new w.FormData(d.forms[0]).getAll('announcements'),['0']);assert.equal(d.forms[1].querySelector('.portal-toggle-wrap'),null);dom.window.close()});
test('feature status represents saved states, setup and stale snapshots accurately',()=>{const now=Date.now(),id='123456789012345678',d={schema:1,generated:now,events:{enabled:1,group_id:4},feeds:[{}],weekly:{enabled:0,channel:id},onboarding:{enabled:false},community:{config:{xp:{enabled:true,role:''},birthdays:{enabled:false,channel:''},moderation:{enabled:false,raid:true,channel:id,words:['spam']}}},automation:{welcome:{enabled:true,channel:id,message:'hi'}},expansion:{config:{voice:{enabled:false,lobby:id,track:true}}},rules:[{name:'<script>',enabled:false,channel:id,body:'Hi'}]};const rows=featureStatusRows(d,true,now),state=n=>rows.find(r=>r.name===n)?.state;assert.equal(state('Clan events · SOTW / BOTW'),'on');assert.equal(state('Weekly reports'),'off');assert.equal(state('Birthday announcements'),'setup');assert.equal(state('Word filter'),'off');assert.equal(state('Join-surge alerts'),'on');assert.equal(state('Temporary voice rooms'),'off');assert.equal(state('Voice activity tracking'),'on');assert.equal(state('Support tickets'),'unknown');assert.ok(!featureStatusRows(d,false,now).some(r=>r.path==='/automation'));assert.ok(featureStatusRows(d,true,now+200000).filter(r=>r.state!=='manual').every(r=>r.state==='unknown'));assert.equal(state('OSRS Bingo'),'manual')});
test('member view does not load administrator enhancement script',()=>{let html='';page({portal:{admin:false,path:'/bingo'},writeHead(){},end(v){html=v}},'<h1>Bingo</h1>');assert.ok(!html.includes('src="/portal-controls.js?v='));page({portal:{admin:true,owner:true,path:'/feature-status'},writeHead(){},end(v){html=v}},'<h1>Status</h1>');assert.ok(html.includes('src="/portal-controls.js?v='));assert.ok(source.includes("script-src 'self'"))});
test('filter hides nonmatching rows and empty sections',()=>{const dom=make('<select id="feature-status-filter" hidden><option value="all">All</option><option value="off">Off</option><option value="unknown">Unknown</option></select><section data-feature-group><div data-feature-state="on">On</div></section><section data-feature-group><div data-feature-state="off">Off</div></section><p id="feature-status-empty" hidden>None</p>');const w=dom.window,d=w.document,filter=d.querySelector('select');filter.value='off';filter.dispatchEvent(new w.Event('change'));assert.equal(d.querySelector('[data-feature-state="on"]').hidden,true);assert.equal(d.querySelector('[data-feature-state="off"]').hidden,false);assert.equal(d.querySelectorAll('[data-feature-group]')[0].hidden,true);filter.value='unknown';filter.dispatchEvent(new w.Event('change'));assert.equal(d.getElementById('feature-status-empty').hidden,false);dom.window.close()});

test('dashboard status rejects invalid or stale presence data and distinguishes bot readiness',async()=>{
 const {normalizeDashboardStatus,dashboard}=await import('./feature.mjs');
 const guild='123456789012345678',now=1000000;
 const health={guild,ready:true,total:42,online:11,countsAt:now};
 assert.deepEqual(normalizeDashboardStatus(health,guild,now),{state:'live',total:42,online:11,offline:31,countsAt:now,checkedAt:now});
 assert.equal(normalizeDashboardStatus({...health,ready:false},guild,now).state,'down');
 assert.equal(normalizeDashboardStatus({...health,guild:'wrong'},guild,now).state,'unknown');
 assert.equal(normalizeDashboardStatus({...health,online:43},guild,now).offline,null);
 assert.equal(normalizeDashboardStatus({...health,countsAt:now-301000},guild,now).online,null);
 const html=dashboard({health:normalizeDashboardStatus(health,guild,now)});
 assert.match(html,/Bot online/);assert.match(html,/data-count="offline">31/);
 assert.match(dashboard({health:{state:'down'}}),/Bot down/);
});

test('setup checks identify deleted role and channel selections, without switching features on',async()=>{
 const {setupChecks,settingsExport}=await import('./feature.mjs');
 const now=Date.now(),guild='123456789012345678',ch='123456789012345679';
 const d={guild,schema:1,generated:now,weekly:{enabled:1,channel:ch},applications:[{reason:'private'}],loot:{drops:4}};
 const inv={guild,generated:now,channels:[],roles:[]};
 const row=setupChecks(d,inv,true,now).find(r=>r.name==='Weekly reports');
 assert.equal(row.check,'missing');assert.match(row.detail,/deleted/);
 const exp=settingsExport(d,guild);assert.equal(exp.weekly.channel,ch);assert.ok(!Object.hasOwn(exp,'applications'));assert.ok(!Object.hasOwn(exp,'loot'));assert.equal(settingsExport(d,'wrong'),null);
});
test('maintenance routes require owner and setup is available to administrators',async()=>{
 const {routes}=await import('./feature.mjs');let code=0;const page=(html,status=200)=>{code=status;return html};
 for(const path of ['/staff-permissions','/backups']){assert.match(routes[path]({page,esc:String,owner:false}),/Owner access required/);assert.equal(code,403)}
 assert.match(routes['/setup-assistant']({page,esc:String,guild:'123456789012345678',owner:false}),/Setup assistant/);
});

test('production health does not report unverified services healthy',async()=>{
 const {productionChecks}=await import('./feature.mjs'),now=Date.now();
 const r=productionChecks({now,owner:true,health:{state:'down'},maintenance:{backups:[],lastError:'failed'},admin:{schema:1,generated:now,events:{group_id:1}},events:{time:now,events:{sotw:{unavailable:true}}}});
 assert.equal(r.find(x=>x.name==='Discord gateway').state,'error');assert.equal(r.find(x=>x.name==='Database backups').state,'error');assert.equal(r.find(x=>x.name==='Wise Old Man').state,'warning');assert.equal(r.find(x=>x.name==='Automatic recovery').state,'unknown');assert.ok(!productionChecks({owner:false}).some(x=>x.name==='Database backups'));
});
test('staff workspace shows only permitted schedules',async()=>{
 const {staffWorkspace}=await import('./feature.mjs');let status=0;const esc=x=>String(x??'').replace(/</g,'&lt;').replace(/>/g,'&gt;'),page=(html,s=200)=>{status=s;return html};
 assert.match(staffWorkspace({page,esc,result:{ok:false,message:'<script>'}}),/&lt;script&gt;/);assert.equal(status,403);
 const html=staffWorkspace({page,esc,csrf:'token',result:{ok:true,data:{events:{enabled:true,minutes:5},weekly:{enabled:false,weekday:1,time:'12:00'},intervals:[5,10]}}});assert.match(html,/staff-events-schedule/);assert.match(html,/staff-report-schedule/);assert.doesNotMatch(html,/name="action" value="loot-mode"/);assert.equal(status,200);
});

test('staff schedule uses the existing Monday-first weekday indices and a fixed sign-in return route',async()=>{
 const {staffWorkspace}=await import('./feature.mjs');
 const html=staffWorkspace({page:s=>s,esc:String,csrf:'token',result:{ok:true,data:{events:{enabled:true,minutes:5},weekly:{enabled:true,weekday:0,time:'09:00'},intervals:[5,15]}}});
 assert.match(html,/<option value="0" selected>Monday<\/option>/);
 assert.ok(source.includes("url.searchParams.get('staff')==='1'?'/staff-workspace'"));
 assert.ok(source.includes('href="/login?staff=1"'));
});

test('event calendar orders real dates and excludes stale competitions or cancelled jobs',async()=>{
 const {eventCalendarRows}=await import('./feature.mjs');const now=Date.now();
 const d={giveaways:[{prize:'Prize',status:'open',ends:now+3000},{prize:'Closed',status:'closed',ends:now+1000}],community:{scheduled:[{title:'Notice',status:'queued',due:now+2000},{title:'Cancelled',status:'cancelled',due:now+1000}]}};
 const wom={linked:true,time:now,events:{sotw:{title:'Skill',starts:now+1000,ends:now+4000}}};
 assert.deepEqual(eventCalendarRows(d,wom,now).map(r=>r.title),['Skill','Notice','Prize','Skill']);
 assert.deepEqual(eventCalendarRows(d,{...wom,time:now-1300000},now).map(r=>r.title),['Notice','Prize']);
});
test('clan analytics does not invent tracking data or confuse activity XP with game progression',async()=>{
 const {clanAnalytics}=await import('./feature.mjs');assert.equal(clanAnalytics(null),null);const a=clanAnalytics({pending:2,applications:[{status:'accepted'},{status:'processing'}],loot:{drops:3,gp:500},community:{unavailable:true}});
 assert.equal(a.xp,null);assert.equal(a.messages,null);assert.equal(a.pending,2);assert.equal(a.applications.accepted,1);assert.equal(a.applications.pending,1);assert.equal(a.gp,500);
});
test('embed live preview uses literal text, preserves submission and requires explicit publish',()=>{
 const dom=make(wrap('community-embed','<input name="title" value="Hello"><textarea name="body"></textarea><input type="color" name="color" value="#ff0000"><select name="channel"><option value="123">#test</option></select>'+confirm));
 const d=dom.window.document,form=d.querySelector('form'),body=form.querySelector('[name="body"]');let submitted=0;form.addEventListener('submit',e=>{submitted++;e.preventDefault()});body.value='<img src=x onerror=alert(1)>';body.dispatchEvent(new dom.window.Event('input',{bubbles:true}));assert.equal(d.querySelector('.builder-preview p').textContent,body.value);assert.equal(d.querySelector('.builder-preview img'),null);assert.equal(new dom.window.FormData(form).get('body'),body.value);assert.equal(submitted,0);dom.window.close();
});
test('rule preview switches phrase-specific inputs without losing values',()=>{
 const dom=make(wrap('rule-save','<label>Trigger<select name="trigger"><option value="join">Join</option><option value="keyword">Phrase</option></select></label><label>Source<select name="source"><option value="abc">#general</option></select></label><label>Phrase<input name="keyword" value="hello"></label><select name="channel"><option value="def">#log</option></select><textarea name="body">Hi {user}</textarea>'+confirm));const d=dom.window.document,form=d.querySelector('form'),trigger=form.querySelector('[name="trigger"]'),keyword=form.querySelector('[name="keyword"]');assert.equal(keyword.closest('label').hidden,true);assert.equal(keyword.required,false);trigger.value='keyword';trigger.dispatchEvent(new dom.window.Event('change',{bubbles:true}));assert.equal(keyword.closest('label').hidden,false);assert.equal(keyword.required,true);assert.equal(keyword.value,'hello');assert.match(d.querySelector('.rule-preview').textContent,/Example Member/);dom.window.close();
});

test('member profile view escapes claims and only exposes own profile actions',async()=>{
 const {myProfilePage,memberProfilesPage}=await import('./feature.mjs');const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
 const cfg={enabled:true,activity:true,promotion:true,inactiveDays:14,approvalDays:30,xp:1000};
 const r={user:'123456789012345678',rsn:'<script>',status:'approved',claimed:1800000000000,age:40,xp:2000,eligible:true,review:'review',last:null};
 const html=myProfilePage({page:s=>s,esc,csrf:'token',result:{ok:true,data:{profile:r,config:cfg,access:true,tracking:true}}});
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/name="action" value="profile-review"/);assert.match(html,/profile-unlink/);assert.match(html,/not in-game XP/);
 const admin=memberProfilesPage({page:s=>s,esc,owner:false,csrf:'token',guild:'123456789012345679',result:{ok:true,data:{rows:[r],config:cfg,tracking:true,total:1,page:1,q:''}}});
 assert.match(admin,/profile-review/);assert.doesNotMatch(admin,/name="action" value="profile-config"/);
 assert.ok(source.includes("!['profile-claim','profile-unlink'].includes(action)"));
});

test('profile switches hide optional requirements without changing submitted values or saving automatically',()=>{
 const dom=make(wrap('profile-config',binary('enabled',1)+binary('activity',0)+'<div data-profile-options="activity"><input name="inactiveDays" type="number" min="7" max="90" value="14"></div>'+binary('promotion',1)+'<div data-profile-options="promotion"><input name="approvalDays" type="number" min="1" max="365" value="30"></div>'+confirm));const d=dom.window.document,f=d.querySelector('form');let submits=0;f.addEventListener('submit',e=>{e.preventDefault();submits++});assert.equal(d.querySelector('[data-profile-options="activity"]').hidden,true);assert.equal(d.querySelector('[data-profile-options="promotion"]').hidden,false);const sw=d.querySelectorAll('[role="switch"]');sw[1].click();assert.equal(d.querySelector('[data-profile-options="activity"]').hidden,false);assert.equal(new dom.window.FormData(f).get('inactiveDays'),'14');assert.equal(new dom.window.FormData(f).get('activity'),'1');assert.equal(submits,0);dom.window.close();
});
test('compact profile filters are page-local and preserve review forms',()=>{
 const dom=make('<div id="profile-filter-toolbar" hidden><select id="profile-list-filter"><option value="all">All</option><option value="claimed">Awaiting</option><option value="ready">Promotion</option></select></div><details data-profile-row data-profile-state="claimed" data-profile-ready="no"><summary>One</summary></details><details data-profile-row data-profile-state="approved" data-profile-ready="yes"><summary>Two</summary></details><p id="profile-filter-empty" hidden>Empty</p>');const d=dom.window.document,f=d.querySelector('select');assert.equal(d.getElementById('profile-filter-toolbar').hidden,false);f.value='ready';f.dispatchEvent(new dom.window.Event('change'));assert.equal(d.querySelectorAll('[data-profile-row]')[0].hidden,true);assert.equal(d.querySelectorAll('[data-profile-row]')[1].hidden,false);dom.window.close();
});
test('simple homepage keeps counts, four actions and important problems without diagnostic clutter',async()=>{
 const {dashboard}=await import('./feature.mjs');const html=dashboard({pending:2,production:[{name:'Good',state:'healthy',detail:'OK',path:'/system-health'},{name:'Recovery',state:'unknown',detail:'Not verified',path:'/system-health'},{name:'Broken',state:'error',detail:'Needs action',path:'/diagnostics'}]});const dom=make(html,false),d=dom.window.document;try{assert.equal(d.querySelectorAll('.home-actions a').length,4);assert.match(d.querySelector('.home-attention').textContent,/Broken/);assert.match(d.querySelector('.home-attention').textContent,/1 check not verified/);assert.match(d.querySelector('.home-attention').textContent,/2 pending applications/);assert.doesNotMatch(d.querySelector('.home-attention').textContent,/Good|Needs action/);assert.equal(d.querySelector('.home-more').open,false);assert.equal(d.querySelectorAll('.home-more a').length,10);assert.ok(!html.includes('All system checks'));}finally{dom.window.close();}
 const unknown=dashboard({production:[{name:'Recovery',state:'unknown',detail:'Not verified',path:'/system-health'}]});assert.match(unknown,/No errors or warnings in the current checks/);assert.match(unknown,/1 check not verified/);assert.doesNotMatch(dashboard(),/No errors or warnings in the current checks/);
});

test('long Discord role and channel selectors have search without altering submission or auto-selecting',()=>{
 const opts=Array.from({length:12},(_,i)=>'<option value="'+i+'"'+(i===1?' selected':'')+'>Channel '+i+'</option>').join('');
 const dom=make(wrap('automation-welcome','<label>Destination channel<select name="channel">'+opts+'</select></label>'));const d=dom.window.document,w=dom.window,f=d.querySelector('form');let submitted=0;f.addEventListener('submit',e=>{e.preventDefault();submitted++});
 d.querySelector('.portal-choice-open').click();const search=d.querySelector('.portal-choice-panel input');search.value='Channel 10';search.dispatchEvent(new w.Event('input'));assert.equal(d.querySelectorAll('.portal-choice-results button').length,1);assert.equal(new w.FormData(f).get('channel'),'1');d.querySelector('.portal-choice-results button').click();assert.deepEqual(new w.FormData(f).getAll('channel'),['10']);assert.equal(submitted,0);assert.equal(d.querySelector('.portal-choice-panel').hidden,true);dom.window.close();
});
test('discard restores saved settings, checkboxes and dirty state',async()=>{
 const dom=make(wrap('community-xp',binary('enabled',0)+confirm));const d=dom.window.document,w=dom.window,f=d.querySelector('form'),sw=d.querySelector('[role="switch"]'),undo=d.querySelector('.portal-undo');sw.click();assert.equal(undo.hidden,false);assert.match(d.querySelector('.portal-save-note').textContent,/Unsaved/);undo.click();await Promise.resolve();assert.equal(sw.checked,false);assert.equal(new w.FormData(f).get('enabled'),'0');assert.equal(undo.hidden,true);assert.equal(f.classList.contains('portal-form-dirty'),false);dom.window.close();
});
test('feature search combines with status filters and updates the result count',()=>{
 const dom=make('<input id="feature-status-search" hidden><select id="feature-status-filter" hidden><option value="all">All</option><option value="off">Off</option></select><p id="feature-status-count"></p><section data-feature-group><div data-feature-state="on">Welcome</div><div data-feature-state="off">Goodbye</div></section><p id="feature-status-empty" hidden>None</p>');const w=dom.window,d=w.document,search=d.querySelector('input'),filter=d.querySelector('select');search.value='welcome';search.dispatchEvent(new w.Event('input'));assert.equal(d.querySelector('[data-feature-state="off"]').hidden,true);assert.equal(d.querySelector('#feature-status-count').textContent,'1 of 2 features');filter.value='off';filter.dispatchEvent(new w.Event('change'));assert.equal(d.querySelector('#feature-status-empty').hidden,false);dom.window.close();
});
test('section index opens the original panel without changing form controls',()=>{
 const cards=Array.from({length:4},(_,i)=>'<details class="cm-card"><summary>Section '+i+'</summary>'+wrap('community-xp',binary('enabled'))+'</details>').join('');const dom=make('<div class="esc-content"><h1>Community</h1>'+cards+'</div>',false);const d=dom.window.document;assert.equal(d.querySelectorAll('.portal-section-buttons button').length,4);d.querySelectorAll('.portal-section-buttons button')[2].click();assert.equal(d.querySelectorAll('details.cm-card')[2].open,true);assert.equal(d.querySelectorAll('form').length,4);dom.window.close();
});

test('navigation search finds common terms but never reveals owner-only tools',()=>{
 let html='';page({portal:{admin:true,owner:false,path:'/recruitment'},writeHead(){},end(v){html=v}},'<h1>Recruitment</h1>');const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://example.test/'}),w=dom.window,d=w.document;w.matchMedia=()=>({matches:true,addEventListener(){}});w.eval(portalMenuScript);
 d.querySelector('.portal-menu-toggle').click();assert.notEqual(d.activeElement.id,'portal-menu-search');d.querySelector('.portal-menu-toggle').click();d.querySelector('.portal-find-tool').click();const q=d.querySelector('#portal-menu-search');assert.equal(d.activeElement,q);
 q.value='wise old man';q.dispatchEvent(new w.Event('input'));assert.equal(d.querySelector('[data-menu-link][href="/clan-events"]').hidden,false);assert.equal(d.querySelector('[data-menu-link][href="/recruitment"]').hidden,true);assert.match(d.querySelector('#portal-menu-count').textContent,/matching/);
 q.value='restore database';q.dispatchEvent(new w.Event('input'));assert.equal(d.querySelector('[data-menu-link][href="/backups"]'),null);assert.equal(d.querySelector('.portal-menu-empty').hidden,false);dom.window.close();
});
test('announcement drafts can be discarded without posting and counters reset',async()=>{
 const dom=make(wrap('community-embed','<label>Title<input name="title" maxlength="100"></label><label>Message<textarea name="body" maxlength="1800"></textarea></label><input type="color" name="color" value="#ff0000"><select name="channel"><option value="123">#test</option></select>'+confirm));const w=dom.window,d=w.document,f=d.querySelector('form'),body=f.querySelector('[name="body"]');let submits=0;f.addEventListener('submit',e=>{submits++;e.preventDefault()});body.value='Test message';body.dispatchEvent(new w.Event('input',{bubbles:true}));assert.match(d.querySelector('.portal-save-note').textContent,/Unsaved draft/);assert.match(body.nextElementSibling.textContent,/12 \/ 1800/);d.querySelector('.portal-undo').click();await Promise.resolve();assert.equal(body.value,'');assert.match(body.nextElementSibling.textContent,/0 \/ 1800/);assert.equal(submits,0);assert.match(d.querySelector('.builder-preview p').textContent,/Your message/);dom.window.close();
});

test('Bingo creation uses configurable size, teams and points, with a live estimate',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');const html=renderBingo({payload:{data:{owner:true,events:[]}},esc:String,csrf:'token',url:new URL('https://example.test/bingo?new=1'),guild:'123456789012345678'});const dom=make(html),d=dom.window.document,w=dom.window,f=d.querySelector('form'),size=f.querySelector('[name="size"]'),points=f.querySelector('[name="points"]');assert.equal(new w.FormData(f).get('teams'),'2');size.value='5';size.dispatchEvent(new w.Event('change',{bubbles:true}));points.value='3';points.dispatchEvent(new w.Event('input',{bubbles:true}));assert.match(d.querySelector('[data-bingo-estimate]').textContent,/25 tiles · 75/);assert.equal(new w.FormData(f).get('size'),'5');assert.equal(new w.FormData(f).get('points'),'3');dom.window.close();
});
test('Discord ID picker searches names and submits only the original ID',()=>{
 const opts=Array.from({length:12},(_,i)=>'<option value="12345678901234567'+i+'" label="Member '+i+'"></option>').join('');const dom=make(wrap('nickname','<label>Member<input name="member" list="people"></label><datalist id="people">'+opts+'</datalist>','/discord-controls'));const d=dom.window.document,w=dom.window,f=d.querySelector('form');d.querySelector('.portal-choice-open').click();const q=d.querySelector('.portal-choice-panel input');q.value='Member 11';q.dispatchEvent(new w.Event('input'));d.querySelector('.portal-choice-results button').click();assert.deepEqual(new w.FormData(f).getAll('member'),['1234567890123456711']);dom.window.close();
});
test('Bingo list filters by status and name, preserving all original links',()=>{
 const dom=make('<div data-bingo-filter hidden><input><select><option value="all">All</option><option value="live">Live</option></select><p data-filter-count></p></div><section data-bingo-event data-bingo-status="draft"><h2>Weekend</h2><a href="/bingo?event=one">Open</a></section><section data-bingo-event data-bingo-status="live"><h2>Boss event</h2><a href="/bingo?event=two">Open</a></section>');const d=dom.window.document,w=dom.window,filter=d.querySelector('select');filter.value='live';filter.dispatchEvent(new w.Event('change'));assert.equal(d.querySelector('[data-bingo-status="draft"]').hidden,true);assert.equal(d.querySelector('[data-bingo-status="live"]').hidden,false);assert.equal(d.querySelectorAll('a').length,2);dom.window.close();
});
test('recruitment filters can reveal matching history without changing review forms',()=>{
 const dom=make('<div data-application-filter hidden><input><select><option value="all">All</option><option value="approved">Accepted</option></select><p data-filter-count></p></div><details data-application-card data-application-status="pending"><summary>New player</summary></details><details id="history"><summary>History</summary><details data-application-card data-application-status="approved"><summary>Old player</summary></details></details>',false);const d=dom.window.document,w=dom.window,filter=d.querySelector('select');filter.value='approved';filter.dispatchEvent(new w.Event('change'));assert.equal(d.querySelector('[data-application-status="pending"]').hidden,true);assert.equal(d.querySelector('#history').open,true);dom.window.close();
});

test('OSRS activity page distinguishes unavailable data and hides owner settings from admins',async()=>{
 const {osrsActivityPage}=await import('./feature.mjs');const data={config:{enabled:true,warning:7,inactive:30},group:12,groupName:'Clan',period:'30',filter:'all',q:'',page:1,matched:1,total:1,checked:1800000000000,gainsAvailable:false,counts:{active:0,low:0,review:0,unknown:1,away:0},rows:[{id:1,name:'Example',state:'unknown',linked:false,updated:null,changed:null,xp:null,kc:null}]};const context={page:x=>x,esc:String,csrf:'token',result:{ok:true,data}};
 const html=osrsActivityPage(context);assert.match(html,/Unknown \/ stale/);assert.match(html,/Unavailable/);assert.match(html,/profile-osrs-absence/);assert.doesNotMatch(html,/value="profile-osrs-config"/);assert.match(osrsActivityPage({...context,owner:true}),/value="profile-osrs-config"/);
});

test('activity overview filters link to the full roster and show gains without expanding a player',async()=>{
 const {osrsActivityPage}=await import('./feature.mjs');const data={config:{enabled:true,warning:7,inactive:30},group:12,groupName:'Clan',period:'14',filter:'review',q:'player',page:2,matched:25,total:50,checked:1800000000000,gainsAvailable:true,counts:{active:20,low:3,review:25,unknown:2,away:0},rows:[{id:1,name:'Player',state:'review',linked:true,updated:1800000000000,changed:1790000000000,xp:1234,kc:45,absence:1800100000000}]};
 const html=osrsActivityPage({page:x=>x,esc:s=>String(s??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'),csrf:'token',owner:true,result:{ok:true,data}}),dom=make(html),d=dom.window.document,w=dom.window;
 assert.match(d.querySelector('.oa-row>summary').textContent,/1,234/);assert.match(d.querySelector('.oa-row>summary').textContent,/45/);
 const link=new URL(d.querySelector('.oa-status-grid a[aria-current]').href);assert.equal(link.searchParams.get('filter'),'all');assert.equal(link.searchParams.get('page'),'1');assert.equal(link.searchParams.get('period'),'14');
 const form=d.querySelector('[data-osrs-presets]').closest('form');d.querySelector('[data-days="30"]').click();assert.equal(new w.FormData(form).get('days'),'30');assert.equal(d.querySelector('[data-days="30"]').getAttribute('aria-pressed'),'true');assert.match(new w.FormData(form).get('returnActivity'),/page=2/);
 assert.ok([...d.querySelectorAll('form')].some(f=>new w.FormData(f).get('days')==='0'));dom.window.close();
});
test('activity settings warn about overlapping thresholds and retain valid values when disabled',()=>{
 const dom=make(wrap('profile-osrs-config',binary('enabled',1)+'<div data-osrs-thresholds><label>Warning<input type="number" name="warning" min="3" max="60" value="7"></label><label>Inactive<input type="number" name="inactive" min="4" max="90" value="30"></label><p data-osrs-threshold-message></p></div>'+confirm));const d=dom.window.document,w=dom.window,f=d.querySelector('form'),warning=f.querySelector('[name="warning"]'),inactive=f.querySelector('[name="inactive"]');warning.value='40';warning.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(inactive.validity.valid,false);warning.value='7';warning.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(inactive.validity.valid,true);d.querySelector('[role="switch"]').click();assert.equal(d.querySelector('[data-osrs-thresholds]').hidden,true);assert.equal(new w.FormData(f).get('warning'),'7');dom.window.close();
});
test('activity return context is limited to allowed query parameters, never a destination',()=>{
 const match=source.match(/function activityReturnQuery\(raw\)\{[\s\S]*?\n\}/);assert.ok(match);const parse=new Function(match[0]+';return activityReturnQuery;')();assert.equal(parse('https://evil.example/'),'');const p=new URLSearchParams(parse('period=14&filter=review&page=2&q=hello&next=https://evil.example'));assert.equal(p.get('period'),'14');assert.equal(p.get('next'),null);assert.equal(p.get('page'),'2');assert.equal(parse('period=99&filter=oops&page=0'),'');
});

test('closed settings panels defer widget creation until opened, then enhance only once',()=>{
 const dom=new JSDOM('<main><details id="slow"><summary>Settings</summary>'+wrap('community-xp',binary('enabled')+confirm)+'</details>'+wrap('community-xp',binary('enabled')+confirm)+'</main>',{runScripts:'outside-only',url:'https://example.test/'});const w=dom.window,d=w.document;w.eval(portalControlsScript);const panel=d.getElementById('slow');assert.equal(panel.querySelector('[role="switch"]'),null);assert.equal(d.querySelectorAll('[role="switch"]').length,1);panel.open=true;panel.dispatchEvent(new w.Event('toggle'));assert.equal(panel.querySelectorAll('[role="switch"]').length,1);panel.dispatchEvent(new w.Event('toggle'));assert.equal(panel.querySelectorAll('[role="switch"]').length,1);panel.querySelector('[role="switch"]').click();assert.equal(new w.FormData(panel.querySelector('form')).get('enabled'),'1');dom.window.close();
});
test('shared assets are versioned and conditionally served without session data',()=>{
 const response=()=>({status:0,headers:{},body:'',writeHead(status,headers){this.status=status;this.headers=headers},end(body){this.body=body||''}});
 let r=response();const url=new URL('https://example.test/portal.css?v='+portalAssetVersions['/portal.css']);assert.equal(servePortalAsset({headers:{}},r,url),true);assert.equal(r.status,200);assert.match(r.headers['Cache-Control'],/immutable/);assert.match(r.body,/body\.portal/);assert.doesNotMatch(r.body,/<style>/);
 const tag=r.headers.ETag;r=response();servePortalAsset({headers:{'if-none-match':tag}},r,url);assert.equal(r.status,304);assert.equal(r.body,'');
 r=response();servePortalAsset({headers:{}},r,new URL('https://example.test/portal.css?v=wrong'));assert.equal(r.headers['Cache-Control'],'no-cache');assert.equal(servePortalAsset({headers:{}},r,new URL('https://example.test/osrs-activity')),false);
});

test('player checker uses clan roster, exact selected ID and retained period',()=>{
 const dom=make('<form method="get" action="/osrs-activity"><input name="period" value="14"><input id="oa-player-search" type="search" hidden><select id="oa-player-select" name="player" required><option value="">Select</option><option value="1">Alice</option><option value="2">Bob</option></select><p id="oa-picker-count"></p></form>');const d=dom.window.document,w=dom.window,q=d.querySelector('#oa-player-search');q.value='ali';q.dispatchEvent(new w.Event('input'));assert.equal(d.querySelector('select').value,'1');assert.equal(new w.FormData(d.querySelector('form')).get('period'),'14');q.value='unmatched';q.dispatchEvent(new w.Event('input'));assert.equal(d.querySelector('select').value,'');assert.equal(d.querySelector('select').validity.valid,false);dom.window.close();
});
test('selected WOM member opens their report directly, keeps selected ID on period links and avoids other players',async()=>{
 const {osrsActivityPage}=await import('./feature.mjs');const data={config:{enabled:true,warning:7,inactive:30},group:12,groupName:'Clan',period:'14',filter:'all',q:'',page:1,selected:2,matched:1,total:2,checked:1800000000000,gainsAvailable:true,counts:{active:1,low:0,review:1,unknown:0,away:0},roster:[{id:1,name:'Alice'},{id:2,name:'Bob'}],rows:[{id:2,name:'Bob',state:'review',xp:30,kc:0,changed:1790000000000}]};
 const html=osrsActivityPage({page:x=>x,esc:s=>String(s??'').replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'),csrf:'token',owner:true,result:{ok:true,data}});const dom=make(html),d=dom.window.document;assert.equal(d.querySelector('#oa-player-select').value,'2');assert.equal(d.querySelector('.oa-row').open,true);assert.equal(d.querySelectorAll('.oa-row').length,1);assert.equal(d.querySelector('.oa-status-grid'),null);for(const a of d.querySelectorAll('.oa-periods a'))assert.equal(new URL(a.href).searchParams.get('player'),'2');assert.match(d.querySelector('.oa-row input[name="returnActivity"]').value,/player=2/);dom.window.close();
});

test('homepage application count is fresh and belongs to the current guild',async()=>{
 const {homePendingApplications,dashboard}=await import('./feature.mjs');const guild='123456789012345678',now=1800000000000,base={guild,schema:1,generated:now,pending:0};const read=d=>()=>JSON.stringify(d);
 assert.equal(homePendingApplications(guild,now,read(base)),0);assert.equal(homePendingApplications(guild,now,read({...base,pending:4})),4);assert.equal(homePendingApplications(guild,now,read({...base,guild:'123456789012345679'})),null);assert.equal(homePendingApplications(guild,now,read({...base,generated:now-180001})),null);assert.equal(homePendingApplications(guild,now,read({...base,pending:-1})),null);assert.equal(homePendingApplications(guild,now,()=>{throw Error()}),null);
 const html=dashboard({pending:null,production:[]});assert.doesNotMatch(html,/0 awaiting review/);assert.match(html,/System checks are not available yet/);
});

test('compact sliders keep one editable number and original submission, choices are big buttons',()=>{
 const dom=make(wrap('bingo-create','<label>Board size<select name="size"><option value="3">3 × 3</option><option value="4" selected>4 × 4</option><option value="5">5 × 5</option></select></label><label>Points<input name="points" type="number" min="1" max="100" value="5"></label>','/bingo'));const d=dom.window.document,w=dom.window,f=d.querySelector('form');
 assert.equal(d.querySelector('select[name="size"]').hidden,true);d.querySelectorAll('.portal-choice-chips button')[2].click();assert.deepEqual(new w.FormData(f).getAll('size'),['5']);assert.equal(d.querySelectorAll('.portal-choice-chips button[aria-pressed="true"]').length,1);
 const range=d.querySelector('.portal-compact-range input[type="range"]'),num=d.querySelector('.portal-compact-range input[type="number"]');assert.ok(range&&num);assert.equal(d.querySelector('.portal-compact-range output'),null);range.value='12';range.dispatchEvent(new w.Event('input'));assert.equal(num.value,'12');assert.deepEqual(new w.FormData(f).getAll('points'),['12']);num.value='7';num.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(range.value,'7');dom.window.close();
});
test('disabled optional features collapse settings but preserve exact saved values and allow editing',async()=>{
 const dom=make(wrap('community-xp',binary('enabled',0)+'<label>Channel<select name="channel"><option value="123">General</option></select></label><label>Role<select name="role"><option value="456">Reward</option></select></label><label>Level<input type="number" name="rewardLevel" min="1" max="100" value="10"></label>'+confirm));const d=dom.window.document,w=dom.window,f=d.querySelector('form'),p=d.querySelector('.portal-optional-settings');assert.equal(p.open,false);assert.equal(new w.FormData(f).get('channel'),'123');assert.equal(new w.FormData(f).get('rewardLevel'),'10');d.querySelector('[role="switch"]').click();assert.equal(p.open,true);f.reset();await Promise.resolve();assert.equal(p.open,false);assert.equal(new w.FormData(f).get('role'),'456');dom.window.close();
});
test('collapsed feature card distinguishes unsaved switch from saved status and resets',async()=>{
 const dom=make('<details open><summary>Feature status: Off</summary>'+wrap('community-birthday',binary('enabled',0)+confirm)+'</details>');const d=dom.window.document;const state=d.querySelector('.portal-draft-state');assert.equal(state.hidden,true);d.querySelector('[role="switch"]').click();assert.equal(state.hidden,false);assert.match(state.textContent,/Unsaved · On/);assert.match(d.querySelector('summary').textContent,/Feature status: Off/);d.querySelector('.portal-undo').click();await Promise.resolve();assert.equal(state.hidden,true);dom.window.close();
});
test('dangerous actions retain typed confirmation and submission protection does not remove payload fields',()=>{
 const dom=make(wrap('bingo-delete','<label>Confirm<input name="confirm" required pattern="CONFIRM" value="CONFIRM"></label>','/bingo'));const w=dom.window,d=w.document,f=d.querySelector('form');assert.equal(d.querySelector('.portal-acknowledge'),null);assert.equal(f.querySelector('[name="confirm"]').required,true);
 const first=new w.Event('submit',{bubbles:true,cancelable:true}),second=new w.Event('submit',{bubbles:true,cancelable:true});assert.equal(f.dispatchEvent(first),true);assert.equal(f.dispatchEvent(second),false);assert.equal(new w.FormData(f).get('confirm'),'CONFIRM');w.dispatchEvent(new w.Event('pageshow'));assert.equal(f.classList.contains('portal-submitting'),false);dom.window.close();
});

test('every management page has compact contextual help, without adding homepage clutter',()=>{
 const get=new Function('esc',part+'\nreturn {portalGroups,portalHelp};')(s=>String(s??''));
 for(const g of get.portalGroups)for(const [path] of g.items){const html=get.portalHelp({path},200);assert.match(html,/How to use this page/,path);assert.doesNotMatch(html,/<details[^>]* open/,path)}
 assert.equal(get.portalHelp({path:'/'},200),'');assert.equal(get.portalHelp({path:'/backups'},403),'');assert.match(get.portalHelp({path:'/my-profile'},200),/own RuneScape/);
});
test('unsaved collapsed forms are discoverable, discard clears global indicator',async()=>{
 const dom=make('<h1>Settings</h1><details open><summary>Welcome</summary>'+wrap('automation-welcome',binary('enabled',0)+'<label>Message<textarea name="message">Hello</textarea></label>')+'</details>');try{const d=dom.window.document,w=dom.window;const panel=d.querySelector('main > details');d.querySelector('[role="switch"]').click();panel.open=false;assert.match(d.querySelector('.portal-unsaved-summary').textContent,/1 form has unsaved changes/);d.querySelector('.portal-unsaved-summary button').click();assert.equal(panel.open,true);d.querySelector('.portal-undo').click();await Promise.resolve();assert.equal(d.querySelector('.portal-unsaved-summary').hidden,true);}finally{dom.window.close()}
});
test('validation reveals collapsed settings and shows useful inline feedback, without changing values',()=>{
 const dom=make('<details open><summary>Settings</summary>'+wrap('automation-welcome',binary('enabled',0)+'<label>Message<textarea name="message" required></textarea></label>')+'</details>');try{const d=dom.window.document,w=dom.window,f=d.querySelector('form'),field=f.querySelector('textarea'),panel=f.querySelector('.portal-optional-settings');assert.ok(panel);panel.open=false;assert.equal(f.checkValidity(),false);assert.equal(panel.open,true);assert.match(f.querySelector('.portal-validation-note').textContent,/Check Message/);field.value='Hello';field.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(f.querySelector('.portal-validation-note').hidden,true);assert.equal(new w.FormData(f).get('enabled'),'0');assert.equal(new w.FormData(f).get('message'),'Hello')}finally{dom.window.close()}
});

test('mobile bottom navigation opens existing menu and preserves permission boundaries',()=>{
 let html='';page({portal:{admin:true,owner:false,path:'/osrs-activity'},writeHead(){},end(v){html=v}},'<h1>Player activity</h1>');const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://example.test/'});try{const w=dom.window,d=w.document;w.matchMedia=()=>({matches:true,addEventListener(){}});w.eval(portalMenuScript);const nav=d.querySelector('.portal-bottom-nav');assert.equal(nav.querySelectorAll('a').length,4);assert.equal(nav.querySelector('[aria-current]').getAttribute('href'),'/clan-hub');assert.equal(nav.querySelector('a[href="/website-updates"]'),null);nav.querySelector('button').click();assert.equal(d.body.classList.contains('portal-menu-open'),true);d.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));assert.equal(d.body.classList.contains('portal-menu-open'),false);assert.equal(d.activeElement,nav.querySelector('button'));}finally{dom.window.close()}
});
test('simple and advanced views retain values, do not submit, and remember choice',()=>{
 const html='<div class="portal-mode-bar" hidden><button type="button" data-portal-mode="simple">Simple</button><button type="button" data-portal-mode="advanced">Advanced</button></div><details data-advanced-panel><summary>More</summary>Advanced tools</details>'+wrap('community-birthday',binary('enabled',0)+'<label>Channel<select name="channel"><option value="123">General</option></select></label>'+confirm);const dom=make(html,false);try{const w=dom.window,d=w.document,f=d.querySelector('form');let submits=0;f.addEventListener('submit',()=>submits++);assert.equal(d.querySelector('.portal-optional-settings').open,false);d.querySelector('[data-portal-mode="advanced"]').click();assert.equal(d.querySelector('.portal-optional-settings').open,true);assert.equal(d.querySelector('[data-advanced-panel]').open,true);assert.equal(w.localStorage.getItem('escapers-interface-mode'),'advanced');assert.equal(new w.FormData(f).get('channel'),'123');d.querySelector('[data-portal-mode="simple"]').click();assert.equal(d.querySelector('.portal-optional-settings').open,false);assert.equal(submits,0)}finally{dom.window.close()}
});
test('setup guide navigates original fields without applying settings',()=>{
 const html='<div class="portal-mode-bar" hidden><button type="button" data-portal-mode="simple">Simple</button></div>'+wrap('automation-welcome',binary('enabled',0)+'<label>Channel<select name="channel"><option value="123">General</option></select></label><label>Message<textarea name="message" required>Hello</textarea></label>');const dom=make(html,false);try{const w=dom.window,d=w.document,f=d.querySelector('form'),panel=f.querySelector('.portal-guide-panel');let submitted=0;f.addEventListener('submit',()=>submitted++);f.querySelector('.portal-guide-launch').click();assert.match(panel.textContent,/Step 1 of 4/);const next=panel.querySelectorAll('button')[1];next.click();assert.match(panel.textContent,/Choose the destination channel/);assert.equal(f.querySelector('.portal-optional-settings').open,true);next.click();next.click();assert.match(panel.textContent,/Nothing has been saved/);next.click();assert.equal(panel.hidden,true);assert.equal(new w.FormData(f).get('message'),'Hello');assert.equal(submitted,0)}finally{dom.window.close()}
});

test('every feature category uses the same header, status and action structure',()=>{
 const now=Date.now(),snapshot={schema:1,generated:now};
 const rows=featureStatusRows(snapshot,true,now),dom=make(renderFeatureCards({rows,snapshot,esc:String}));
 const d=dom.window.document;
 assert.equal(d.querySelectorAll('.esc-feature').length,rows.length);
 assert.equal(d.querySelectorAll('[data-feature-quick]').length,1);
 assert.equal(d.querySelectorAll('[data-feature-group]').length,5);
 for(const card of d.querySelectorAll('.esc-feature')){
  assert.equal(card.querySelectorAll('.esc-feature-head > .esc-feature-icon[aria-hidden=true]').length,1);
  assert.ok(card.querySelector('.fs-info h3').textContent);
  assert.ok(card.querySelector('.fs-actions > .feature-status-control > .fs-state').textContent);
  assert.equal(card.querySelectorAll('.fs-actions > a').length,1);
  if(card.querySelector('.feature-result')){
   assert.equal(card.querySelector('.feature-result-copy strong').textContent,'Last result');
   assert.ok(card.querySelector('.feature-result-copy span').textContent);
  }
 }
 dom.window.close();
});
test('feature library styles override legacy row widths and preserve filtered hiding',()=>{
 const html=featureRoutes['/feature-status']({page:x=>x,esc:String,guild:'123456789012345678',owner:true});
 assert.ok(html.includes('grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr))'));
 assert.ok(html.includes('max-width:none;width:100%'));
 assert.ok(html.includes('.esc-feature[hidden]'));
 assert.ok(html.includes('display:none!important'));
 assert.ok(html.includes('[data-feature-quick] .feature-cards'));
});

test('expanded library renders a real switch for every configured feature except per-board Bingo',()=>{
 const now=Date.now(),id='123456789012345678',snapshot={schema:1,generated:now,featureSwitches:1,toolSwitches:{loot:true,giveaways:true,messages:true,stats:true},settings:{mode:'observe',channels:[id]},events:{enabled:true,group_id:1},feeds:[{channel:id}],weekly:{enabled:true,channel:id},
 onboarding:{enabled:true,guest:id,verified:id,clanmember:id,recruit:id,verifyChannel:id,applyChannel:id,category:id,message:id},recruitment:{enabled:false,channel:id,message:id,role:id,rules:'Be kind'},
 community:{config:{moderation:{enabled:true,raid:false,words:['spam'],channel:id,action:'warn'},tickets:{enabled:true,channel:id,category:id,message:id},xp:{enabled:true,role:id,rewardsPaused:true},birthdays:{enabled:false,channel:id}}},
 expansion:{config:{economy:{enabled:true},voice:{enabled:true,lobby:id,track:false},invites:{enabled:false}}},
 automation:{welcome:{enabled:true,channel:id,message:'Hi'},goodbye:{enabled:false,channel:id,message:'Bye'},autorole:{enabled:false,role:id},commands:{enabled:true,channel:id,items:[{}]},reactions:{enabled:true,items:[{}]},spam:{enabled:false,channel:id,mode:'warn'}},rules:[{id:42,name:'Greeting',enabled:true,channel:id,body:'Hi'}]};
 const rows=featureStatusRows(snapshot,true,now),dom=make(renderFeatureCards({rows,snapshot,management:true,csrf:'token',esc:String}));
 try{const d=dom.window.document,forms=[...d.querySelectorAll('.feature-switch-form')];
 assert.equal(forms.length,rows.length-1);
 const form=name=>forms.find(f=>f.querySelector('button').getAttribute('aria-label')===name);
 const values=name=>Object.fromEntries(new dom.window.FormData(form(name)));
 assert.deepEqual(values('Level role rewards'),{csrf:'token',action:'community-xp',quick:'1',enabled:'1',scope:'rewards'});
 assert.deepEqual(values('Voice activity tracking'),{csrf:'token',action:'expansion-voice',quick:'1',enabled:'1',scope:'tracking'});
 assert.deepEqual(values('Rule: Greeting'),{csrf:'token',action:'rule-save',quick:'1',enabled:'0',rule:'42'});
 assert.equal(values('Application intake').enabled,'1');
 assert.equal(values('Recruitment & verification').enabled,'0');
 assert.equal(values('Giveaways').action,'tool-giveaways');
 assert.equal(form('OSRS Bingo'),undefined);
 assert.ok(!forms.some(f=>f.querySelector('.portal-save-note')));
 }finally{dom.window.close()}
 const nonOwner=featureStatusRows(snapshot,false,now);assert.ok(!nonOwner.some(r=>r.name==='Automatic join role'));
});
test('expanded switches show missing setup and block sensitive or unsafe transitions',()=>{
 const now=Date.now(),id='123456789012345678',snapshot={schema:1,generated:now,featureSwitches:1,pending:1,onboarding:{enabled:true},automation:{spam:{enabled:false,channel:id,mode:'timeout'}},community:{config:{moderation:{enabled:false,words:['bad'],action:'timeout',raid:false,channel:''},birthdays:{enabled:false,channel:''}}}};
 const rows=featureStatusRows(snapshot,true,now),dom=make(renderFeatureCards({rows,snapshot,management:true,csrf:'token',esc:String}));
 try{for(const name of ['Anti-spam','Word filter','Birthday announcements','Recruitment & verification','Custom automation rules']){const sw=[...dom.window.document.querySelectorAll('button[role=switch]')].find(b=>b.getAttribute('aria-label')===name);assert.ok(sw?.disabled,name);assert.equal(sw.form,null,name)}}finally{dom.window.close()}
});
test('backend quick switch validator accepts only exact action-specific payloads',()=>{
 const validate=new Function(source.slice(source.indexOf('const clanExtraRoutes='),source.indexOf('function portalMemberNav('))+source.slice(source.indexOf('function quickFeatureFormValid('),source.indexOf('async function readManagementForm'))+'\nreturn quickFeatureFormValid;')();
 assert.equal(validate('automation-goodbye',{quick:'1',enabled:'1'}),true);
 assert.equal(validate('community-xp',{quick:'1',enabled:'0',scope:'rewards'}),true);
 assert.equal(validate('community-xp',{quick:'1',enabled:'0',scope:'raid'}),false);
 assert.equal(validate('community-xp',{quick:'1',enabled:'0',scope:'xp',role:'forged'}),false);
 assert.equal(validate('rule-save',{quick:'1',enabled:'0',rule:'123'}),true);
 assert.equal(validate('rule-save',{quick:'1',enabled:'1'}),false);
 assert.equal(validate('rule-delete',{quick:'1',enabled:'1'}),false);
 assert.equal(validate('tool-loot',{quick:'1',enabled:'0',mode:'replace'}),false);
 assert.equal(validate('tool-loot',{quick:'1',enabled:'0'}),true);
 assert.equal(validate('tool-groups',{quick:'1',enabled:'1'}),true);
 assert.equal(validate('tool-groups',{quick:'1',enabled:'1',kind:'other'}),false);
});

test('feature card hover is layout-safe, pointer-specific and reduced-motion accessible',()=>{
 const html=featureRoutes['/feature-status']({page:x=>x,esc:String,guild:'123456789012345678',owner:true});
 assert.ok(html.includes('class="feature-library"'));
 assert.ok(html.includes('@media(hover:hover) and (pointer:fine)'));
 assert.ok(html.includes('.esc-feature:hover{transform:translateY(-4px);border-color:var(--gold)'));
 assert.ok(html.includes('.esc-feature:focus-within{border-color:var(--gold)'));
 assert.ok(html.includes('.esc-feature:hover{transition:none;transform:none}'));
 assert.ok(html.includes('@container (max-width:680px)'));
 assert.ok(html.includes('grid-template-columns:minmax(0,1fr) auto'));
 assert.ok(html.includes('.feature-status-control{display:flex;align-items:center;gap:8px;flex-wrap:nowrap'));
 assert.ok(html.includes('.esc-feature[hidden]'));
});

test('clan tools are grouped, render persistent controls and show honest paused states',async()=>{
 const {clanExtraPage}=await import('./feature.mjs');
 const esc=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
 const result={ok:true,data:{enabled:true,admin:false,items:[{id:3,title:'<Raid>',body:'Learner',name:'Host',status:'open',due:Date.now()+3600000,capacity:5,count:1,mine:0,owned:false}]}};
 const dom=make(clanExtraPage({page:x=>x,esc,csrf:'token',kind:'groups',result}));
 try{const d=dom.window.document,join=[...d.querySelectorAll('form')].find(f=>f.querySelector('[name=action]')?.value==='clan-join');assert.ok(join);assert.deepEqual(Object.fromEntries(new dom.window.FormData(join)),{csrf:'token',action:'clan-join',item:'3'});assert.ok(d.body.textContent.includes('<Raid>'));assert.ok(!d.querySelector('raid'));assert.ok(!d.querySelector('[name=kind]'));}finally{dom.window.close()}
 const paused=clanExtraPage({page:x=>x,esc,kind:'groups',result:{ok:true,data:{enabled:false}}});assert.match(paused,/Feature paused/);assert.ok(!paused.includes('name="action"'));
 const split=clanExtraPage({page:x=>x,esc,csrf:'token',kind:'splits',result:{ok:true,data:{enabled:true}},split:{split:{total:100,cost:10,players:4,each:22,net:90,remainder:2}}});assert.match(split,/22 GP/);assert.match(split,/2 GP remaining/);
 const now=Date.now(),snapshot={schema:1,generated:now,featureSwitches:1,toolSwitches:{groups:true,signups:false,splits:true}};
 const rows=featureStatusRows(snapshot,true,now);assert.equal(rows.find(r=>r.name==='Bossing group finder').state,'on');assert.equal(rows.find(r=>r.name==='Clan event sign-ups').state,'off');
 const cards=make(renderFeatureCards({rows,snapshot,management:true,csrf:'token',esc}));try{const sw=[...cards.window.document.querySelectorAll('[role=switch]')].find(b=>b.getAttribute('aria-label')==='Bossing group finder');assert.deepEqual(Object.fromEntries(new cards.window.FormData(sw.form)),{csrf:'token',action:'tool-groups',quick:'1',enabled:'0'});}finally{cards.window.close()}
});

test('live feature switches save once, preserve filters and update dependent cards without navigation',async()=>{
 const now=Date.now(),id='123456789012345678',snapshot={schema:1,generated:now,featureSwitches:1,toolSwitches:{groups:true},weekly:{enabled:1,channel:id},automation:{welcome:{enabled:true,channel:id,message:'Hi'}}};
 const cards=d=>renderFeatureCards({rows:featureStatusRows(d,true,now),snapshot:d,management:true,csrf:'token',esc:String});
 const html='<p id="feature-save-status" hidden></p><input id="feature-status-search" hidden><select id="feature-status-filter"><option value="all">All</option><option value="on">On</option></select><button data-feature-category-pick="Clan">Clan</button><p id="feature-status-count"></p>'+cards(snapshot);
 const dom=new JSDOM('<main>'+html+'</main>',{runScripts:'outside-only',url:'https://example.test/'}),w=dom.window,d=w.document;
 let requests=[],resolve;
 w.fetch=(url,options)=>{requests.push({url,options});return new Promise(r=>{resolve=r})};
 w.eval(portalControlsScript);
 const get=name=>[...d.querySelectorAll('[data-feature-key]')].find(r=>r.querySelector('h3').textContent===name);
 try{
  const weekly=get('Weekly reports'),welcome=get('Welcome messages'),sw=weekly.querySelector('button[role=switch]');
  weekly.querySelector('details')?.setAttribute('open','');
  d.querySelector('[data-feature-category-pick]').click();d.querySelector('#feature-status-search').value='reports';d.querySelector('#feature-status-search').dispatchEvent(new w.Event('input'));
  sw.focus();sw.click();sw.click();
  assert.equal(requests.length,1);assert.equal(requests[0].url,'/manage');assert.equal(requests[0].options.headers.Accept,'application/json');
  assert.deepEqual(Object.fromEntries(requests[0].options.body),{csrf:'token',action:'report-schedule',quick:'1',enabled:'0'});
  assert.equal(sw.getAttribute('aria-checked'),'true');assert.match(weekly.textContent,/Saving/);assert.equal(weekly.getAttribute('aria-busy'),'true');
  const next={...snapshot,weekly:{...snapshot.weekly,enabled:0},automation:{welcome:{...snapshot.automation.welcome,enabled:false}}};
  resolve({ok:true,headers:{get:()=> 'application/json'},json:async()=>({ok:true,message:'Saved',started:now,cards:{html:cards(next),generated:now}})});
  await new Promise(r=>setTimeout(r,0));
  const updated=get('Weekly reports'),updatedSwitch=updated.querySelector('button[role=switch]');
  assert.equal(updatedSwitch.getAttribute('aria-checked'),'false');assert.equal(updatedSwitch.form.querySelector('[name=enabled]').value,'1');
  assert.equal(get('Welcome messages').dataset.featureState,'off');
  assert.equal(updated.hasAttribute('aria-busy'),false);assert.equal(d.querySelector('#feature-status-search').value,'reports');
  assert.equal(d.querySelector('[data-feature-category-pick]').getAttribute('aria-pressed'),'true');assert.equal(get('Welcome messages').hidden,true);
  assert.match(d.querySelector('#feature-save-status').textContent,/Disabled · Saved/);
  assert.equal(w.location.pathname,'/');
  updatedSwitch.click();assert.equal(requests.length,2);
  resolve({ok:true,headers:{get:()=> 'application/json'},json:async()=>({ok:true,message:'Settings not saved: permission denied',started:now,cards:{html:cards(next),generated:now}})});
  await new Promise(r=>setTimeout(r,0));assert.equal(get('Weekly reports').querySelector('button[role=switch]').getAttribute('aria-checked'),'false');assert.match(d.querySelector('#feature-save-status').textContent,/Requested state not confirmed/);
  const retry=get('Weekly reports').querySelector('button[role=switch]');retry.click();assert.equal(requests.length,3);
  resolve({ok:false,headers:{get:()=> 'application/json'},json:async()=>({ok:false,uncertain:true,message:'Connection lost'})});
  await new Promise(r=>setTimeout(r,0));assert.equal(retry.getAttribute('aria-checked'),'false');assert.equal(retry.getAttribute('aria-disabled'),'true');retry.click();assert.equal(requests.length,3);assert.match(d.querySelector('#feature-save-status').textContent,/Refresh to verify/);
 }finally{dom.window.close()}
});
test('live feature fragment requires a fresh matching guild snapshot and retains owner boundaries',async()=>{
 const {featureSwitchCards}=await import('./feature.mjs'),now=Date.now(),guild='123456789012345678',id='123456789012345679',d={schema:1,guild,generated:now,weekly:{enabled:1,channel:id},automation:{welcome:{enabled:true,channel:id,message:'Hi'}}};
 const args={esc:String,guild,management:true,csrf:'token',now,reader:path=>{if(path.endsWith('admin.json'))return JSON.stringify(d);throw Error('no inventory')}};
 assert.match(featureSwitchCards({...args,owner:true}).html,/Welcome messages/);
 assert.doesNotMatch(featureSwitchCards(args).html,/Welcome messages/);
 assert.equal(featureSwitchCards({...args,guild:id}),null);
 assert.equal(featureSwitchCards({...args,now:now+181000}),null);
});

test('dashboard promotes Discord Editor for owner and retains safe admin navigation',async()=>{
 const {dashboard,routes}=await import('./feature.mjs');
 const snapshot={featureCards:{results:{bingo:{result:'Published',at:Date.now()}}}};
 for(const owner of [true,false]){
  const dom=make(dashboard({owner,snapshot}),false),d=dom.window.document;
  try{
   const hero=d.querySelector('.portal-home-hero');
   assert.equal(hero.querySelector('h2').textContent,owner?'Discord Editor':'Discord Server');
   assert.equal(hero.querySelector('.portal-action-primary').getAttribute('href'),owner?'/discord-editor':'/discord-hub');
   assert.equal(!!hero.querySelector('a[href="/discord-editor?tab=templates"]'),owner);
   assert.equal(d.querySelector('.home-actions a[href="/bingo"]'),null);
   assert.equal(d.querySelector('.portal-home-activity a[href="/bingo"]'),null);
   assert.ok(d.querySelector('.home-actions a[href="/feature-status"]'));
   assert.ok(d.querySelector('.home-more a[href="/events-hub"]'));
   assert.ok(d.querySelector('#dashboard-live'));
   if(!owner)assert.equal(d.querySelector('a[href="/discord-editor"]'),null);
  }finally{dom.window.close()}
 }
 const events=routes['/events-hub']({page:x=>x,owner:true});
 assert.match(events,/href="\/bingo"/);
});

test('arrange layout supports drag, select fallback and local undo',async()=>{
 const {renderDiscordEditor}=await import('../backend/files/server-controls.mjs');
 const id=n=>'123456789012345'+n,a=id(720),b=id(721),x=id(722),y=id(723);
 const data={name:'Clan',guild:id(719),canChannels:true,canRoles:true,canName:true,layoutFingerprint:'a'.repeat(64),roles:[],channels:[
 {id:a,name:'First',type:4,parent:'',position:0,overwrites:0},{id:b,name:'Second',type:4,parent:'',position:1,overwrites:0},
 {id:x,name:'general',type:0,parent:a,position:0,overwrites:0},{id:y,name:'events',type:0,parent:b,position:1,overwrites:0}
 ]};
 const dom=make(renderDiscordEditor({csrf:'token',esc:String,result:{ok:true,data},tab:'arrange'}),false),w=dom.window,d=w.document;
 try{
 const q=s=>d.querySelector(s),board=q('[data-ar-board]'),src=q('[data-ar-source-select]'),target=q('[data-ar-target-select]'),save=q('.ar-save button'),undo=q('[data-ar-undo]');
 assert.ok(board.hasAttribute('data-ready'));assert.equal(save.disabled,true);
 src.value=x;src.dispatchEvent(new w.Event('change'));
 target.value=[...target.options].find(o=>o.textContent==='Before events · Second').value;target.dispatchEvent(new w.Event('change'));q('[data-ar-preview]').click();
 assert.equal(q('[data-ar-item="'+x+'"]').closest('[data-ar-category]').dataset.arCategory,b);
 assert.equal(save.disabled,false);assert.deepEqual(JSON.parse(q('.ar-save [name=moves]').value),[[x,b,y]]);
 undo.click();assert.equal(q('[data-ar-item="'+x+'"]').closest('[data-ar-category]').dataset.arCategory,a);assert.equal(save.disabled,true);
 const fire=(el,type)=>el.dispatchEvent(new w.Event(type,{bubbles:true,cancelable:true}));
 fire(q('[data-ar-source="'+x+'"]'),'dragstart');fire(q('[data-ar-before="'+y+'"]'),'dragover');fire(q('[data-ar-before="'+y+'"]'),'drop');
 assert.deepEqual(JSON.parse(q('.ar-save [name=moves]').value),[[x,b,y]]);assert.equal(save.disabled,false);assert.equal(q('[data-ar-item="'+x+'"]').closest('[data-ar-category]').dataset.arCategory,b);
 fire(q('[data-ar-source="'+y+'"]'),'dragstart');fire(q('[data-ar-category="'+a+'"] [data-ar-lane="text"][data-ar-before=""]'),'drop');
 assert.equal(JSON.parse(q('.ar-save [name=moves]').value).length,2);
 undo.click();assert.equal(JSON.parse(q('.ar-save [name=moves]').value).length,1);
 q('[data-ar-redo]').click();assert.equal(JSON.parse(q('.ar-save [name=moves]').value).length,2);
 q('[data-ar-reset]').click();assert.equal(save.disabled,true);assert.equal(q('[data-ar-item="'+x+'"]').closest('[data-ar-category]').dataset.arCategory,a);
 }finally{dom.window.close()}
});

test('template preview preserves search and grouped selections; apply uses JSON and refreshes the live plan',async()=>{
 const {renderDiscordEditor,editorTemplates}=await import('../backend/files/server-controls.mjs');
 const tpl=editorTemplates.find(t=>t.id==='osrs'),variant=tpl.id+'~full~original~plain',base={name:'Clan',guild:'123456789012345678',canChannels:true,canRoles:true,canName:true,channels:[],roles:[]};
 const plan={template:variant,fingerprint:'a'.repeat(64),steps:[{kind:'category',name:'START HERE'},{kind:'channel',category:'START HERE',name:'welcome',type:0},{kind:'role',name:'Recruit',color:'#abcdef'}],existing:[],blocked:[]};
 const render=(p,template='')=>renderDiscordEditor({csrf:'token',esc:String,result:{ok:true,data:{...base,plan:p}},tab:'templates',template});
 const dom=new JSDOM('<main>'+render(null)+'</main>',{runScripts:'outside-only',url:'https://example.test/discord-editor?tab=templates'}),w=dom.window,d=w.document;
 let requests=[],applied=false;
 w.fetch=async(url,opts)=>{requests.push([url,opts]);if(opts.method==='POST'){applied=true;return {ok:true,headers:{get:()=> 'application/json'},json:async()=>({ok:true,message:'Template applied: 1 addition.'})}}return {ok:true,text:async()=>render(applied?{...plan,steps:[],existing:['Recruit']}:plan,variant)}};
 w.eval(portalControlsScript);
 try{
  const q=s=>d.querySelector(s),input=q('[data-de-toolbar] input');
  input.value='OSRS';input.dispatchEvent(new w.Event('input'));
  q('[data-de-preview-template^="osrs"]').click();await new Promise(r=>setTimeout(r,0));
  assert.equal(input.value,'OSRS');assert.equal(q('#template-review').dataset.deReviewTemplate,variant);
  q('[data-de-pick="roles"]').click();assert.equal(q('#template-review [name=selection]').value,'2');
  q('#template-review [name=confirm]').checked=true;q('#template-review form').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  await new Promise(r=>setTimeout(r,0));assert.equal(requests.filter(([url,opts])=>opts.method==='POST').length,1);
  assert.equal(requests[1][1].body.get('selection'),'2');assert.match(q('#de-review-message').textContent,/Template applied/);assert.match(q('#template-review').textContent,/Nothing to add/);
  assert.equal(input.value,'OSRS');
 }finally{dom.window.close()}
});

test('visual builder stages appearance and restores an unpublished local draft',async()=>{
 const {renderDiscordEditor}=await import('../backend/files/server-controls.mjs');
 const id='123456789012345721',data={name:'Clan',guild:'123456789012345678',canChannels:true,canRoles:true,canName:true,draftFingerprint:'b'.repeat(64),layoutFingerprint:'a'.repeat(64),roles:[],channels:[{id,name:'general',type:0,parent:'',position:0,topic:'Hello',overwrites:0}]};
 const dom=make(renderDiscordEditor({csrf:'token',esc:String,result:{ok:true,data},tab:'builder'}),false),w=dom.window,d=w.document,q=s=>d.querySelector(s);
 try{
 q('[data-ar-display]').click();assert.equal(q('[data-ar-inspect]').value,id);
 q('[data-ar-name-input]').value='chat';q('[data-ar-topic]').value='New topic';q('[data-ar-stage-edit]').click();
 assert.deepEqual(JSON.parse(q('.ar-save [name=edits]').value),[['channel',id,'chat','New topic']]);
 assert.equal(q('[data-ar-display]').textContent,'# chat');
 assert.match(w.sessionStorage.getItem('escapers-builder-draft:'+data.guild),/New topic/);
 q('[data-ar-undo]').click();assert.equal(q('[data-ar-display]').textContent,'# general');
 q('[data-ar-redo]').click();assert.equal(q('[data-ar-display]').textContent,'# chat');
 q('[data-ar-reset]').click();assert.equal(q('.ar-save button').disabled,true);
 }finally{dom.window.close()}
});

function memberView(path,data={}){
 const html=featureRoutes[path]({page:x=>x,esc:v=>String(v).replaceAll('<','&lt;'),csrf:'token',viewer:'123',result:{ok:true,data:{enabled:true,...data}}});
 const dom=new JSDOM(html,{url:'https://example.test'+path,runScripts:'outside-only'});
 dom.window.eval('('+source.slice(source.lastIndexOf('function memberTools()')).trim()+')()');
 return dom;
}
test('skilling supplies, costs, dry odds and roulette work as a member',()=>{
 const dom=memberView('/skill-planner'),d=dom.window.document;
 try{
  d.querySelector('[name=cost]').value='2';d.querySelector('button').click();
  assert.match(d.querySelector('output').textContent,/13,034,431 XP left · 130,345 actions/);
  assert.match(d.querySelector('output').textContent,/260,690 GP cost/);
  d.querySelector('[data-roll]').click();assert.match(d.querySelector('[data-choice]').textContent,/XP/);
 }finally{dom.window.close()}
 const pvm=memberView('/pvm-planner'),p=pvm.window.document;
 try{p.querySelector('[name=kc]').value='1';p.querySelector('[name=rate]').value='2';p.querySelector('button').click();assert.match(p.querySelector('output').textContent,/50%/)}finally{pvm.window.close()}
});
test('tournament handles byes, winner selection and private local storage',()=>{
 const dom=memberView('/tournaments'),d=dom.window.document;
 try{
  d.querySelector('textarea').value='Alex, Bob, Sam';d.querySelector('button').click();
  const box=d.querySelector('[data-rounds]');
  for(let i=0;i<2;i++){box.querySelector('div button').click();box.querySelector(':scope > button').click()}
  assert.match(box.textContent,/Winner/);assert.equal(JSON.parse(dom.window.localStorage.getItem('escapers-bracket-v1-123')).length,3);
 }finally{dom.window.close()}
});
test('raid selector, text search, score actions and daily quiz',()=>{
 const row={name:'Test',id:1,title:'Raid',body:'<script>bad()',status:'open',count:1,roles:['Tank · Jess'],capacity:3};
 for(const path of ['/raid-teams','/skill-races','/daily-trivia']){
  const dom=memberView(path,{items:[row]}),d=dom.window.document;
  try{
   if(path==='/daily-trivia'){d.querySelector('[data-answers] button').click();assert.match(d.querySelector('output').textContent,/Correct|answer is/);continue}
   assert.equal(d.querySelector('article script'),null);
   if(path==='/raid-teams'){assert.ok(d.querySelector('[name=role]'));assert.match(d.body.textContent,/Tank · Jess/)}
   else assert.ok(d.querySelector('[name=score]'));
   const f=d.querySelector('[data-filter]');f.value='none';f.dispatchEvent(new dom.window.Event('input'));assert.equal(d.querySelector('article').hidden,true);
  }finally{dom.window.close()}
 }
});
test('reward shop shows the saved price, owned badges and disabled purchase state',()=>{
 for(const active of [true,false]){
  const dom=memberView('/reward-shop',{shop:{active,coins:70,owned:['Star'],rewards:[['Explorer',50],['Star',55],['Champion',100]]}});
  try{
   const d=dom.window.document;
   assert.equal(d.querySelectorAll('[value=clan-buy]').length,active?1:0);
   assert.match(d.body.textContent,/Owned/);
   if(active)assert.match(d.body.textContent,/Balance after purchase · 20/);
  }finally{dom.window.close()}
 }
});
test('loot payments reject duplicate names and update outstanding GP',()=>{
 const html=featureRoutes['/loot-split']({page:x=>x,esc:String,viewer:'1',csrf:'token',result:{ok:true,data:{enabled:true}},split:{split:{total:101,net:101,each:50,players:2,cost:0,remainder:1}}});
 const dom=new JSDOM(html,{url:'https://example.test/loot-split',runScripts:'outside-only'});
 try{
  dom.window.eval('('+source.slice(source.lastIndexOf('function memberTools()')).trim()+')()');
  const d=dom.window.document;
  d.querySelector('[data-drop]').value='Loot';d.querySelector('[data-players]').value='Alex,alex';
  d.querySelector('[data-add-split]').click();assert.match(d.querySelector('output').textContent,/different player/);
  d.querySelector('[data-players]').value='Alex,Sam';d.querySelector('[data-add-split]').click();
  assert.match(d.querySelector('[data-payments]').textContent,/100 GP outstanding/);
  d.querySelector('[data-payments] button').click();
  assert.match(d.querySelector('[data-payments]').textContent,/50 GP outstanding/);
 }finally{dom.window.close()}
});

async function studioFixture(){
 const {renderDiscordEditor}=await import('../backend/files/server-controls.mjs');
 const base='1234567890123456',ids=['01','02','03','04','05','06'].map(x=>base+x);
 const [a,b,x,y,r,locked]=ids;
 const data={name:'Test server',guild:base+'77',canChannels:true,canRoles:true,layoutFingerprint:'a'.repeat(64),draftFingerprint:'b'.repeat(64),roles:[{id:r,name:'Recruit',editable:true,color:'#eeccaa'}],
 channels:[[a,'Lobby',4,''],[b,'Events',4,''],[locked,'Staff',4,''],[x,'general',0,a],[y,'trade',0,a]].map(([id,name,type,parent],position)=>({id,name,type,parent,position,topic:'',overwrites:id===locked?1:0}))};
 const dom=make(renderDiscordEditor({csrf:'token',esc:String,result:{ok:true,data},tab:'builder'}),false),w=dom.window,d=w.document,q=s=>d.querySelector(s);
 const change=(s,v,event='change')=>{const input=q(s);input.value=v;input.dispatchEvent(new w.Event(event,{bubbles:true}))};
 const select=id=>q('[data-ar-item="'+id+'"] [data-ar-display]').click();
 return {dom,w,d,q,a,b,x,y,r,locked,change,select};
}
test('studio supports filtered selection, safe move targets, undo, redo and review before publish',async()=>{
 const {dom,q,b,x,y,locked,select,change}=await studioFixture();
 try{
  change('[data-st-search]','trade','input');assert.equal(q('[data-ar-item="'+x+'"]').hidden,true);
  change('[data-st-search]','','input');select(x);
  assert.equal(q('[data-category] option[value="'+locked+'"]'),null);
  q('[data-down]').click();assert.equal(q('.ar-row').dataset.arItem,y);
  change('[data-category]',b);q('[data-move]').click();
  assert.equal(JSON.parse(q('.ar-save [name=moves]').value)[1][1],b);
  q('[data-ar-undo]').click();q('[data-ar-redo]').click();
  q('[data-st-review]').click();assert.equal(q('[data-review-dialog]').open,true);
  assert.match(q('[data-st-summary]').textContent,/general into Events/);
  q('[data-review-dialog] [data-st-close]').click();q('[data-ar-reset]').click();
  assert.equal(q('[data-st-review]').disabled,true);
  q('[data-ar-redo]').click();assert.equal(q('.ar-row').dataset.arItem,y);
 }finally{dom.window.close()}
});
test('studio protects unfinished names, previews emoji and role colours and preserves create form scope',async()=>{
 const {dom,q,a,x,y,r,select,change}=await studioFixture();
 try{
  select(x);q('[data-st-add]').click();assert.equal(q('.st-channel select[name=parent]').value,a);
  change('[data-create-kind]','4');assert.equal(q('.st-channel select[name=parent]').value,'');
  change('[data-create-kind]','role');assert.equal(q('.st-role').hidden,false);assert.equal(q('.st-channel').hidden,true);
  q('[data-st-create] [data-st-close]').click();
  q('[data-st-emoji] button').click();select(y);
  assert.equal(q('[data-ar-inspect]').value,x);assert.match(q('[data-st-preview]').textContent,/💬-general/);
  q('[data-ar-stage-edit]').click();
  change('[data-st-type]','role');q('[data-role-list] button').click();
  assert.equal(q('[data-ar-inspect]').value,r);
  q('[data-ar-colors] button').click();q('[data-ar-stage-edit]').click();
  const edits=JSON.parse(q('.ar-save [name=edits]').value);
  assert.deepEqual(edits[1],['role',r,'Recruit','#d6ae64']);
  q('[data-st-add]').click();assert.equal(q('[data-st-create]').open,false);
 }finally{dom.window.close()}
});
test('studio keeps the draft and blocks a retry if Discord only confirmed part of the publish',async()=>{
 const {dom,q,w,x,select}=await studioFixture();
 try{
  let calls=0;
  w.fetch=async()=>{calls++;return {ok:true,headers:{get:()=> 'application/json'},json:async()=>({ok:true,message:'Stopped after one edit.',data:{partial:true}})}};
  select(x);q('[data-ar-name-input]').value='chat';q('[data-ar-stage-edit]').click();
  q('[data-st-review]').click();q('.ar-save button').click();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(calls,1);assert.ok(q('[data-locked]'));assert.equal(q('[data-st-review]').disabled,true);
  assert.match(q('[data-ar-status]').textContent,/Stopped after one edit/);
  assert.ok(w.sessionStorage.getItem('escapers-builder-draft:123456789012345677'));
 }finally{dom.window.close()}
});

test('focused editor shows three primary links and keeps settings and draft actions contextual',async()=>{
 const {dom,d,q,x,select}=await studioFixture();
 try{
  assert.deepEqual([...d.querySelectorAll('.st-nav > a')].map(a=>a.textContent),['Builder','Templates','Permissions']);
  assert.equal(q('.st-nav details').open,false);
  assert.equal(d.querySelectorAll('.st-nav details a').length,8);
  assert.equal(q('.de-metrics'),null);
  assert.equal(q('.st-side').hidden,true);
  assert.equal(q('[data-ar-status]').textContent,'');
  select(x);assert.equal(q('.st-side').hidden,false);
  q('[data-ar-name-input]').value='friends';
  q('[data-mobile-back]').click();assert.equal(q('.st-side').hidden,false);
  q('[data-ar-stage-edit]').click();q('[data-mobile-back]').click();
  assert.equal(q('.st-side').hidden,true);
  assert.equal(q('[data-st-review]').disabled,false);
  q('[data-st-review]').click();assert.match(q('[data-st-summary]').textContent,/friends/);
 }finally{dom.window.close()}
});
test('appearance previews are reversible and saved per account without recolouring roles',async()=>{
 let script,html;
 servePortalAsset({headers:{}},{writeHead(){},end(x){script=x}},new URL('https://example.test/appearance.js'));
 page({portal:{admin:true,path:'/settings'},preference:'one',writeHead(){},end(x){html=x}},'<span id="role" style="color:#efbd70">Leader</span>');
 const dom=new JSDOM(html,{url:'https://example.test/settings',runScripts:'outside-only'});
 const w=dom.window,d=w.document,q=s=>d.querySelector(s),root=d.documentElement;
 await new Promise(resolve=>w.addEventListener('load',resolve));
 const dialog=q('#appearance-dialog');
 dialog.showModal=()=>dialog.open=true;
 dialog.close=()=>{dialog.open=false;dialog.dispatchEvent(new w.Event('close'))};
 w.eval(String(script));
 const click=s=>q(s).click();
 click('[data-appearance]');
 assert.equal(d.querySelectorAll('[data-palette]').length,10);
 for(const b of d.querySelectorAll('[data-palette]')){
  b.click();assert.equal(root.dataset.theme,b.dataset.palette);
 }
 click('[data-cancel]');
 assert.equal(root.dataset.theme,'gold');assert.equal(w.localStorage.length,0);
 click('[data-appearance]');click('[data-palette=arctic]');
 assert.equal(root.dataset.light,'true');
 click('[data-apply]');
 assert.equal(JSON.parse(w.localStorage.getItem('escapers.appearance.v1.one')).id,'arctic');
 click('[data-appearance]');click('[data-default]');assert.equal(root.dataset.theme,'gold');
 click('[data-cancel]');assert.equal(root.dataset.theme,'arctic');
 assert.equal(q('#role').getAttribute('style'),'color:#efbd70');
 dom.window.close();
});
test('every member route has its matching feature switch and stays inert when paused',()=>{
 const tools=JSON.parse(source.match(/const clanExtraRoutes=(.*);/)[1]);
 const snapshot={generated:Date.now(),schema:1,featureSwitches:1,toolSwitches:Object.fromEntries(Object.values(tools).map(k=>[k,true]))};
 const rows=featureStatusRows(snapshot,true).filter(r=>tools[r.path]);
 assert.equal(rows.length,Object.keys(tools).length);
 const cards=new JSDOM(renderFeatureCards({rows,snapshot,management:true,csrf:'token',esc:String})).window.document;
 for(const [path,key] of Object.entries(tools)){
  const form=cards.querySelector('[value="tool-'+key+'"]').form;
  assert.equal(form.elements.enabled.value,'0');
  assert.equal(form.closest('article').querySelector('a').pathname||form.closest('article').querySelector('a').getAttribute('href'),path);
  const dom=memberView(path,{enabled:false});
  assert.ok(dom.window.document.querySelector('[data-paused]'));
  assert.equal(dom.window.document.querySelector('[data-member-tool] form'),null);
  dom.window.close();
 }
});
test('setup filter includes enabled but incomplete features and favourites can be cleared',()=>{
 const snapshot={generated:Date.now(),schema:1,weekly:{enabled:1}};
 const dom=make('<select id="feature-status-filter"><option value="all">All</option><option value="setup">Setup</option><option value="favourites">Saved</option></select><button data-clear-features></button>'+renderFeatureCards({rows:featureStatusRows(snapshot),snapshot,esc:String}));
 const d=dom.window.document,s=d.querySelector('select'),card=d.querySelector('[data-feature-key="Clan:Weekly reports"]');
 for(const v of ['setup','favourites']){
  if(v==='favourites')card.querySelector('[data-star]').click();
  s.value=v;s.dispatchEvent(new dom.window.Event('change'));assert.equal(card.hidden,false);
 }
 assert.equal(d.querySelectorAll('article:not([hidden])').length,1);
 d.querySelector('[data-clear-features]').click();assert.equal(s.value,'all');
 assert.equal(card.querySelector('[data-star]').getAttribute('aria-pressed'),'true');
 dom.window.close();
});
test('event capacity, leave, personal filters and calendar escaping',()=>{
 const item={title:'Raid, tonight',name:'Team',body:'Details',due:Date.now()+86400000,status:'open',capacity:2,count:2};
 const dom=memberView('/raid-teams',{items:[{...item,id:1},{...item,id:2,mine:1},{...item,id:3,count:0}]});
 const d=dom.window.document,rows=d.querySelectorAll('article');
 assert.equal(rows[0].querySelector('[value=clan-join]'),null);
 assert.ok(rows[1].querySelector('[value=clan-leave]'));
 assert.ok(rows[2].querySelector('[value=clan-join]'));
 assert.ok(decodeURIComponent(rows[0].querySelector('[download]').href).includes('SUMMARY:Raid\\, tonight'));
 const filter=d.querySelector('[data-board-filter]');
 for(const [v,index] of [['mine',1],['available',2]]){
  filter.value=v;filter.dispatchEvent(new dom.window.Event('change'));
  assert.deepEqual([...rows].filter(r=>!r.hidden),[rows[index]]);
 }
 dom.window.close();
});
test('local planner examples and round-robin byes',()=>{
 for(const [path,answers] of [
  ['/pvm-planner',[/294 kills/,/13 trips/,/2,600,000 GP/]],
  ['/skill-planner',[/142,858 XP/,/7 training days/,/2,000,000 GP/]],
  ['/kill-counts',[/200 kills left/]],['/boss-records',[/10 seconds faster/]],
  ['/game-nights',[/Round 3/]],['/tournaments',[/Round 3/]],['/game-votes',[/Mario/]],['/suggestions',[/Mario/]]
 ]){
  const dom=memberView(path,{items:[{title:'Mario',status:'open',id:1,body:'Idea'}]});
  const tools=[...dom.window.document.querySelectorAll('[data-member-tool]>details')].filter(t=>t.querySelector('output'));
  assert.equal(tools.length,answers.length,path);
  tools.forEach((panel,i)=>{
   const names=panel.querySelector('textarea');if(names)names.value='A,B,C';
   panel.querySelector('button').click();const result=panel.querySelector('output').textContent;
   assert.match(result,answers[i]);
   if(names){assert.equal(result.match(/rests/g).length,3);assert.equal(result.match(/ vs /g).length,3)}
  });
  dom.window.close();
 }
});
test('Bingo competition controls stay separate from player proof and join actions',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const e={id:'a'.repeat(24),created:1,title:'Friday',size:3,status:'draft',tiles:Array.from({length:9},(_,i)=>({name:'Item '+i,source:'Boss',points:1})),teams:['A','B'].map(name=>({name,color:'#efbd70',members:[]})),claims:[Array(9).fill(null),Array(9).fill(null)],rules:{join:true,proof:true}};
 const view=(owner,query,myTeam=-1)=>new JSDOM(renderBingo({payload:{data:{owner,event:e,standings:[],actor:'1',myTeam}},csrf:'test',esc:s=>String(s??'').replaceAll('&','&amp;'),url:new URL('https://example.test/bingo?'+query)})).window.document;
 assert.ok(view(true,'step=send').querySelector('[name=win]'));
 assert.ok(view(true,'step=board&tile=0').querySelector('[data-swap]'));
 e.shared=true;e.status='live';
 const spectator=view(false,'step=manage');
 assert.ok(spectator.querySelector('[value=bingo-join]'));
 assert.equal(spectator.querySelector('[value=bingo-copy]'),null);
 const proof=new URL(view(false,'',0).querySelector('.b-select-tile').getAttribute('href'),'https://example.test');
 assert.equal(proof.searchParams.get('event'),e.id);
 assert.equal(proof.searchParams.get('submit'),'0');
 assert.ok(view(false,proof.search.slice(1),0).querySelector('#evidence input[type=file]'));
 e.teams[0].members=[{id:'1',name:'DiscordName',rsn:'RuneName'}];
 e.claims[0][0]={member:'1',at:1700000000000};
 assert.match(view(false,'',0).querySelector('.b-tile.done').textContent,/RuneName/);
 e.claims[0][0]=null;
 e.pending=[{id:'b'.repeat(24),member:'1',team:0,tile:0}];
 assert.ok(view(true,'step=manage').querySelector('[value=bingo-review]'));
 assert.equal(view(false,'step=manage',0).querySelector('[value=bingo-review]'),null);
});
test('Bingo member tools filter by boss, keep team boundaries and flag a winning claim',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const e={id:'a'.repeat(24),created:1,title:'Friday',size:3,status:'live',tiles:Array.from({length:9},(_,i)=>({name:'Item '+i,source:'Boss '+i,points:1})),teams:['A','B'].map(name=>({name,color:'#efbd70',members:[]})),claims:[Array(9).fill(null),Array(9).fill(null)],rules:{win:'line'}};
 e.claims[0][0]={member:'1',at:1};e.claims[0][1]={member:'2',at:2};
 const view=team=>renderBingo({payload:{data:{owner:false,event:e,standings:[],actor:'1',myTeam:0}},csrf:'test',esc:String,url:new URL('https://example.test/bingo?team='+team)});
 const dom=new JSDOM(view(0),{runScripts:'outside-only',url:'https://example.test/bingo'});
 const w=dom.window,d=w.document,q=s=>d.querySelector(s);
 let js;servePortalAsset({headers:{}},{writeHead(){},end(v){js=v}},new URL('https://example.test/bingo-tools.js'));
 try{
  w.eval(js);
  assert.equal(q('[data-winning] [name=tile]').value,'2');
  q('[data-find]').value='boss 3';q('[data-find]').dispatchEvent(new w.Event('input'));
  assert.equal(d.querySelectorAll('[data-pos]:not([hidden])').length,1);
  assert.equal(q('[data-pos="3"]').hidden,false);
  q('[data-clear]').click();q('[data-show]').value='mine';q('[data-show]').dispatchEvent(new w.Event('change'));
  assert.equal(d.querySelectorAll('[data-pos]:not([hidden])').length,1);
  assert.equal(q('[data-pos="0"]').hidden,false);
  const spectator=new JSDOM(view(1)).window.document;
  assert.equal(spectator.querySelector('[value=bingo-claim]'),null);
  assert.match(spectator.body.textContent,/Back to my team/);
 }finally{w.close()}
});
test('Bingo standings use team indices after sorting and show players, scores and recent items',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const teams=['A','B','C'].map((name,index)=>({index,name,color:'#efbd70',members:index===1?[{id:'player',name:'Discord name',rsn:'Clan RSN',drops:1,points:5}]:[],points:index===1?5:0,completed:index===1?1:0}));
 const e={id:'a'.repeat(24),created:1,title:'Weekend',size:3,status:'live',tiles:Array.from({length:9},(_,i)=>({name:'Item '+i,source:'Boss',points:5})),teams,claims:teams.map(()=>Array(9).fill(null))};
 e.claims[1][0]={member:'player',at:1};
 const view=(owner,step='')=>new JSDOM(renderBingo({payload:{data:{owner,event:e,standings:[teams[1],teams[0],teams[2]],actor:'player',myTeam:1}},csrf:'test',esc:String,url:new URL('https://example.test/bingo?step='+step)})).window.document;
 const d=view(false);
 assert.equal(d.querySelectorAll('#rankings .b-rank').length,3);
 assert.ok(d.querySelector('#rankings a').getAttribute('href').endsWith('&team=1'));
 assert.equal(d.querySelector('#rankings td').textContent,'Clan RSN');
 assert.match(d.querySelector('#activity').textContent,/Item 0Clan RSN/);
 assert.ok(d.querySelector('#activity img'));assert.ok(d.querySelector('.b-stage .b-grid'));
 assert.equal(d.querySelector('[value=bingo-teams]'),null);
 assert.ok(view(true,'teams').querySelector('[value=bingo-teams]'));
});
test('Bingo event navigation and completion keep membership distinct from the displayed board',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const teams=['Gold','Blue'].map((name,index)=>({index,name,color:'#498dbc',points:index,completed:index,members:index?[{id:'me',name:'Player',drops:1,points:1}]:[]}));
 const event={id:'f'.repeat(24),status:'live',created:1,title:'Test',size:3,teams,tiles:Array.from({length:9},(_,i)=>({name:'Drop '+i,source:'Test',points:1})),claims:teams.map(()=>Array(9).fill(null))};
 event.claims[1][0]={member:'me',at:1};
 const content=renderBingo({payload:{data:{event,standings:[teams[1],teams[0]],myTeam:1,actor:'me',owner:false}},csrf:'test',esc:String,url:new URL('https://example.test/bingo?team=0')});
 const render=bingoEvent=>{
  let html='';page({portal:{admin:false,path:'/bingo',bingoEvent},writeHead(){},end(x){html=x}},bingoEvent?content:'Events');
  return new JSDOM(html).window.document;
 };
 const d=render(true);
 assert.ok(render(false).querySelector('.portal-member-nav'));
 assert.equal(d.querySelector('.portal-member-nav'),null);
 assert.equal(d.querySelector('.b-back').textContent,'Back');
 assert.equal(d.querySelector('.b-back').getAttribute('href'),'/bingo');
 assert.equal(d.querySelector('.is-mine .b-self td').textContent,'Player');
 assert.equal(d.querySelector('.is-mine .b-meter strong').textContent,'11%');
 assert.equal(d.querySelector('.b-stage .b-meter strong').textContent,'0%');
 assert.equal(d.querySelector('.is-mine [aria-current]'),null);
 assert.equal(d.querySelectorAll('.b-owner-tag').length,1);
});

test('studio inline rename, group edits and category shortcuts stay local until review',async()=>{
 const {dom,w,d,q,a,b,x,y}=await studioFixture();
 try{
  const row=id=>q('[data-ar-item="'+id+'"]');
  row(x).querySelector('[data-ar-display]').dispatchEvent(new w.MouseEvent('dblclick',{bubbles:true}));
  const edit=q('[aria-label="Rename in draft"]');edit.value='new-chat';
  edit.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
  assert.equal(row(x).dataset.arName,'new-chat');
  q('[data-ar-undo]').click();
  q('[aria-label="Add channel to Lobby"]').click();
  assert.equal(q('.st-channel [name=parent]').value,a);
  q('[data-st-create] [data-st-close]').click();
  const multi=[...d.querySelectorAll('button')].find(el=>el.textContent==='Select multiple');
  multi.click();for(const id of [x,y])row(id).querySelector('[data-multi-row]').click();
  q('.st-batch select').value=b;q('.st-batch button').click();
  for(const id of [x,y])assert.equal(row(id).closest('[data-ar-category]').dataset.arCategory,b);
  multi.click();for(const id of [x,y])row(id).querySelector('[data-multi-row]').click();
  q('.st-batch input').value='raid-';q('.st-batch button:last-child').click();
  assert.equal(row(x).dataset.arName,'raid-general');
  assert.equal(row(y).dataset.arName,'raid-trade');
  row(x).querySelector('[data-st-more]').click();
  assert.equal(q('.st-connect [name=channel]').value,x);
  assert.ok(q('[data-menu]').hasAttribute('open'));
 }finally{dom.window.close()}
});

test('guided creation requires review and preserves the category and name when going back',async()=>{
 const {dom,w,q,a}=await studioFixture();
 try{
  q('[aria-label="Add channel to Lobby"]').click();
  assert.equal(q('[data-choices]').hidden,false);
  q('[data-choices] [data-kind="2"]').click();
  const f=q('.st-channel'),input=f.elements.namedItem('name');
  input.value='Raid lounge';
  assert.equal(f.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true})),false);
  assert.equal(q('[data-create-check]').hidden,false);
  assert.match(q('[data-create-summary]').textContent,/Voice channelRaid lounge.*Lobby/);
  q('[data-create-back]').click();
  assert.equal(f.elements.parent.value,a);
  assert.equal(input.value,'Raid lounge');
  assert.equal(f.elements.namedItem('type').value,'2');
  assert.equal(q('[data-create-check]').hidden,true);
  q('[data-st-create] [data-st-close]').click();
  q('[data-st-add]').click();
  assert.equal(input.value,'');
  assert.equal(q('[data-create-check]').hidden,true);
 }finally{dom.window.close()}
});
test('quick guide opens move controls and protects an unfinished rename',async()=>{
 const {dom,q,x,select,change}=await studioFixture();
 try{
  q('[data-guide-toggle]').click();q('[data-task=move]').click();
  assert.equal(q('[data-guide-toggle]').getAttribute('aria-expanded'),'false');
  select(x);
  assert.ok(q('.st-motion').closest('details').open);
  change('[data-ar-name-input]','lobby-chat','input');
  q('[data-down]').click();
  assert.equal(q('[data-ar-name-input]').value,'lobby-chat');
  assert.equal(q('.ar-save [name=moves]').value,'[]');
  q('[data-ar-stage-edit]').click();q('[data-down]').click();
  assert.equal(JSON.parse(q('.ar-save [name=moves]').value).length,1);
  q('[data-st-review]').click();
  assert.match(q('[data-st-summary]').textContent,/lobby-chat/);
 }finally{dom.window.close()}
});

test('Bingo signup link, waiting list and team assignment appear together only for organisers',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const event={id:'a'.repeat(24),title:'Friday',size:3,status:'draft',tiles:[],teams:['Red','Blue'].map(name=>({name,color:'#efbd70',members:[]})),claims:[[],[]],invite:'b'.repeat(48),signups:[{name:'account',id:'123456789012345678',rsn:'My RSN'}]};
 const view=data=>new JSDOM(renderBingo({payload:{data},csrf:'test',esc:String,url:new URL('https://example.test/bingo?step=teams')})).window.document;
 const admin=view({owner:true,event,standings:[],myTeam:-1});
 assert.equal(admin.querySelector('input[name=share]').value,'https://escapers-clan.duckdns.org/bingo?event='+event.id+'&invite='+event.invite);
 const f=admin.querySelector('input[name=queue]').form;
 assert.equal(f.elements.namedItem('member').value,event.signups[0].id);
 assert.equal(f.elements.namedItem('team').options.length,3);
 assert.match(admin.body.textContent,/My RSN · @account/);
 const waiting=view({owner:false,registration:{id:event.id,title:event.title,rsn:'My RSN'}});
 assert.equal(waiting.querySelector('form'),null);assert.match(waiting.body.textContent,/Waiting for a team/);
});

test('Discord message copies the current invite with event details or selects it for manual copying',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const event={id:'c'.repeat(24),title:'Winter Bingo @everyone',size:4,status:'draft',tiles:[],teams:['Red','Blue'].map(name=>({name,color:'#efbd70',members:[]})),claims:[[],[]],invite:'d'.repeat(48),rules:{start:4102444800000,prize:'10m GP',proof:true,win:'line'}};
 const html=renderBingo({payload:{data:{owner:true,event,standings:[],myTeam:-1}},csrf:'test',esc:String,url:new URL('https://example.test/bingo?step=teams')});
 const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://example.test/bingo'});
 const w=dom.window,d=w.document,q=s=>d.querySelector(s);
 let js,copied;servePortalAsset({headers:{}},{writeHead(){},end(v){js=v}},new URL('https://example.test/bingo-tools.js'));
 try{
  w.navigator.clipboard={writeText:async value=>{copied=value}};
  w.eval(js);
  const btn=q('[data-copy-message]'),link=q('input[name=share]').value;
  const preview=q('#invite-preview');
  assert.equal(preview.closest('details'),null);
  assert.equal(preview.querySelector('a').href,link);
  assert.equal(preview.querySelector('a').textContent,'JOIN BINGO');
  assert.match(preview.textContent,/Welcome to Winter Bingo/);
  assert.match(preview.textContent,/10m GP/);
  assert.ok(!preview.textContent.includes(link));
  assert.equal(btn.hidden,false);await btn.onclick();
  assert.ok(copied.includes('[JOIN BINGO]('+link+')'));
  for(const v of ['Winter Bingo','2 teams','16 tiles','10m GP','<t:4102444800:F>','Screenshot','Diagonals'])assert.ok(copied.includes(v),v);
  assert.ok(!copied.includes('@everyone'));
  await q('[data-copy]').onclick();assert.equal(copied,link);
  w.navigator.clipboard=null;await btn.onclick();
  const box=q('[data-invite-message]');assert.ok(box.closest('details').open);assert.equal(box.selectionEnd,box.value.length);
 }finally{w.close()}
});

test('admin board stats preview copies current scores, filters, handles long rosters and manual fallback',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const teams=['Gold','Blue'].map((name,index)=>({index,name,color:'#498dbc',points:index,completed:index,members:[]}));
 const event={id:'f'.repeat(24),status:'live',created:1,title:'Weekend',size:3,teams,tiles:Array.from({length:9},(_,i)=>({name:'Drop '+i,source:'Test',points:1})),claims:teams.map(()=>Array(9).fill(null))};
 const html=owner=>renderBingo({payload:{data:{event,standings:teams,myTeam:-1,actor:'me',owner}},csrf:'test',esc:String,url:new URL('https://example.test/bingo')});
 assert.ok(!html(false).includes('data-stats-open'));
 const dom=new JSDOM(html(true),{runScripts:'outside-only',url:'https://example.test/bingo'});
 const w=dom.window,d=w.document,q=s=>d.querySelector('[data-stats-'+s+']');
 const data={event:event.id,version:'42',title:'Weekend',status:'Live standings',time:'12:30 UTC',total:9,teams:[{index:0,name:'Gold',completed:1,points:4,lines:0,bonus:0,players:[{id:'123456789012345678',name:'Alice',points:4,items:['Whip']}],needed:['Fang']}]};
 let js,copied;servePortalAsset({headers:{}},{writeHead(){},end(v){js=v}},new URL('https://example.test/bingo-tools.js'));
 try{
  let imgUrl;
  w.URL.createObjectURL=()=> 'blob:test';w.URL.revokeObjectURL=()=>{};
  w.fetch=async path=>{
   if(path.includes('&stats=1'))return {ok:true,json:async()=>data};
   imgUrl=path;return {ok:true,blob:async()=>new w.Blob(['png'],{type:path.includes('&gif=1')?'image/gif':'image/png'})};
  };
  w.navigator.clipboard={writeText:async v=>{copied=v}};
  q('dialog').showModal=function(){this.open=true};
  w.eval(js);await q('open').onclick();await q('copy').onclick();
  assert.match(copied,/🥇 Gold · 4 pts/);
  assert.match(copied,/█░{9} 11% · 1\/9/);
  assert.match(copied,/Alice · 1 drop · 4 pts/);
  assert.doesNotMatch(copied,/Whip|Fang|Still needed|0 bonus/);
  q('items').click();await q('copy').onclick();assert.match(copied,/› Whip/);
  assert.equal(q('needed'),null);assert.equal(q('picker').options.length,3);
  assert.equal(imgUrl,'/bingo?event='+event.id+'&version=42&dropImage=all');
  assert.equal(q('img').hidden,false);
  assert.equal(q('plain').hidden,true);
  assert.equal(d.querySelectorAll('[data-stats-gallery]').length,1);
  for(const view of ['plain','audit','gallery']){
   d.querySelector('[data-view='+view+']').click();
   assert.equal(q(view).hidden,false);
   assert.equal(q('gallery').hidden,view!=='gallery');
  }
  q('theme').value='raids';await q('theme').onchange();
  assert.match(imgUrl,/&theme=raids$/);
  assert.equal(w.localStorage.getItem('bingoRivalsTheme'),'raids');
  q('theme').value='';await q('theme').onchange();
  q('labels').checked=true;await q('labels').onchange();
  assert.match(imgUrl,/&names=1$/);q('labels').checked=false;
  assert.equal(q('copy').textContent,'Copy text only');
  q('picker').selectedIndex=2;await q('picker').onchange();
  assert.equal(imgUrl,'/bingo?event='+event.id+'&version=42&dropImage=0&player=123456789012345678');
  assert.equal(q('save').href,'blob:test');assert.equal(q('img').hidden,false);

  q('gif').checked=true;await q('gif').onchange();
  assert.match(imgUrl,/dropImage=0&player=123456789012345678&gif=1$/);
  assert.equal(q('save').textContent,'Save GIF');
  assert.match(q('save').download,/stats[.]gif$/);
  assert.equal(q('png').hidden,true);
  assert.equal(q('bundle').hidden,true);
  assert.equal(q('presetrow').hidden,false);
  assert.equal(q('preset').value,'cinematic');
  for(const style of ['classic','victory']){
   q('preset').value=style;await q('preset').onchange();
   assert.ok(imgUrl.endsWith('&gif=1&preset='+style));
  }
  q('gif').checked=false;await q('gif').onchange();
  assert.equal(q('presetrow').hidden,true);
  assert.equal(q('save').textContent,'Save PNG');
  const single=w.fetch;let sent;
  w.navigator.canShare=()=>true;w.navigator.share=async({files})=>{sent=files};
  w.fetch=async path=>({...await single(path),headers:{get:()=> '3'}});
  q('picker').selectedIndex=0;await q('picker').onchange();
  assert.match(imgUrl,/dropImage=all&sheet=2$/);
  assert.equal(q('position').textContent,'Overview · 1 / 3');
  await q('shareall').onclick();assert.equal(sent.length,3);
  q('forward').click();await q('send').onclick();
  assert.equal(sent.length,1);assert.match(sent[0].name,/02-drops.png/);
  w.fetch=async path=>path.includes('&sheet=1')?{ok:false}:{...await single(path),headers:{get:()=> '3'}};
  await q('picker').onchange();assert.equal(q('actions').hidden,true);
  assert.equal(q('bundle').hidden,true);
  w.fetch=single;
  assert.match(q('records').textContent,/Alice · 1 confirmed/);
  q('items').click();
  data.total=25;
  data.teams=[13,10].map((n,i)=>({name:'Team '+(2-i),completed:n,points:n,bonus:0,lines:2,players:[{name:['Versus Geo','Segx'][i],points:n,items:Array(n).fill('Dragon pickaxe')}],needed:Array(25-n).fill('Kraken tentacle')}));
  await q('refresh').onclick();await q('copy').onclick();
  assert.match(copied,/52% · 13\/25/);assert.match(copied,/40% · 10\/25/);
  assert.ok(copied.split('\n').length<=11);assert.doesNotMatch(copied,/Dragon|Kraken/);
  q('players').click();await q('copy').onclick();assert.doesNotMatch(copied,/Versus Geo|Segx/);
  q('players').click();
  data.teams[0].players=Array.from({length:200},(_,i)=>({name:'Player '+i,points:0,items:[]}));
  await q('refresh').onclick();
  const messages=[];
  for(let i=0;i<20;i++){
   await q('copy').onclick();assert.ok(copied.length<=2000);messages.push(copied);
   if(q('next').hidden)break;
   q('next').click();
  }
  assert.ok(messages.length>1);assert.match(messages.at(-1),/Player 199/);
  assert.equal(messages.join('').match(/Player \d+ ·/g).length,200);
  w.navigator.clipboard=null;await q('copy').onclick();
  assert.equal(q('text').hidden,false);assert.equal(q('text').selectionEnd,q('text').value.length);
 }finally{w.close()}
});

test('move shortcut opens team rosters and excludes the current team',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const teams=['Gold','Blue'].map((name,index)=>({index,name,color:'#498dbc',points:index,completed:index,members:index?[{id:'me',name:'Player',drops:1,points:1}]:[]}));
 const event={id:'f'.repeat(24),status:'live',created:1,title:'Test',size:3,teams,tiles:Array.from({length:9},(_,i)=>({name:'Drop '+i,source:'Test',points:1})),claims:teams.map(()=>Array(9).fill(null))};
 event.claims[1][0]={member:'me',at:1};
 const render=(query,owner=true)=>new JSDOM(renderBingo({payload:{data:{event,standings:teams,myTeam:1,actor:'me',owner}},csrf:'test',esc:String,url:new URL('https://example.test/bingo?'+query)})).window.document;
 const link=render('').querySelector('a[href*="move=1"]');
 assert.ok(link);assert.equal(render('',false).querySelector('a[href*="move=1"]'),null);
 const doc=render(link.href.split('?')[1]);
 const form=doc.querySelector('input[value="bingo-move"]').form;
 assert.equal(form.closest('details.b-panel').open,true);
 assert.equal(form.elements.namedItem('transfer').required,true);
 assert.equal(form.elements.namedItem('from').value,'1');
 assert.deepEqual([...form.querySelectorAll('option')].map(x=>x.value),['','0']);
});

test('Rivals banners are local, cached and switch on member boards without granting admin controls',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const members=[{id:'me',name:'Player',drops:3,points:3}];
 const teams=['Gold','Blue'].map((name,index)=>({index,name,color:'#498dbc',points:index*3,completed:index*3,members:index?members:[]}));
 const event={id:'b'.repeat(24),status:'live',created:1,title:'Test Bingo',size:3,teams,tiles:Array.from({length:9},(_,i)=>({name:'Drop '+i,source:'Test',points:1})),claims:teams.map(()=>Array(9).fill(null))};
 for(const i of [0,4,8])event.claims[1][i]={member:'me',at:1};
 const html=renderBingo({payload:{data:{event,standings:[teams[1],teams[0]],myTeam:1,actor:'me',owner:false}},csrf:'test',esc:String,url:new URL('https://example.test/bingo')});
 const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://example.test/bingo'});
 const w=dom.window,d=w.document;
 try{
  let js;
  servePortalAsset({headers:{}},{writeHead(){},end(v){js=v}},new URL('https://example.test/bingo-tools.js'));
  w.localStorage.setItem('bingoRivalsTheme','raids');w.eval(js);
  const board=d.querySelector('[data-live-board]'),skin=d.querySelector('[data-board-theme]');
  assert.equal(board.dataset.skin,'raids');
  assert.equal(d.querySelector('.b-rivals-lead').textContent,'Blue leads by 3 points');
  assert.equal(d.querySelectorAll('[data-line]').length,3);
  assert.equal(d.querySelectorAll('[value=bingo-claim]').length,6);
  assert.equal(d.querySelectorAll('[value=bingo-undo]').length,3);
  assert.equal(d.querySelector('[data-stats-open]'),null);
  assert.equal(d.querySelectorAll('.b-rival').length,2);
  for(const name of ['wilderness','raids','winter']){
   skin.value=name==='winter'?'':name;skin.onchange();
   assert.equal(board.dataset.skin,name);
   let bytes;
   assert.ok(servePortalAsset({headers:{}},{writeHead(code,h){assert.equal(h['Content-Type'],'image/webp');assert.match(h['Cache-Control'],/max-age/)},end(v){bytes=v}},new URL('https://example.test/bingo-rivals/'+name+'.webp')));
   assert.equal(bytes.toString('ascii',8,12),'WEBP');
  }
 }finally{w.close()}
});

test('player manager finds assigned players and offers guarded removal on live boards',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const teams=['Gold','Blue'].map((name,index)=>({index,name,color:'#498dbc',points:index,completed:index,members:[{id:String(index),name:'Member '+index,rsn:index?'Alice':'Bob'}]}));
 const event={id:'a'.repeat(24),status:'live',created:1,updated:42,title:'Weekend',size:3,teams,tiles:Array.from({length:9},(_,i)=>({name:'Drop '+i,source:'Test',points:1})),claims:teams.map(()=>Array(9).fill(null))};
 event.claims[1][0]={member:'1',at:1};
 const render=owner=>renderBingo({payload:{data:{event,standings:teams,myTeam:1,actor:'1',owner}},csrf:'test',esc:String,url:new URL('https://example.test/bingo?step=teams&move=1')});
 assert.doesNotMatch(render(false),/value="bingo-remove"/);
 const dom=new JSDOM(render(true),{runScripts:'outside-only',url:'https://example.test/bingo'});
 try{
  const w=dom.window,d=w.document;
  let js;servePortalAsset({headers:{}},{writeHead(){},end(v){js=v}},new URL('https://example.test/bingo-tools.js'));
  w.eval(js);
  const filter=d.querySelector('[data-player-filter]');filter.value='ali';filter.oninput();
  assert.equal(d.querySelectorAll('[data-player-search]:not([hidden])').length,1);
  const row=d.querySelector('[data-player-search]:not([hidden])');
  const remove=row.querySelector('[value=bingo-remove]').form;
  assert.equal(remove.elements.namedItem('version').value,'42');
  assert.equal(remove.elements.namedItem('from').value,'1');
  assert.equal(remove.elements.namedItem('member').value,'1');
  assert.equal(remove.elements.namedItem('clear').required,true);
  assert.equal(remove.elements.namedItem('confirm').required,true);
  assert.equal(remove.checkValidity(),false);
  event.status='closed';
  assert.doesNotMatch(render(true),/value="bingo-(move|remove)"/);
 }finally{dom.window.close()}
});

test('large Bingo creation and draft forms share sizes, difficulty and estimates',async()=>{
 const {renderBingo,serveBingoItem}=await import('../backend/files/server-controls.mjs');
 const event={id:'a'.repeat(24),status:'draft',size:7,tier:'early',title:'Weekend',teams:['A','B'].map(name=>({name,members:[]})),tiles:Array.from({length:49},(_,i)=>({name:i?'Item '+i:'Cowhide',source:'Cows',points:2})),claims:[Array(49).fill(null),Array(49).fill(null)]};
 for(const edit of [false,true]){
  const html=renderBingo({payload:{data:{owner:true,event:edit?event:null,myTeam:-1}},csrf:'test',esc:String,url:new URL('https://example.test/bingo?'+(edit?'step=board':'new=1'))});
  const dom=make(html),w=dom.window,d=w.document;
  try{
   const f=d.querySelector('select[name=size]').form;
   assert.equal(new w.FormData(f).get('tier'),edit?'early':'mid');
   assert.equal(f.querySelectorAll('[name=tier]').length,4);
   f.querySelector('[value=late]').click();
   for(const n of [6,7]){
    f.elements.size.value=String(n);f.elements.size.dispatchEvent(new w.Event('change',{bubbles:true}));
    const data=new w.FormData(f);assert.equal(data.get('tier'),'late');
    assert.equal(data.get('size'),String(n));
    assert.ok(f.querySelector('[data-bingo-estimate]').textContent.startsWith(n*n+' tiles · '+n*n*(edit?2:1)+' '));
   }
   if(edit){
    assert.equal(d.querySelectorAll('.b-grid[data-large] .b-tile').length,49);
    assert.ok(d.querySelector('a[href*="tile=48"]'));
    assert.equal(d.querySelector('.b-grid img').getAttribute('src'),'/bingo-items/Cowhide.png');
   }
  }finally{w.close()}
 }
 let png;assert.ok(serveBingoItem('/bingo-items/Cowhide.png',{writeHead(){},end(buf){png=buf}}));
 assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a');
 assert.equal(serveBingoItem('/bingo-items/unknown.png',{}),false);
});

test('notification bell hides for members, links to reviews, deduplicates alerts and clears resolved work',async()=>{
 const attention=new Function('esc',part+'\nreturn adminAttention;')(String);
 const event='a'.repeat(24),snapshot={schema:1,guild:'g',generated:100,attention:[{type:'proof',count:2,title:'<Winter>',event,revision:'1'.repeat(20)}]};
 assert.equal(attention(snapshot,'other',100),null);
 assert.equal(attention(snapshot,'g',181000),null);
 const result=attention(snapshot,'g',100);
 let html,js;
 const render=admin=>page({portal:{admin,path:'/bingo',name:'User'},writeHead(){},end(x){html=x}},'Test');
 render(false);assert.doesNotMatch(html,/data-admin-bell|admin-bell.js/);
 render(true);
 servePortalAsset({headers:{}},{writeHead(){},end(v){js=v}},new URL('https://example.test/admin-bell.js'));
 const dom=new JSDOM(html,{url:'https://example.test/',runScripts:'outside-only',pretendToBeVisual:true});
 try{
  const w=dom.window,q=s=>w.document.querySelector('.admin-bell '+s);
  let poll;w.setInterval=fn=>{poll=fn};w.fetch=async()=>({ok:true,json:async()=>result});
  w.eval(js);await new Promise(r=>setImmediate(r));
  assert.equal(q('.ab-trigger b').textContent,'2');
  assert.equal(q('aside').hidden,false);
  q('aside button').click();await poll();assert.equal(q('aside').hidden,true);
  assert.equal(q('[data-tasks] small').textContent,'<Winter>');
  assert.equal(q('[data-tasks] a').getAttribute('href'),'/bingo?event='+event+'&step=manage#review-drops');
  result.rows=[];await poll();assert.equal(q('.ab-trigger b').hidden,true);
  assert.equal(q('[data-tasks] a'),null);
 }finally{dom.window.close()}
});

test('Christmas board controls serve all three pictures and preserve the signup form',async()=>{
 const {renderBingo,serveBingoItem}=await import('../backend/files/server-controls.mjs');
 const event={id:'a'.repeat(24),created:1,title:'Winter',size:3,status:'draft',tiles:Array.from({length:9},(_,i)=>({name:'Secret '+i,source:'Boss',points:1})),teams:['A','B'].map(name=>({name,color:'#efbd70',members:[{id:name,name}]})),claims:[Array(9).fill(null),Array(9).fill(null)]};
 const render=data=>new JSDOM(renderBingo({payload:{data},csrf:'test',esc:String,url:new URL('https://example.test/bingo?step=teams')})).window.document;
 const admin=render({owner:true,event,standings:[],myTeam:-1});
 assert.equal(admin.querySelectorAll('[value="bingo-cover"]').length,3);
 for(const cover of ['tavern','castle','chest']){
  const doc=render({owner:false,registration:{id:event.id,title:'Winter',cover,invite:'a'.repeat(48)}});
  const src=doc.querySelector('[data-covered] img').getAttribute('src');
  let bytes;
  assert.equal(serveBingoItem(src,{writeHead(n,h){assert.equal(h['Content-Type'],'image/webp')},end(v){bytes=v}}),true);
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert.ok(doc.querySelector('[value="bingo-register"]'));
  assert.doesNotMatch(doc.body.innerHTML,/Secret 0|bingo-cover|bingo-claim/);
 }
 event.cover='chest';
 assert.ok(render({owner:true,event,standings:[],myTeam:-1}).querySelector('[name=mode][value=show]'));
});

test('Bingo setup switches serialize rapid changes, revert failed saves and preserve unsaved prize edits',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const event={id:'c'.repeat(24),title:'Friday',size:3,status:'draft',tiles:[],teams:['A','B'].map(name=>({name,members:[]})),claims:[[],[]]};
 const url=new URL('https://example.test/bingo?event='+event.id+'&step=send');
 const html=renderBingo({payload:{data:{owner:true,event,standings:[],myTeam:-1}},csrf:'token',esc:String,url});
 const dom=new JSDOM(html,{url,runScripts:'outside-only'}),w=dom.window,d=w.document;
 try{
  let script;
  servePortalAsset({headers:{}},{writeHead(){},end(v){script=v}},new URL('/bingo-tools.js',url));
  const calls=[],respond=[];
  w.fetch=(path,opts)=>new Promise(done=>{
   calls.push(Object.fromEntries(opts.body));
   respond.push(ok=>done(Response.json({ok,message:ok?'Saved':'Permission changed'},{status:ok?200:409})));
  });
  w.eval(script);
  const prize=d.querySelector('[name=prize]');prize.value='10M';prize.dispatchEvent(new w.Event('input',{bubbles:true}));
  const proof=d.querySelector('#bingo-setting-proof'),auto=d.querySelector('#bingo-setting-auto');
  assert.equal(proof.getAttribute('role'),'switch');
  proof.click();auto.click();
  assert.equal(calls.length,1);assert.equal(calls[0].proof,'1');assert.equal(calls[0].auto,'0');
  respond.shift()(true);await new Promise(r=>setImmediate(r));
  assert.equal(calls.length,2);assert.equal(calls[1].proof,'1');assert.equal(calls[1].auto,'1');
  respond.shift()(false);await new Promise(r=>setImmediate(r));
  assert.equal(auto.checked,false);assert.equal(proof.checked,true);
  assert.match(d.querySelector('[data-auto-state]').textContent,/Permission changed/);
  assert.equal(prize.value,'10M');assert.ok(prize.isConnected);
 }finally{dom.window.close()}
});

test('Bingo organiser previews are read only and local edits are isolated by event version',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const event={id:'c'.repeat(24),title:'Winter',size:3,status:'draft',edit:4,tiles:[],teams:['A','B'].map(name=>({name,members:[]})),claims:[[],[]]};
 const url=new URL('https://example.test/bingo?event='+event.id+'&step=send');
 const render=()=>renderBingo({payload:{data:{owner:true,event,standings:[],myTeam:-1}},csrf:'secret',esc:String,url});
 const dom=new JSDOM(render(),{url,runScripts:'outside-only'}),w=dom.window,d=w.document;
 try{
  let script;
  servePortalAsset({headers:{}},{writeHead(){},end(v){script=v}},new URL('/bingo-tools.js',url));
  w.fetch=async()=>{throw Error('unexpected request')};
  w.eval(script);
  assert.match(d.body.textContent,/Setup checklist/);
  const prize=d.querySelector('[name=prize]');
  prize.value='1M';prize.dispatchEvent(new w.Event('input',{bubbles:true}));
  function reset(){d.body.innerHTML=render();w.eval(script)}
  reset();assert.equal(d.querySelector('[name=prize]').value,'1M');
  event.edit++;reset();assert.notEqual(d.querySelector('[name=prize]').value,'1M');
  for(const mode of ['guest','lobby0']){
   url.searchParams.set('preview',mode);reset();
   assert.ok(d.querySelector('[data-preview] form button:disabled'));
   assert.doesNotMatch(d.body.innerHTML,/secret|bingo-schedule|bingo-access/);
  }
 }finally{w.close()}
});

test('registered guests see both teams and stay in the lobby until they choose to enter',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const id='c'.repeat(24),url=new URL('https://example.test/bingo?event='+id+'&lobby=1');
 const registration={id,title:'Winter',count:2,rsn:'Alice',teams:[{name:'Gold',members:[]},{name:'Blue',members:[{label:'Bob'}]}]};
 const html=()=>renderBingo({payload:{data:{external:true,registration}},csrf:'test',esc:String,url});
 const dom=new JSDOM(html(),{url,runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,d=w.document;
 try{
  let script,poll;
  servePortalAsset({headers:{}},{writeHead(){},end(v){script=v}},new URL('/bingo-tools.js',url));
  w.setInterval=(fn,t)=>{if(t===15000)poll=fn};
  w.fetch=async path=>{assert.equal(path,url.href);return new Response(html())};
  w.eval(script);
  const entry=()=>d.querySelector('.bl-entry');
  assert.match(d.querySelector('.bl-groups').textContent,/Bob/);
  assert.ok(entry().querySelector('button:disabled'));
  registration.teamIndex=0;registration.team='Gold';registration.teams[0].members.push({label:'Alice',me:true});
  await poll();
  assert.match(d.querySelector('.mine .is-you').textContent,/Alice · You/);
  assert.ok(entry().querySelector('button:disabled'));
  registration.revealed=true;await poll();
  assert.equal(entry().querySelector('a').getAttribute('href'),'/bingo?event='+id);
  assert.equal(d.querySelector('[value=bingo-ready]'),null);
  assert.equal(w.location.href,url.href);
  registration.team=null;registration.teamIndex=-1;registration.teams[0].members=[];
  await poll();assert.ok(entry().querySelector('button:disabled'));
 }finally{w.close()}
});

test('Bingo search finds shared drops, nicknames and untradeables without offering used tiles',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const {lookupBingoItems}=await import('../backend/files/server-inventory.mjs');
 const e={id:'a'.repeat(24),created:1,title:'Weekend',size:3,status:'draft',tiles:Array.from({length:9},(_,i)=>({name:i===1?'Oathplate helm':'Item '+i,source:'Boss',points:1})),teams:['A','B'].map(name=>({name,color:'#efbd70',members:[]})),claims:[Array(9).fill(null),Array(9).fill(null)]};
 const url=new URL('https://example.test/bingo?event='+e.id+'&step=board&tile=0');
 const html=renderBingo({payload:{data:{owner:true,event:e,standings:[],myTeam:-1}},csrf:'test',esc:String,url});
 const dom=new JSDOM(html,{url,runScripts:'outside-only'}),w=dom.window,d=w.document;
 try{
  let script;
  servePortalAsset({headers:{}},{writeHead(){},end(v){script=v}},new URL('/bingo-tools.js',url));
  w.fetch=async path=>Response.json(lookupBingoItems(new URL(path,url).searchParams.get('lookup')));
  w.eval(script);
  const search=d.querySelector('[data-item-search]'),sel=d.querySelector('select[name=item]');
  function find(text){search.value=text;search.dispatchEvent(new w.Event('input'));return [...sel.options].map(o=>o.value)}
  for(const [term,item] of [['kbd','Dragon pickaxe'],['KQ','Dragon chainbody'],['kree arra','Armadyl helmet'],['cox','Twisted bow'],['araxxor','Araxyte fang'],['royal titans','Deadeye prayer scroll'],['yama','Soulflame horn']])assert.ok(find(term).includes(item),term);
  assert.ok(!find('yama').includes('Oathplate helm'));
  d.querySelector('.bx-picks button[value="Soulflame horn"]').click();
  assert.equal(sel.value,'Soulflame horn');
  assert.ok(find('dragon defender').includes('Dragon defender'));find('dragon scimitar');await new Promise(r=>setTimeout(r,270));
  assert.equal(sel.options[0].value,'Dragon scimitar');
  assert.equal(sel.form.elements.namedItem('source').value,'Any source');
  find('oathplate helm');await new Promise(r=>setTimeout(r,270));
  assert.ok(![...sel.options].some(o=>o.value==='Oathplate helm'));
  find('xyzxyznoitem');await new Promise(r=>setTimeout(r,270));
  assert.equal(sel.options.length,0);
  assert.ok(sel.form.querySelector('button[type=submit]').disabled);
 }finally{w.close()}
});

test('finish works with empty teams, keeps signup controls on the covered board and puts start below the tiles',async()=>{
 const {renderBingo}=await import('../backend/files/server-controls.mjs');
 const e={id:'a'.repeat(24),title:'Weekend',status:'draft',size:6,cover:'castle',teams:['Gold','Blue'].map(name=>({name,members:[]})),tiles:Array.from({length:36},(_,i)=>({name:'Drop '+i,points:1,source:'Boss'})),claims:[[],[]]};
 const page=step=>new JSDOM(renderBingo({payload:{data:{owner:true,event:e,myTeam:-1}},url:new URL('https://example.test/bingo?event='+e.id+(step?'&step='+step:'')),csrf:'test',esc:String})).window.document;
 assert.ok(page('send').querySelector('[value=bingo-finish]'));
 e.manualStart=true;e.invite='b'.repeat(48);
 const d=page();
 assert.ok(d.querySelector('[data-copy-message]'));
 assert.match(d.querySelector('[name=share]').value,/invite=b{48}/);
 assert.ok(d.querySelector('#event-start button:disabled'));
 assert.match(d.querySelector('#event-start').textContent,/Gold, Blue/);
 assert.equal(d.querySelector('[value=bingo-schedule],[value=show],[value=bingo-publish-discord]'),null);
 e.teams.forEach((t,i)=>t.members.push({id:String(i),rsn:t.name}));
 const ready=page('board');
 assert.ok(ready.querySelector('#event-start [value=bingo-start]'));
 assert.ok(ready.querySelector('.b-grid').compareDocumentPosition(ready.querySelector('#event-start'))&4);
 assert.equal(ready.querySelector('[value=show]'),null);
});
