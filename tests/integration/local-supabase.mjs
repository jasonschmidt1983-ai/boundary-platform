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
 'docs/STAGING_MATCH_OPERATIONS.sql',
 'docs/STAGING_ADMIN_PERMISSIONS.sql',
 'docs/STAGING_TRAVEL_AUDIT.sql',
 'docs/STAGING_TRAVEL_RETENTION.sql',
 'docs/STAGING_TRAVEL_SHARING.sql',
 'docs/STAGING_ADMIN_MFA.sql',
 'docs/STAGING_TRIGGER_HARDENING.sql'
];
for(const path of schema){console.log('Apply '+path);execFileSync('psql',[db,'-X','-v','ON_ERROR_STOP=1','-q','-f',path],{stdio:'inherit'});}
// Explicit test grants for base tables; no grants to anon; RLS still controls rows.
// The hosted project's grants are not changed or assumed to match this harness.
sql("grant select on public.workspaces,public.memberships,public.member_contacts to authenticated; grant select,insert,update,delete on public.match_selections,public.squad_members,public.tournament_fixtures,public.workspace_settings to authenticated; notify pgrst,'reload schema';");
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
const factor=must(await admin.auth.mfa.enroll({factorType:'totp',friendlyName:'Synthetic local test'}),'MFA enrolment');
await verify(admin,factor.id,factor.totp.secret);
const otherAdmin=accounts.other.client;
const otherFactor=must(await otherAdmin.auth.mfa.enroll({factorType:'totp',friendlyName:'Synthetic cross-workspace test'}),'Other admin MFA enrolment');
await verify(otherAdmin,otherFactor.id,otherFactor.totp.secret);
const itinerary=must(await admin.rpc('boundary_save_itinerary',args),'AAL2 itinerary save');
assert.match(itinerary,/^[0-9a-f-]{36}$/i);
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
// Revoke membership while the assigned player still holds a valid Auth-issued JWT.
sql("delete from public.memberships where user_id='"+accounts.assigned.id+"' and workspace_id='"+workspace+"';");
await visible(accounts.assigned.client,0,'Revoked player, same token');
assert.equal(must(await admin.from('travel_itinerary_members').select('user_id').eq('itinerary_id',itinerary),'Revoked assignment').length,0);
// Fresh password sign-in must require authenticator again.
must(await admin.auth.signOut({scope:'local'}),'Sign out');
must(await admin.auth.signInWithPassword({email:accounts.admin.email,password}),'Fresh password sign-in');
assert.equal(must(await admin.auth.mfa.getAuthenticatorAssuranceLevel(),'Fresh assurance').currentLevel,'aal1');
assert.equal(must(await selectItin(admin),'AAL1 read').length,0);
await verify(admin,factor.id,factor.totp.secret);
assert.equal(must(await selectItin(admin),'AAL2 restored').length,1);
console.log('PASS: real local Auth password + TOTP, REST row policies, sharing, team editing, audit and membership revocation.');
