import test from 'node:test';
import assert from 'node:assert/strict';
import {auditColumns,auditDescription,auditPerson} from '../src/travelAudit.js';
test('audit query only requests metadata',()=>{assert.equal(auditColumns,'id,occurred_at,actor_id,itinerary_id,item_id,affected_user_id,action,sharing_scope');});
test('sharing labels and unknown actors use safe metadata',()=>{assert.equal(auditDescription({action:'sharing_scope_changed',sharing_scope:'restricted',notes:'private'}),'Sharing scope changed · Restricted group');assert.equal(auditPerson(null),'System or maintenance');assert.equal(auditPerson('12345678-0000'), 'Account 12345678');assert.equal(auditPerson('a',[{user_id:'a',display_name:'Test administrator',email:'private'}]),'Test administrator');});
