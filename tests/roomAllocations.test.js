import test from 'node:test';import assert from 'node:assert/strict';
import {moveRoomMember,validateRoomPlan,roomPlanPayload} from '../src/roomAllocations.js';
const base=()=>({label:'Stay',check_in:'2027-01-10',check_out:'2027-01-15',review_on:'',published:true,rooms:[{key:'a',label:'Room 1',capacity:2,occupants:['x','y']},{key:'b',label:'Room 2',capacity:1,occupants:[]}]});
test('move removes old assignment and adds new one',()=>{const p=moveRoomMember(base(),'x','b');assert.deepEqual(p.rooms.map(r=>r.occupants),[['y'],['x']]);assert.equal(validateRoomPlan(p),'');});
test('reject overcapacity, duplicate members, duplicate labels and invalid dates',()=>{let p=base();p.rooms[0].capacity=1;assert.match(validateRoomPlan(p),/capacity/);p=base();p.rooms[1].occupants=['x'];assert.match(validateRoomPlan(p),/once/);p=base();p.rooms[1].label='room 1';assert.match(validateRoomPlan(p),/different/);p=base();p.check_out=p.check_in;assert.match(validateRoomPlan(p),/dates/);});
test('payload excludes view-only data',()=>{const p=base();p.email='private';assert.equal(roomPlanPayload(p).email,undefined);assert.equal(roomPlanPayload(p).rooms[0].key,undefined);});
