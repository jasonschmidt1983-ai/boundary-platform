// Runs only against an ephemeral local Supabase stack. No hosted keys or test data.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHmac,randomBytes} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';

const env=Object.fromEntries(readFileSync(process.argv[2],'utf8').split(/\r?\n/).flatMap(line=>{
 const match=line.match(/^([A-Z_]+)=(.*)$/);
 return match?[[match[1],match[2].replace(/^"(.*)"$/,'$1')]]:[];
}));
function localOnly(value,protocol,port){
 const u=new URL(value);
 assert.equal(u.protocol,protocol);assert.ok(['127.0.0.1','localhost','[::1]'].includes(u.hostname),'Refusing non-local test endpoint');assert.equal(u.port,String(port));
 return u.toString();
}
const api=localOnly(env.API_URL,'http:',54321);
const db=localOnly(env.DB_URL,'postgresql:',54322);
const anon=env.ANON_KEY||env.PUBLISHABLE_KEY, service=env.SERVICE_ROLE_KEY||env.SECRET_KEY;
assert.ok(anon&&service,'Missing local Supabase keys');
const options={auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false}};
const privileged=createClient(api,service,options);
const workspace='a0402700-0000-4000-8000-000000000001';
const other='a0402700-0000-4000-8000-000000000099';
const password='Synthetic-only-'+randomBytes(16).toString('hex')+'!9a';
function sql(query){execFileSync('psql',[db,'-X','-v','ON_ERROR_STOP=1','-q','-c',query],{stdio:'pipe'});}
function must(result,label){if(result.error)throw Error(label+': '+(result.error.code||result.error.name||'request failed'));return result.data;}
const schema=[
 'supabase/schema.sql',
 'supabase/migrations/20261128114000_security_hardening.sql',
 'supabase/migrations/20261129_push_roles_match_run_sheets.sql',
 'supabase/migrations/20261129b_travel_itineraries.sql',
 'supabase/migrations/20261129c_accessibility_feedback.sql',
 'supabase/migrations/20261130012500_travel_workspace_consistency.sql',
 'supabase/migrations/20261130_link_squad_accounts.sql',
 'supabase/migrations/20261201_availability.sql',
 'supabase/migrations/20261211120000_announcement_reads.sql',
];
for(const path of schema){console.log('Apply '+path);execFileSync('psql',[db,'-X','-v','ON_ERROR_STOP=1','-q','-f',path],{stdio:'inherit'});}
const {buildReleaseSql}=await import('../../scripts/build-release-sql.mjs');
const releaseSql=buildReleaseSql();
// Rehearse a late failure after all ten migration components, using disposable local data only.
const applyRelease=input=>execFileSync('psql',[db,'-X','-v','ON_ERROR_STOP=1','--single-transaction','-q','-f','-'],{input,stdio:['pipe','pipe','pipe']});
assert.throws(()=>applyRelease(releaseSql+"\nselect 1/0;\n"),err=>String(err.stderr).includes('division by zero'),'Expected injected failure at end of migration');
const rollbackCheck=execFileSync('psql',[db,'-X','-A','-t','-v','ON_ERROR_STOP=1','-c',"select (to_regclass('public.boundary_competitions') is null and to_regclass('boundary_private.room_stays') is null and not exists(select 1 from information_schema.columns where table_schema='public' and table_name='tournament_fixtures' and column_name='score_state') and not exists(select 1 from pg_policies where policyname='admin_mfa_required'));"],{encoding:'utf8'}).trim();
assert.equal(rollbackCheck,'t','Failed migration left partial schema changes');
applyRelease(releaseSql);
console.log('PASS: ten-part release transaction rolled back after late failure, then applied successfully.');
// Explicit test grants for base tables; no grants to anon; RLS still controls rows.
// The hosted project's grants are not changed or assumed to match this harness.
sql("grant select on public.workspaces,public.memberships,public.member_contacts to authenticated; grant select,insert,update,delete on public.match_selections,public.squad_members,public.tournament_fixtures,public.workspace_settings,public.run_sheet_items to authenticated; notify pgrst,'reload schema';");
sql("insert into public.workspaces(id,name) values ('"+other+"','Synthetic other workspace');");
const roles={admin:'admin',coach:'coach',captain:'captain',assigned:'player',unassigned:'player',manager:'manager',vice:'vice_captain',other:'admin'};
const accounts={};
for(const [name,role] of Object.entries(roles)){
 const email=name+'@boundary-test.invalid';
 const user=must(await privileged.auth.admin.createUser({email,password,email_confirm:true}),'Create synthetic account').user;
 assert.match(user.id,/^[0-9a-f-]{36}$/i);
 const ws=name==='other'?other:workspace;
 sql("insert into public.memberships(user_id,workspace_id,role,display_name) values ('"+user.id+"','"+ws+"','"+role+"','Synthetic "+name+"');");
 const client=createClient(api,anon,options);
 must(await client.auth.signInWithPassword({email,password}),'Password sign-in '+name);
 accounts[name]={client,id:user.id,email};
}
function code(secret,now=Date.now()){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits=0,buffer=0;const bytes=[];
 for(const char of secret.toUpperCase().replace(/=+$/,'')){
  const n=alphabet.indexOf(char);assert.ok(n>=0,'Invalid TOTP secret encoding');
  buffer=(buffer<<5)|n;bits+=5;if(bits>=8){bits-=8;bytes.push((buffer>>bits)&255);}
 }
 const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(now/30000)));
 const digest=createHmac('sha1',Buffer.from(bytes)).update(counter).digest();
 const i=digest.at(-1)&15;return String((digest.readUInt32BE(i)&0x7fffffff)%1000000).padStart(6,'0');
}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const lastVerifiedWindow=new Map();
async function verify(client,factor,secret){
 // Avoid crossing a TOTP window during the verification request.
 if(lastVerifiedWindow.get(factor)===Math.floor(Date.now()/30000)||Date.now()%30000>26000)await delay(31000-Date.now()%30000);
 const challenge=must(await client.auth.mfa.challenge({factorId:factor}),'MFA challenge');
 const now=Date.now();
 must(await client.auth.mfa.verify({factorId:factor,challengeId:challenge.id,code:code(secret,now)}),'MFA verify');
 lastVerifiedWindow.set(factor,Math.floor(now/30000));
 assert.equal(must(await client.auth.mfa.getAuthenticatorAssuranceLevel(),'Assurance').currentLevel,'aal2');
}
const admin=accounts.admin.client;
const args={p_workspace:workspace,p_itinerary:null,p_expected_updated_at:null,p_title:'Synthetic itinerary',p_departure:'Synthetic airport',p_arrival:'Synthetic accommodation',p_notes:'Synthetic private note',p_whole_team:false,p_members:[accounts.assigned.id]};
let denied=await admin.rpc('boundary_save_itinerary',args);
assert.ok(denied.error,'AAL1 admin must not create itinerary');
assert.ok((await admin.rpc('boundary_save_dated_itinerary',{...args,p_competition:null,p_travel_date:'2027-01-10'})).error,'AAL1 admin must not save dated itinerary');
const factor=must(await admin.auth.mfa.enroll({factorType:'totp',friendlyName:'Synthetic local test'}),'MFA enrolment');
await verify(admin,factor.id,factor.totp.secret);
const otherAdmin=accounts.other.client;
const otherFactor=must(await otherAdmin.auth.mfa.enroll({factorType:'totp',friendlyName:'Synthetic cross-workspace test'}),'Other admin MFA enrolment');
await verify(otherAdmin,otherFactor.id,otherFactor.totp.secret);
const competition=must(await admin.from('boundary_competitions').insert({workspace_id:workspace,title:'Synthetic NCIC',kind:'tournament'}).select('id').single(),'Create competition');
const otherCompetition=must(await accounts.other.client.from('boundary_competitions').insert({workspace_id:other,title:'Synthetic other workspace competition',kind:'series'}).select('id').single(),'Other workspace competition');
const itinerary=must(await admin.rpc('boundary_save_dated_itinerary',{...args,p_competition:competition.id,p_travel_date:'2027-01-10'}),'AAL2 dated itinerary save');
assert.ok((await admin.rpc('boundary_save_scoped_itinerary',{...args,p_competition:otherCompetition.id})).error,'Cross-workspace travel link allowed');
assert.equal(must(await admin.from('travel_itineraries').select('competition_id').eq('id',itinerary).single(),'Linked itinerary').competition_id,competition.id);
assert.match(itinerary,/^[0-9a-f-]{36}$/i);
const savedDate=must(await admin.from('travel_itineraries').select('travel_date,updated_at').eq('id',itinerary).single(),'Saved date');
assert.equal(savedDate.travel_date,'2027-01-10');
assert.ok((await admin.rpc('boundary_save_dated_itinerary',{...args,p_itinerary:itinerary,p_expected_updated_at:savedDate.updated_at,p_competition:competition.id,p_travel_date:null})).error,'Missing date allowed');
assert.equal(must(await admin.rpc('boundary_save_dated_itinerary',{...args,p_itinerary:itinerary,p_expected_updated_at:savedDate.updated_at,p_competition:competition.id,p_travel_date:'2027-01-09'}),'Edit date'),itinerary);
assert.equal(must(await accounts.assigned.client.from('travel_itineraries').select('travel_date').eq('id',itinerary).single(),'Assigned date').travel_date,'2027-01-09');
assert.equal(must(await accounts.unassigned.client.from('travel_itineraries').select('travel_date').eq('id',itinerary),'Unassigned date').length,0);
must(await admin.from('travel_itinerary_items').insert({workspace_id:workspace,itinerary_id:itinerary,title:'Synthetic flight',detail:'Synthetic accommodation'}),'Add travel step');
const squad=must(await admin.from('squad_members').insert({workspace_id:workspace,display_name:'Synthetic player'}).select('id').single(),'Roster');
const selection=must(await admin.from('match_selections').insert({workspace_id:workspace,fixture_key:'synthetic-fixture',squad_member_id:squad.id,selected_for_match:true,published:false}).select('id').single(),'Selection');
const selectItin=c=>c.from('travel_itineraries').select('id,title').eq('id',itinerary);
const selectSteps=c=>c.from('travel_itinerary_items').select('id').eq('itinerary_id',itinerary);
const selectMembers=c=>c.from('travel_itinerary_members').select('user_id').eq('itinerary_id',itinerary);
async function visible(c,expected,label){
 for(const [query,kind] of [[selectItin(c),'itinerary'],[selectSteps(c),'steps'],[selectMembers(c),'assignments']]){
  const result=await query;assert.equal(must(result,label+' '+kind).length,expected,label+' '+kind);
 }
}
await visible(admin,1,'AAL2 admin');
await visible(accounts.assigned.client,1,'Assigned player');
for(const role of ['coach','captain','unassigned','manager','vice','other'])await visible(accounts[role].client,0,role);
const anonymous=createClient(api,anon,options);
for(const q of [selectItin(anonymous),selectSteps(anonymous),selectMembers(anonymous)]){const r=await q;assert.ok(r.error||r.data?.length===0,'Anonymous exposure');}
for(const role of ['assigned','unassigned','coach','captain','manager','vice','other']){
 const c=accounts[role].client;
 const r=await c.from('travel_itineraries').update({title:'Unauthorised'}).eq('id',itinerary).select('id');
 assert.ok(r.error||r.data?.length===0,role+' edited travel');
 const rpc=await c.rpc('boundary_save_itinerary',args);assert.ok(rpc.error,role+' called privileged save');
 assert.ok((await c.rpc('boundary_save_dated_itinerary',{...args,p_competition:competition.id,p_travel_date:'2027-01-10'})).error,role+' called privileged dated save');
}
const c=accounts.coach.client;
assert.equal(must(await c.from('match_selections').update({published:true}).eq('id',selection.id).select('id'),'Coach publish').length,1);
assert.equal(must(await accounts.captain.client.from('match_selections').update({batting_order:1}).eq('id',selection.id).select('id'),'Captain select').length,1);
const attempted=await accounts.assigned.client.from('match_selections').update({batting_order:9}).eq('id',selection.id).select('id');
assert.ok(attempted.error||attempted.data?.length===0,'Player edited selection');
assert.equal(must(await accounts.assigned.client.from('match_selections').select('id').eq('id',selection.id),'Published team visible').length,1);
const audit=must(await admin.from('travel_audit_log').select('*').eq('itinerary_id',itinerary),'Read audit');
assert.ok(audit.length>=3);assert.ok(!JSON.stringify(audit).includes('Synthetic private'));
const auditDenied=await accounts.assigned.client.from('travel_audit_log').select('id').eq('itinerary_id',itinerary);
assert.ok(auditDenied.error||auditDenied.data?.length===0);
const tamper=await admin.from('travel_audit_log').delete().eq('itinerary_id',itinerary);assert.ok(tamper.error,'Browser admin must not delete audit');
// Transactional match and run-sheet operations use actual structured fixture IDs.
const realFixture=must(await admin.from('tournament_fixtures').insert({workspace_id:workspace,match_label:'Synthetic transaction fixture',status:'scheduled'}).select('id').single(),'Structured fixture');
const secondSquad=must(await admin.from('squad_members').insert({workspace_id:workspace,display_name:'Synthetic second player'}).select('id').single(),'Second roster');
const selArgs={p_workspace:workspace,p_fixture:realFixture.id,p_member:squad.id,p_selected:true,p_batting:1,p_expected_updated_at:null};
assert.ok((await accounts.assigned.client.rpc('boundary_save_match_selection',selArgs)).error,'Ordinary player saved selection');
const selId=must(await accounts.coach.client.rpc('boundary_save_match_selection',selArgs),'Coach atomic select');
const expected=[{id:squad.id,batting_order:1}];
assert.equal(must(await accounts.captain.client.rpc('boundary_publish_match_selection',{p_workspace:workspace,p_fixture:realFixture.id,p_expected:expected}),'Captain atomic publish'),1);
const selectionRows=client=>client.from('match_selections').select('*').eq('fixture_key',realFixture.id);
assert.equal(must(await selectionRows(accounts.assigned.client),'Published atomic selection').length,1);
assert.ok((await accounts.coach.client.rpc('boundary_save_match_selection',{...selArgs,p_batting:2})).error,'Stale selection edit accepted');
assert.equal(must(await selectionRows(accounts.assigned.client),'Rejected edit preserved publication').length,1);
assert.ok((await accounts.coach.client.rpc('boundary_save_match_selection',{...selArgs,p_member:secondSquad.id,p_batting:31})).error,'Invalid batting order accepted');
assert.equal(must(await selectionRows(accounts.assigned.client),'Invalid edit preserved publication').length,1);
must(await accounts.coach.client.rpc('boundary_save_match_selection',{...selArgs,p_member:secondSquad.id,p_batting:2}),'Second atomic edit');
assert.equal(must(await selectionRows(accounts.assigned.client),'Atomic edit returns entire selection to draft').length,0);
assert.ok((await accounts.captain.client.rpc('boundary_publish_match_selection',{p_workspace:workspace,p_fixture:realFixture.id,p_expected:expected})).error,'Outdated publication accepted');
const refreshed=must(await selectionRows(admin),'Fresh selections').map(x=>({id:x.squad_member_id,batting_order:x.batting_order})).sort((a,b)=>a.id.localeCompare(b.id));
assert.equal(must(await accounts.captain.client.rpc('boundary_publish_match_selection',{p_workspace:workspace,p_fixture:realFixture.id,p_expected:refreshed}),'Publish refreshed selection'),2);
const shiftArgs={p_workspace:workspace,p_fixture:realFixture.id,p_minutes:60};
assert.ok((await accounts.coach.client.rpc('boundary_shift_match_run_sheet',shiftArgs)).error,'Coach shifted operational run sheet');
const oldStandard=must(await admin.from('run_sheet_items').select('id,time').eq('workspace_id',workspace).is('fixture_id',null).order('id'),'Standard schedule before shift');
assert.ok(must(await admin.rpc('boundary_shift_match_run_sheet',shiftArgs),'Atomic time shift')>0);
assert.deepEqual(must(await admin.from('run_sheet_items').select('id,time').eq('workspace_id',workspace).is('fixture_id',null).order('id'),'Unchanged standard'),oldStandard);
const timedOverrides=()=>admin.from('run_sheet_items').select('id,time').eq('fixture_id',realFixture.id).order('id');
const priorOverrides=must(await timedOverrides(),'Shifted overrides');assert.ok(priorOverrides.length>0);
const late=must(await admin.from('run_sheet_items').insert({workspace_id:workspace,fixture_id:realFixture.id,time:'23:50',title:'Synthetic late step',visible_to:['player']}).select('id').single(),'Late step');
const beforeRejected=must(await timedOverrides(),'Before rejected shift');
assert.ok((await admin.rpc('boundary_shift_match_run_sheet',shiftArgs)).error,'Cross-midnight shift accepted');
assert.deepEqual(must(await timedOverrides(),'Failed shift rolled back every row'),beforeRejected);
must(await admin.from('run_sheet_items').delete().eq('id',late.id),'Delete synthetic late step');
must(await admin.from('tournament_fixtures').delete().eq('id',realFixture.id),'Delete fixture');
assert.equal(must(await selectionRows(admin),'Fixture deletion removes selection').length,0);
assert.equal(must(await timedOverrides(),'Fixture deletion removes overrides').length,0);

// Room permissions are tested using real Auth-issued JWTs and direct REST.
const roomRead=client=>client.rpc('boundary_room_plans',{p_workspace:workspace});
// Inspect complete scalar values and explicitly assert the room fields. A three-digit
// substring in a random UUID or timestamp is not a room number disclosure.
function containsScalar(value,needle){if(value===needle)return true;if(Array.isArray(value))return value.some(v=>containsScalar(v,needle));if(value&&typeof value==='object')return Object.values(value).some(v=>containsScalar(v,needle));return false;}
assert.equal(containsScalar({id:'0000094-abcd',time:'12:00:00.094'},'094'),false);
assert.equal(containsScalar({rooms:[{hotel_room_number:'094'}]},'094'),true);
const plan={competition_id:competition.id,label:'Synthetic stay',check_in:'2027-01-10',check_out:'2027-01-15',review_on:'2027-02-14',published:false,rooms:[{label:'Room 1',hotel_room_number:'094',capacity:3,occupants:[accounts.assigned.id,accounts.captain.id]},{label:'Room 2',hotel_room_number:'812-A',capacity:1,occupants:[accounts.vice.id]}]};
const saveRoom=(client,id,rev,p)=>client.rpc('boundary_save_room_plan',{p_workspace:workspace,p_stay:id,p_revision:rev,p_plan:p});
assert.ok((await saveRoom(admin,null,null,{...plan,competition_id:otherCompetition.id})).error,'Cross-workspace room link allowed');
const roomStay=must(await saveRoom(admin,null,null,plan),'Create room draft');
assert.equal(must(await roomRead(admin),'Linked room plan').stays[0].competition_id,competition.id);
assert.equal(must(await roomRead(accounts.assigned.client),'Draft hidden').stays.length,0);
for(const role of ['manager','coach']){
 const d=must(await roomRead(accounts[role].client),'Staff draft '+role);assert.equal(d.stays[0].rooms.length,2);assert.equal(d.editable,false);assert.equal(d.members.length,0);assert.equal(d.stays[0].rooms[0].occupants[0].user_id,null);assert.equal(d.room_numbers,role==='manager');if(role==='manager'){assert.equal(d.stays[0].rooms[0].hotel_room_number,'094');assert.equal(d.stays[0].rooms[1].hotel_room_number,'812-A');}else{assert.ok(d.stays[0].rooms.every(r=>!Object.hasOwn(r,'hotel_room_number')));}
}
let roomState=must(await roomRead(admin),'Admin draft').stays[0];
assert.equal(roomState.rooms[0].hotel_room_number,'094');
assert.ok((await saveRoom(admin,roomStay,roomState.revision,{...plan,rooms:[plan.rooms[0],{...plan.rooms[1],hotel_room_number:'094'}]})).error,'Duplicate hotel room number allowed');
assert.ok((await saveRoom(admin,roomStay,roomState.revision,{...plan,rooms:[{...plan.rooms[0],hotel_room_number:'door/code'},plan.rooms[1]]})).error,'Invalid hotel room number allowed');
const invalid={...plan,rooms:[{...plan.rooms[0],capacity:1},plan.rooms[1]]};
assert.ok((await saveRoom(admin,roomStay,roomState.revision,invalid)).error,'Overcapacity allowed');
assert.ok((await saveRoom(admin,roomStay,roomState.revision,{...plan,rooms:[plan.rooms[0],{...plan.rooms[1],occupants:[accounts.assigned.id]}]})).error,'Duplicate allocation allowed');
assert.ok((await saveRoom(admin,null,null,{...plan,label:'Overlapping stay'})).error,'Overlapping stay allowed');
assert.ok((await saveRoom(admin,roomStay,roomState.revision,{...plan,rooms:[{label:'Cross workspace',capacity:2,occupants:[accounts.other.id]}]})).error,'Cross-workspace allocation allowed');
assert.equal(must(await roomRead(admin),'Rollback').stays[0].revision,roomState.revision);
must(await saveRoom(admin,roomStay,roomState.revision,{...plan,published:true}),'Publish rooms');
assert.ok((await saveRoom(admin,roomStay,roomState.revision,plan)).error,'Stale revision allowed');
for(const role of ['assigned','captain','vice']){
 const d=must(await roomRead(accounts[role].client),'Own room '+role);assert.equal(d.stays.length,1);assert.equal(d.stays[0].rooms.length,1);assert.equal(d.stays[0].rooms[0].label,role==='vice'?'Room 2':'Room 1');assert.equal(d.members.length,0);assert.equal(d.audit.length,0);assert.ok(d.stays[0].rooms[0].occupants.some(o=>o.is_self));assert.ok(d.stays[0].rooms[0].occupants.every(o=>o.user_id===null));assert.equal(d.room_numbers,false);assert.equal(d.stays[0].rooms[0].hotel_room_number,role==='vice'?'812-A':'094','Occupant must see own published number');assert.ok(!containsScalar(d,role==='vice'?'094':'812-A'),'Another room number leaked');
}
for(const role of ['unassigned','other'])assert.equal(must(await roomRead(accounts[role].client),'No room '+role).stays.length,0);
const coachPublished=must(await roomRead(accounts.coach.client),'Coach without assignment');assert.ok(coachPublished.stays[0].rooms.every(r=>!Object.hasOwn(r,'hotel_room_number')));
for(const role of ['coach','manager','captain','assigned','vice','unassigned','other'])assert.ok((await saveRoom(accounts[role].client,roomStay,2,plan)).error,'Unauthorised room edit '+role);
assert.ok((await roomRead(anonymous)).error,'Anonymous room access');
assert.ok((await accounts.manager.client.schema('boundary_private').from('room_stays').select('id')).error,'Private table exposed');
const roomHistory=must(await roomRead(admin),'Room audit').audit;assert.equal(roomHistory.length,2);assert.ok(roomHistory.every(a=>!Object.hasOwn(a,'hotel_room_number')));
const managerRooms=must(await roomRead(accounts.manager.client),'Manager published room numbers');assert.equal(managerRooms.stays[0].rooms[0].hotel_room_number,'094');assert.equal(managerRooms.stays[0].rooms[1].hotel_room_number,'812-A');
 // Publish a move and coach assignment, ensuring no other room numbers are returned.
 const revisionBeforeMove=must(await roomRead(admin),'Read revision before move').stays[0].revision;
 const moved={...plan,published:true,rooms:[{...plan.rooms[0],occupants:[accounts.captain.id]},{...plan.rooms[1],capacity:3,occupants:[accounts.vice.id,accounts.assigned.id,accounts.coach.id]}]};
 must(await saveRoom(admin,roomStay,revisionBeforeMove,moved),'Move assigned player and assign coach');
 const movedPlayer=must(await roomRead(accounts.assigned.client),'Moved player');
 assert.equal(movedPlayer.stays[0].rooms.length,1);assert.equal(movedPlayer.stays[0].rooms[0].hotel_room_number,'812-A');assert.ok(!containsScalar(movedPlayer,'094'),'Former room number remained visible');
 const assignedCoach=must(await roomRead(accounts.coach.client),'Coach own number only');assert.equal(assignedCoach.stays[0].rooms.length,2);assert.ok(!Object.hasOwn(assignedCoach.stays[0].rooms[0],'hotel_room_number'));assert.equal(assignedCoach.stays[0].rooms[1].hotel_room_number,'812-A');
 const currentRev=must(await roomRead(admin),'Current revision').stays[0].revision;
 must(await saveRoom(admin,roomStay,currentRev,{...moved,published:false}),'Withdraw room publication');
 assert.equal(must(await roomRead(accounts.assigned.client),'Unpublished moved player').stays.length,0);
 assert.ok(must(await roomRead(accounts.coach.client),'Unpublished assigned coach').stays[0].rooms.every(r=>!Object.hasOwn(r,'hotel_room_number')));
 const unpublishedRev=must(await roomRead(admin),'Unpublished revision').stays[0].revision;
 must(await saveRoom(admin,roomStay,unpublishedRev,{...moved,published:true}),'Republish moved plan');


// Exercise the actual React app on narrow and wide screens using the same local data.
const {runBrowserSmoke}=await import('./browser-smoke.mjs');
await runBrowserSmoke({api,anon,accounts,password,expectedNumbers:{assigned:'812-A',coach:'812-A',manager:'812-A'},otherNumber:'094'});

// Revoke membership while the assigned player still holds a valid Auth-issued JWT.
sql("delete from public.memberships where user_id='"+accounts.assigned.id+"' and workspace_id='"+workspace+"';");
await visible(accounts.assigned.client,0,'Revoked player, same token');
assert.equal(must(await roomRead(accounts.assigned.client),'Revoked room access').stays.length,0);
assert.equal(must(await roomRead(accounts.captain.client),'Remaining captain').stays[0].rooms[0].occupants.length,1);
assert.equal(must(await roomRead(accounts.vice.client),'Remaining roommates').stays[0].rooms[0].occupants.length,2);
assert.equal(must(await admin.from('travel_itinerary_members').select('user_id').eq('itinerary_id',itinerary),'Revoked assignment').length,0);
// Fresh password sign-in must require authenticator again.
must(await admin.auth.signOut({scope:'local'}),'Sign out');
must(await admin.auth.signInWithPassword({email:accounts.admin.email,password}),'Fresh password sign-in');
assert.equal(must(await admin.auth.mfa.getAuthenticatorAssuranceLevel(),'Fresh assurance').currentLevel,'aal1');
assert.equal(must(await selectItin(admin),'AAL1 read').length,0);
assert.ok((await roomRead(admin)).error,'AAL1 room read allowed');
await verify(admin,factor.id,factor.totp.secret);
assert.equal(must(await selectItin(admin),'AAL2 restored').length,1);
// Recover using a distinct second factor, not an insecure MFA bypass.
const backup=must(await admin.auth.mfa.enroll({factorType:'totp',friendlyName:'Synthetic backup authenticator'}),'Backup factor enrolment');
await verify(admin,backup.id,backup.totp.secret);
assert.equal(must(await admin.auth.mfa.listFactors(),'Two factors').totp.length,2);
must(await admin.auth.signOut({scope:'local'}),'Sign out before recovery');
must(await admin.auth.signInWithPassword({email:accounts.admin.email,password}),'Recovery password sign-in');
assert.equal(must(await admin.auth.mfa.getAuthenticatorAssuranceLevel(),'Recovery AAL1').currentLevel,'aal1');
assert.equal(must(await selectItin(admin),'Recovery cannot bypass verification').length,0);
await verify(admin,backup.id,backup.totp.secret);
assert.equal(must(await selectItin(admin),'Recovery factor restores authorised access').length,1);
console.log('PASS: backup TOTP factor recovery from fresh sign-in.');
console.log('PASS: real local Auth password + TOTP, REST row policies, sharing, team editing, audit, room allocations and membership revocation.');
