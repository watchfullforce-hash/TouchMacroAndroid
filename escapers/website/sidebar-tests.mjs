import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {dashboard,routes} from './feature.mjs';
const source=fs.readFileSync(new URL('../backend/files/server.mjs',import.meta.url),'utf8');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const section=source.slice(source.indexOf('const portalGroups='),source.indexOf('function updateStatus('));
const {portalSidebar,portalHeader,portalGroups,portalMenuScript,page}=new Function('esc',section+'\nreturn {portalSidebar,portalHeader,portalGroups,portalMenuScript,page};')(esc);
const links=html=>[...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)].map(m=>m[1]);
const ownerOnly=['/automation','/discord-editor','/discord-controls','/website-updates','/staff-permissions','/backups'];
test('all existing tools appear once in the owner navigation; all feature routes covered',()=>{
 const html=portalSidebar({admin:true,owner:true,path:'/'});
 const urls=links(html);
 assert.equal(new Set(urls).size,urls.length);
 for(const path of [...Object.keys(routes),'/','/bingo','/discord-members','/discord-roles','/discord-channels','/discord-moderation','/discord-controls','/website-updates'])assert.ok(urls.includes(path),path);
 assert.equal(portalGroups.length,10);
 assert.ok(html.includes('id="portal-sidebar"'));
});
test('current tool expands its group and has exactly one active page',()=>{
 for(const g of portalGroups)for(const [path] of g.items){const html=portalSidebar({admin:true,owner:true,path});assert.equal((html.match(/aria-current="page"/g)||[]).length,1);assert.equal((html.match(/data-menu-group open/g)||[]).length,1);assert.ok(html.includes('href="'+path+'" aria-current="page"'))}
});
test('administrator and regular member menus retain access boundaries',()=>{
 const html=portalSidebar({admin:true,owner:false,path:'/recruitment'});
 for(const path of ownerOnly)assert.ok(!links(html).includes(path));
 assert.ok(links(html).includes('/recruitment'));
 assert.equal(portalSidebar({admin:false,owner:false,path:'/bingo'}),'');
 assert.equal(portalSidebar(null),'');
 const member=portalHeader({admin:false,path:'/bingo',name:'<script>'});
 assert.deepEqual(links(member),['/bingo','/my-profile']);
 assert.ok(!links(member).includes('/member-profiles'));
 assert.ok(!member.includes('portal-menu-toggle'));
 assert.ok(member.includes('&lt;script&gt;')&&!member.includes('<script>'));
});
test('common page layout and dashboard stay clean',()=>{
 const render=portal=>{let html='';page({portal,writeHead:()=>{},end:s=>html=s},'<h1>Example</h1>');return html};
 const html=render({admin:true,owner:true,path:'/website-updates'});
 assert.ok(html.includes('has-sidebar')&&html.includes('src="/portal-nav.js?v=')&&html.includes('id="portal-main"'));
 assert.ok(html.includes('aria-controls="portal-sidebar"'));
 assert.ok(!html.includes('<nav class="portal-nav"'));
 const member=render({admin:false,path:'/bingo'});
 assert.ok(!member.includes('id="portal-sidebar"')&&!member.includes('src="/portal-nav.js?v='));
 assert.ok(dashboard({owner:true}).includes('Quick actions'));assert.ok(dashboard({owner:true}).includes('dashboard-live'));
 assert.ok(!dashboard({owner:true}).includes('class="portal-shortcut"'));
 assert.doesNotThrow(()=>new vm.Script(portalMenuScript));
 assert.ok(source.includes("script-src 'self'")&&source.includes("if (!owner) return page(res,'Access restricted.',403)"));
});

test('new sidebar categories keep related features together and match their hub breadcrumbs',()=>{
 const expected={'Clan Members':['/member-profiles','/recruitment','/clan-analytics'],'Events & Bingo':['/bingo','/event-calendar','/clan-events','/giveaways','/weekly-reports'],'Settings & Access':['/staff-permissions','/feature-status','/setup-assistant'],'System & Maintenance':['/website-updates','/diagnostics','/backups','/system-health']};
 for(const [label,paths] of Object.entries(expected)){const g=portalGroups.find(x=>x.label===label);assert.ok(g,label);for(const path of paths)assert.ok(g.items.some(x=>x[0]===path),path)}
 for(const g of portalGroups){const [hub]=g.items[0];const html=routes[hub]({owner:true,page:x=>x});for(const [path] of g.items.slice(1))assert.ok(links(html).includes(path),hub+' missing '+path);const limited=routes[hub]({owner:false,page:x=>x});for(const [path,,owner] of g.items)if(owner)assert.ok(!links(limited).includes(path),path)}
});

test('member navigation keeps Bingo and own profile reachable without administrator links',()=>{
 let html='';page({portal:{admin:false,path:'/my-profile'},writeHead(){},end(v){html=v}},'<h1>My profile</h1>');const nav=html.match(/<nav class="portal-member-nav"[^>]*>[\s\S]*?<\/nav>/)?.[0];assert.ok(nav);assert.deepEqual(links(nav),['/bingo','/my-profile','/member-dashboard']);assert.match(nav,/href="\/my-profile" aria-current="page"/);assert.match(html,/<title>My clan profile · Escapers<\/title>/);
});

test('OSRS roster is under Clan Members and loot rankings under Events, with useful empty states',()=>{
 const clan=portalGroups.find(g=>g.label==='Clan Members'),events=portalGroups.find(g=>g.label==='Events & Bingo');
 assert.ok(clan.items.some(([p])=>p==='/osrs-activity'));assert.ok(!clan.items.some(([p])=>p==='/member-insights'));assert.ok(events.items.some(([p,l])=>p==='/member-insights'&&l==='Loot rankings'));
 const html=routes['/member-insights']({page:x=>x,esc,reader:()=>JSON.stringify({schema:1,guild:'123456789012345678',generated:Date.now(),ranking:[]})});
 assert.match(html,/No loot recorded yet/);assert.match(html,/does not mean your clan is empty/);assert.ok(links(html).includes('/osrs-activity'));assert.doesNotMatch(html,/Highest drops \(shown\)/);
 const populated=routes['/member-insights']({page:x=>x,esc,reader:()=>JSON.stringify({schema:1,guild:'123456789012345678',generated:Date.now(),ranking:[{player:'Example player',drops:3,valued:3,gp:1234}]})});
 assert.match(populated,/Example player/);assert.match(populated,/Players with loot/);
});

test('mobile navigation never appears for ordinary members and all admin tools remain in sidebar',()=>{
 const get=new Function('esc',section+'\nreturn {portalMobileNav,portalModeBar};')(esc);
 assert.equal(get.portalMobileNav({admin:false,path:'/bingo'}),'');assert.equal(get.portalModeBar({admin:false,path:'/bingo'},200),'');
 assert.match(get.portalMobileNav({admin:true,path:'/clan-hub'}),/href="\/clan-hub" aria-current="page"/);assert.equal(get.portalModeBar({admin:true,path:'/'},200),'');assert.match(get.portalModeBar({admin:true,path:'/automation'},200),/Advanced/);
});
