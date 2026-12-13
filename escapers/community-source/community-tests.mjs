import {test} from 'node:test';
import assert from 'node:assert/strict';
import {wordsFrom,matchesWord,xpLevel,scheduleTime} from './community.mjs';
test('word filter literal boundaries and normalization',()=>{assert.deepEqual(wordsFrom(' Spam, spam\nbad phrase '),['spam','bad phrase']);assert.equal(matchesWord('SPAM!', ['spam']),true);assert.equal(matchesWord('spammer',['spam']),false);assert.equal(matchesWord('a bad phrase.', ['bad phrase']),true);assert.equal(matchesWord('unrelated',['.*']),false)});
test('level thresholds and schedules',()=>{assert.equal(xpLevel(99),0);assert.equal(xpLevel(100),1);assert.equal(xpLevel(400),2);const now=Date.parse('2027-01-01T00:00:00Z');assert.equal(scheduleTime('2027-01-01T00:02',now),now+120000);assert.throws(()=>scheduleTime('2027-02-30T12:00',now));assert.throws(()=>scheduleTime('2027-01-01T00:00',now))});
