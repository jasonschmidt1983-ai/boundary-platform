import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarToTsv} from '../src/playhqCalendar.js';
import {parseFixtures} from '../src/playhq.js';
const event=(summary,start,extra='')=>'BEGIN:VEVENT\nSUMMARY:'+summary+'\n'+start+'\n'+extra+'\nEND:VEVENT';
const cal=(...events)=>'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'+events.join('\r\n')+'\r\nEND:VCALENDAR';
test('UTC converted to Ballarat summer time including date rollover; unrelated fixtures excluded',()=>{
 const result=calendarToTsv(cal(event('ACT v VIC','DTSTART:20270110T223000Z','LOCATION:Ground\\, Oval\nDESCRIPTION:private\nURL:https://evil.invalid/token'),event('NSW v QLD','DTSTART:20270111T000000Z')));
 assert.equal(result.count,1);const row=parseFixtures(result.tsv).rows[0];assert.equal(row.fixture_date,'2027-01-11');assert.equal(row.start_time,'09:30');assert.equal(row.venue,'Ground, Oval');assert.equal(row.url,'');assert.ok(!result.tsv.includes('private'));
});
test('explicit Australian Eastern zone, folded summary and date-only start',()=>{
 const result=calendarToTsv(cal(event('Australian Capital\r\n  Territory v NSW','DTSTART;TZID=Australia/Melbourne:20270112T093000'),event('ACT v WA','DTSTART;VALUE=DATE:20270113')));
 assert.equal(result.count,2);assert.equal(parseFixtures(result.tsv).rows[1].start_time,null);
});
test('floating times, unknown zones, cancellations, recurring and wrong dates excluded',()=>{
 const result=calendarToTsv(cal(event('ACT v VIC','DTSTART:20270111T093000'),event('ACT v NSW','DTSTART;TZID=Australia/Perth:20270111T093000'),event('ACT v WA','DTSTART:20270111T000000Z','STATUS:CANCELLED'),event('ACT v SA','DTSTART:20270111T000000Z','RRULE:FREQ=DAILY'),event('ACT v QLD','DTSTART:20270211T000000Z')));
 assert.equal(result.count,0);assert.ok(result.warnings.length>=4);
});
test('duplicate calendar UID stages only once and private fields omitted',()=>{
 const e=event('ACT v VIC','DTSTART:20270111T000000Z','UID:private-id\nATTENDEE:mailto:example@example.com');
 const result=calendarToTsv(cal(e,e));assert.equal(result.count,1);assert.ok(!result.tsv.includes('private-id'));assert.ok(result.warnings.length);
});
test('bad or incomplete file stages no rows',()=>{assert.equal(calendarToTsv('html').count,0);assert.equal(calendarToTsv('BEGIN:VCALENDAR\nBEGIN:VEVENT').count,0);});
