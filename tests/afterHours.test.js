import test from 'node:test';import assert from 'node:assert/strict';
import {ACTIVITY_TEMPLATES,newActivity,activityFromLeg,validateActivities,activityFields,activityRows,activityStart,displayActivityTime,selectedAttendees,eligibleAttendees,sortSchedules,countOf,daySummary} from '../src/afterHours.js';
test('templates and multiple dated activities',()=>{assert.ok(ACTIVITY_TEMPLATES.includes('Free time'));const first={...newActivity('2027-01-10'),title:'Free time',start:'16:00',end:'17:30'},second={...newActivity('2027-01-10'),title:'Dinner',start:'18:00'};assert.equal(validateActivities([first,second]),'');const rows=activityRows([first,second],'workspace','schedule',3);assert.equal(rows[0].item_time,'16:00 - 17:30');assert.equal(rows[1].sort_order,4);assert.equal(rows[0].itinerary_id,'schedule');assert.equal(activityStart(rows[0].item_time),960);assert.equal(displayActivityTime(rows[0].item_time),'4:00 pm to 5:30 pm');assert.equal(activityFromLeg(rows[0]).end,'17:30');assert.equal(activityFromLeg({item_time:'7:45 pm'}).start,'19:45');assert.ok(validateActivities([{...first,end:'15:00'}]));assert.ok(validateActivities([{...first,date:''}]));assert.ok(validateActivities([{...first,start:'25:00'}]));});
test('select all only current eligible accounts, including admin for after-hours',()=>{const members=[{user_id:'a',role:'admin'},{user_id:'p',role:'player'},{user_id:'c',role:'coach'}];assert.deepEqual(eligibleAttendees(members).map(m=>m.user_id),['p','c']);assert.deepEqual(selectedAttendees(members,['a','p','p','old'],true),['a','p']);assert.deepEqual(selectedAttendees(members,['a','p','old']),['p']);});
test('schedules run in date order, not alphabetical order',()=>{
 const days=[['FRI 15 JAN','2027-01-15'],['MON 11 JAN','2027-01-11'],['SAT 16 JAN','2027-01-16'],['SAT 9 JAN','2027-01-09'],['SUN 10 JAN','2027-01-10'],['THU 14 JAN','2027-01-14'],['TUE 12 JAN','2027-01-12'],['WED 13 JAN','2027-01-13']];
 const schedules=[{id:'none',title:'No activities yet'},...days.map(([title])=>({id:title,title}))],before=schedules.map(s=>s.id);
 const items=days.map(([title,item_date])=>({itinerary_id:title,item_date,item_time:'06:45'}));
 assert.deepEqual(sortSchedules(schedules,items).map(s=>s.title),['SAT 9 JAN','SUN 10 JAN','MON 11 JAN','TUE 12 JAN','WED 13 JAN','THU 14 JAN','FRI 15 JAN','SAT 16 JAN','No activities yet']);
 assert.deepEqual(schedules.map(s=>s.id),before);
});
test('schedule order uses the earliest activity, then start time, across years',()=>{
 const schedules=[{id:'evening',title:'A'},{id:'morning',title:'B'},{id:'december',title:'C'}];
 const items=[{itinerary_id:'evening',item_date:'2027-01-10',item_time:'19:00'},{itinerary_id:'morning',item_date:'2027-01-11',item_time:'06:00'},{itinerary_id:'morning',item_date:'2027-01-10',item_time:'6:45 am'},{itinerary_id:'december',item_date:'2026-12-31',item_time:null},{itinerary_id:'december',item_date:null,item_time:'06:00'}];
 assert.deepEqual(sortSchedules(schedules,items).map(s=>s.id),['december','morning','evening']);
 assert.deepEqual(sortSchedules([],[]),[]);
});
test('a closed section says what is inside',()=>{
 const on=item_date=>({item_date});
 assert.equal(daySummary([on('2027-01-16'),on('2027-01-09'),on('2027-01-09'),on(null)]),'2 days, Sat 9 Jan to Sat 16 Jan');
 assert.equal(daySummary([on('2027-01-09')]),'1 day, Sat 9 Jan');
 assert.equal(daySummary([on(null)]),'');assert.equal(daySummary([]),'');
 assert.equal(countOf(1,'activity','activities'),'1 activity');assert.equal(countOf(0,'step'),'0 steps');
});
