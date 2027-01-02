import test from 'node:test';import assert from 'node:assert/strict';
import {IDLE_MS,idleExpired,retentionDate,reviewDue,localDate} from '../src/sessionPrivacy.js';
test('15 minute idle boundary and backward clock fail closed',()=>{const last=1000000;assert.equal(idleExpired(last,last+IDLE_MS-1),false);assert.equal(idleExpired(last,last+IDLE_MS),true);assert.equal(idleExpired(last,last-1),true);assert.equal(idleExpired(0,last),false);});
test('review dates use calendar days across months and leap years',()=>{assert.equal(retentionDate('2027-01-15',30),'2027-02-14');assert.equal(retentionDate('2028-02-01',30),'2028-03-02');assert.equal(retentionDate('2027-02-30',30),null);assert.equal(retentionDate('2027-01-15',15),null);assert.equal(retentionDate('',90),null);});
test('Sydney review date and due cutoff',()=>{assert.equal(localDate(new Date('2027-01-15T14:00:00Z')),'2027-01-16');assert.equal(reviewDue('2027-01-16','2027-01-16'),true);assert.equal(reviewDue('2027-01-17','2027-01-16'),false);assert.equal(reviewDue(null,'2027-01-16'),false);});

test('lock screen hands the email and whether a code was sent to the code screen once', async () => {
 const {saveLockHandoff,readLockHandoff,clearLockHandoff,RESET_KEY}=await import('../src/sessionPrivacy.js');
 const m=new Map();const store={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};
 assert.equal(readLockHandoff(store),null);
 saveLockHandoff(store,'player@example.com',true);
 assert.deepEqual(readLockHandoff(store),{email:'player@example.com',sent:true});
 saveLockHandoff(store,'',false);
 assert.deepEqual(readLockHandoff(store),{email:'',sent:false});
 clearLockHandoff(store);assert.equal(readLockHandoff(store),null);
 store.setItem(RESET_KEY,'not json');assert.equal(readLockHandoff(store),null);
 assert.equal(readLockHandoff(null),null);
 assert.equal(readLockHandoff({getItem(){throw Error('blocked');}}),null);
});
