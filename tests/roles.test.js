import test from 'node:test';
import assert from 'node:assert/strict';
import {canAdminEdit,canEditMatchTeam} from '../src/roles.js';
test('admin only can edit shared management data',()=>{for(const role of ['manager','coach','captain','vice_captain','support','player',null,undefined])assert.equal(canAdminEdit(role),false);assert.equal(canAdminEdit('admin'),true);});
test('only admin, coach and captain can select and publish match teams',()=>{for(const role of ['admin','coach','captain'])assert.equal(canEditMatchTeam(role),true);for(const role of ['manager','vice_captain','support','player',null])assert.equal(canEditMatchTeam(role),false);});
