import test from 'node:test';import assert from 'node:assert/strict';
import {scrubError,requestError,createErrorLog} from '../src/errorLog.js';
import {searchMembers,searchSummary,memberDates} from '../src/memberSearch.js';
import {isOff,alertOutcome,FEATURES} from '../src/features.js';
import {createViewAsClient} from '../src/viewAs.js';

test('error reports keep the fault and drop everything personal',()=>{
 assert.equal(scrubError("TypeError: Cannot read properties of undefined (reading 'title')"),'TypeError: Cannot read properties of undefined (reading [text])');
 for(const [raw,secret] of [
  ['Unexpected token in JSON "Bus leaves at 6 am from the motel"','motel'],['Failed for “Room 812 with Sam','Sam'],["Invalid 'Sam's seat 4A' value",'4A'],
  ['No user sam.lee@example.com','sam.lee'],['Call 0400 000 123 now','0400'],['code 123456 rejected','123456'],
  ['Bad token eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIn0.abc','eyJ'],['at https://x.test/#access_token=abc','access_token'],
  ['duplicate key (email)=(sam@x.test) exists','sam'],['Key (title)=(Flight QF1 to Perth) exists','Perth'],
 ])assert.ok(!scrubError(raw).includes(secret),raw+' -> '+scrubError(raw));
 assert.ok(scrubError('word '.repeat(500)).length<=200);assert.equal(scrubError(''),'Unknown error');
});
test('failed requests are named without their query, and sign-in is never reported',()=>{
 const base='https://x.supabase.co';
 assert.equal(requestError(base+'/rest/v1/announcements?body=eq.secret','post',500),'POST announcements returned 500');
 assert.equal(requestError(base+'/rest/v1/rpc/boundary_set_switch',undefined,403),'GET boundary_set_switch returned 403');
 assert.equal(requestError(base+'/functions/v1/boundary-push','POST',503),'POST boundary-push returned 503');
 for(const [path,status] of [['/auth/v1/token',400],['/functions/v1/boundary-push',403],['/rest/v1/rpc/boundary_log_error',500],['/rest/v1/push_subscriptions',409]])assert.equal(requestError(base+path,'POST',status),null,path);
});
test('error log waits for a sender, ignores lost signal and does not flood',async()=>{
 let t=0;const sent=[],log=createErrorLog(()=>t);
 assert.equal(log.report(Error('early')),false);
 log.setSender((message,page)=>{sent.push([page,message]);throw Error('offline');});log.setPage('travel');
 assert.equal(log.report(Error('Failed to fetch')),false);
 assert.equal(log.report(Error('a')),true);assert.equal(log.report(Error('a')),false);
 for(let i=0;i<30;i++)log.report(Error('x'+String.fromCharCode(97+i)));
 await new Promise(r=>setTimeout(r));
 assert.equal(sent.length,10);assert.deepEqual(sent[0],['travel','Error: a']);
 t=61000;assert.equal(log.report(Error('a')),true);
});
test('error log skips empty cross-site script reports but keeps real ones',()=>{
 const log=createErrorLog(()=>0);log.setSender(()=>{});
 assert.equal(log.report('Script error.'),false);
 assert.equal(log.report('Script error'),false);
 assert.equal(log.report(Error('Script error in roster')),true);
});
const label=r=>({player:'Player',coach:'Head coach',admin:'Administrator'})[r];
test('search matches name, email and the role people see',()=>{
 const people=[{display_name:'Alex Player',email:'a@x.test',role:'coach'},{display_name:'Sam',email:'sam@y.test',role:'player'},{display_name:null,email:null,role:'admin'}];
 const find=q=>searchMembers(people,q,label).length;
 assert.equal(find(''),3);assert.equal(find('PLAYER'),2);assert.equal(find('head coach'),1);assert.equal(find('sam y.test'),1);assert.equal(find('zzz'),0);
 assert.equal(searchSummary(1,3),'1 of 3 people match');assert.equal(searchSummary(0,3),'No one matches');assert.equal(searchSummary(1,1),'1 person');
});
test('every member shows an invited and first sign-in date, without inventing one',()=>{
 const at='2026-12-05T02:00:00Z';
 assert.deepEqual(memberDates({invite_sent:true,invited_at:at,first_signed_in_at:at,last_sign_in_at:at}),['Invited 5 Dec 2026','First signed in 5 Dec 2026','Last signed in 5 Dec 2026']);
 assert.deepEqual(memberDates({invite_sent:false,created_at:at,invited_at:at}),['Added 5 Dec 2026','Has not signed in yet']);
 assert.equal(memberDates({first_signed_in_at:at,first_sign_in_estimated:true})[1],'First signed in on or before 5 Dec 2026');
 // The current live function does not send the new fields yet.
 assert.deepEqual(memberDates({invited_at:at,last_sign_in_at:at}).slice(0,2),['Invited 5 Dec 2026','First sign-in date not recorded']);
});
test('features are on unless switched off, and every notice is plain',()=>{
 assert.equal(isOff([],'travel'),false);assert.equal(isOff([{feature:'travel',enabled:false}],'travel'),true);assert.equal(isOff([{feature:'travel',enabled:true}],'travel'),false);
 assert.deepEqual(FEATURES.map(f=>f.id),['push','scores','travel','announcements','availability']);
 for(const f of FEATURES)assert.ok(f.notice.includes('Nothing is wrong with your phone or your account.')&&!/error|fail/i.test(f.notice));
 assert.equal(alertOutcome({switched_off:'push'},'sent','failed'),'No phone alert was sent, because phone alerts are switched off.');
 assert.equal(alertOutcome({switched_off:'travel'},'sent','failed'),'No phone alert was sent, because travel and logistics is switched off.');
 assert.equal(alertOutcome({sent:2},'sent','failed'),'sent');assert.equal(alertOutcome(null,'sent','failed'),'failed');
});
test('view-as client reads the member snapshot and refuses every way to change or send',async()=>{
 let loads=0,ended=0;
 const data={ended:false,events:[{id:2,workspace_id:'w',event_date:'2027-02-01'},{id:1,workspace_id:'w',event_date:'2027-01-01'},{id:3,workspace_id:'other',event_date:null}],boundary_room_plans:{stays:[]}};
 const c=createViewAsClient({view:{user_id:'m'},load:async()=>{loads++;return {data,error:null};},onEnded:()=>ended++});
 assert.deepEqual((await c.from('events').select('*').eq('workspace_id','w').order('event_date')).data.map(x=>x.id),[1,2]);
 assert.equal((await c.from('events').select('*').eq('id',1).maybeSingle()).data.id,1);
 assert.deepEqual((await c.rpc('boundary_room_plans')).data,{stays:[]});assert.equal(loads,1);
 for(const attempt of [c.from('availability').upsert({}),c.from('events').insert({}).select().single(),c.from('events').update({}).eq('id',1),c.from('events').delete().eq('id',1),c.from('member_contacts').select('*'),c.rpc('boundary_set_switch'),c.functions.invoke('boundary-push'),c.auth.updateUser({})])
  assert.equal((await attempt).error.code,'VIEW_AS_READ_ONLY');
 const over=createViewAsClient({view:{user_id:'m'},load:async()=>({data:{ended:true},error:null}),onEnded:()=>ended++});
 assert.ok((await over.from('events').select('*')).error);assert.equal(ended,1);
});
