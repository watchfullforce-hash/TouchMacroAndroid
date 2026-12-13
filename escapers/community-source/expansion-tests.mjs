import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dailyAward,inferInvite,achievements} from './expansion.mjs';
test('daily reward only once per UTC date',()=>{assert.equal(dailyAward('2026-12-12','2026-12-13',50),50);assert.equal(dailyAward('2026-12-13','2026-12-13',50),0);assert.throws(()=>dailyAward('','2026-12-13',501))});
test('invite inference refuses ambiguity',()=>{const id='123456789012345678',a=new Map([['a',{uses:1,inviter:id}],['b',{uses:2,inviter:id}]]);const b=new Map([['a',{uses:2,inviter:id}],['b',{uses:2,inviter:id}]]);assert.equal(inferInvite(a,b),id);assert.equal(inferInvite(a,new Map([['a',{uses:2,inviter:id}]])),null);b.get('b').uses=3;assert.equal(inferInvite(a,b),null);assert.equal(inferInvite(null,b),null)});
test('achievement thresholds',()=>{assert.equal(achievements({days:7,xp:2500,voice:3600}).every(a=>a.earned),true);assert.equal(achievements().some(a=>a.earned),false)});
