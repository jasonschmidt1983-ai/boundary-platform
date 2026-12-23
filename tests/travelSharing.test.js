import test from 'node:test';import assert from 'node:assert/strict';import {itineraryArgs,datedItineraryArgs,itineraryDate,sortItineraries} from '../src/travelSharing.js';
test('one RPC includes revision and deduplicated assigned travellers',()=>{const a=itineraryArgs('w',{id:'i',updated_at:'v'},{title:' Group ',members:['a','b','a'],notes:' x '});assert.equal(a.p_expected_updated_at,'v');assert.deepEqual(a.p_members,['a','b']);assert.equal(a.p_title,'Group');assert.equal(a.p_notes,'x');});
test('whole team explicitly clears individual assignments; new defaults restricted',()=>{assert.deepEqual(itineraryArgs('w',null,{title:'x',whole_team:true,members:['a']}).p_members,[]);const a=itineraryArgs('w',null,{title:'x'});assert.equal(a.p_whole_team,false);assert.equal(a.p_itinerary,null);assert.equal(a.p_expected_updated_at,null);});

test('itinerary can be linked to a tournament or remain unassigned',()=>{assert.equal(itineraryArgs('w',null,{title:'x',competition_id:'c'}).p_competition,'c');assert.equal(itineraryArgs('w',null,{title:'x'}).p_competition,null);});

test('dates save in the same RPC as private attendee assignments',()=>{
 const a=datedItineraryArgs('w',{id:'i',updated_at:'v'},{title:'Travel',travel_date:'2027-01-10',members:['a','a']});
 assert.equal(a.p_travel_date,'2027-01-10');assert.equal(a.p_expected_updated_at,'v');assert.deepEqual(a.p_members,['a']);
});
test('chronological sorting prefers explicit dates, then earliest legacy step, then undated',()=>{
 const rows=[{id:'u',title:'A'},{id:'b',title:'B',travel_date:'2027-01-15'},{id:'a',title:'Z'},{id:'c',title:'A',travel_date:'2027-01-15'}];
 const legs=[{itinerary_id:'a',item_date:'2027-01-12'},{itinerary_id:'a',item_date:'2027-01-10'},{itinerary_id:'b',item_date:'2027-01-01'}];
 assert.equal(itineraryDate(rows[1],legs),'2027-01-15');
 assert.equal(itineraryDate(rows[2],legs),'2027-01-10');assert.equal(itineraryDate(rows[0],legs),null);
 assert.deepEqual(sortItineraries(rows,legs).map(r=>r.id),['a','c','b','u']);assert.equal(rows[0].id,'u');
});
