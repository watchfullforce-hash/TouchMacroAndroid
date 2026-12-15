import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

test('website release satisfies the deployed installer contract', async()=>{
 const manifest=JSON.parse(readFileSync(new URL('./manifest.json',import.meta.url),'utf8'));
 const source=readFileSync(new URL('./feature.mjs',import.meta.url));
 assert.match(manifest.version,/^[0-9]{1,9}\.[0-9]{1,9}\.[0-9]{1,9}$/);
 assert.match(manifest.sha256,/^[0-9a-f]{64}$/);
 assert.ok(source.length<=256*1024);
 assert.equal(createHash('sha256').update(source).digest('hex'),manifest.sha256);
 const mod=await import('./feature.mjs');
 assert.equal(typeof mod.dashboard,'function');
 assert.ok(mod.routes);
 assert.ok(Object.values(mod.routes).every(route=>typeof route==='function'));
 assert.equal(typeof mod.dashboard({esc:String}),'string');
 assert.equal(mod.version,manifest.version,'Feature version differs from manifest');
});
