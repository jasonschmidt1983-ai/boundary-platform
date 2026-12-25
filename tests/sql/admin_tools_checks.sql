-- Synthetic people only. Every check runs as the database role a signed-in person really gets.
\set ON_ERROR_STOP on
\set ws '''a0402700-0000-4000-8000-000000000001'''
insert into public.workspaces(id,name) values('a0402700-0000-4000-8000-000000000099','Other team');
insert into auth.users(id,email)
 select ('00000000-0000-4000-8000-00000000000'||n)::uuid,'person'||n||'@test.invalid' from generate_series(1,9) n;
insert into public.memberships(user_id,workspace_id,role,display_name)
 select ('00000000-0000-4000-8000-00000000000'||n)::uuid,'a0402700-0000-4000-8000-000000000001',r,'Synthetic '||r from (values(1,'admin'),(2,'player'),(3,'coach'),(4,'manager'),(5,'captain'),(6,'vice_captain'),(7,'support')) v(n,r);
insert into public.memberships values('00000000-0000-4000-8000-000000000008','a0402700-0000-4000-8000-000000000099','admin','Other admin'),('00000000-0000-4000-8000-000000000009',:ws,'admin','Second admin');
insert into public.member_contacts(workspace_id,email,mobile,display_name,role) values(:ws,'private@test.invalid','0400000000','Synthetic player','player');
insert into public.announcements(workspace_id,title,body) values(:ws,'Notice','Body');
insert into public.squad_members(id,workspace_id,display_name,user_id) values('10000000-0000-4000-8000-000000000001',:ws,'Synthetic player','00000000-0000-4000-8000-000000000002'),('10000000-0000-4000-8000-000000000002',:ws,'Other squad',null);
insert into public.availability(workspace_id,item_type,item_id,squad_member_id,status) values(:ws,'event',gen_random_uuid(),'10000000-0000-4000-8000-000000000001','yes'),(:ws,'event',gen_random_uuid(),'10000000-0000-4000-8000-000000000002','no');
insert into public.travel_itineraries(id,workspace_id,title,whole_team) values('20000000-0000-4000-8000-000000000001',:ws,'Mine',false),('20000000-0000-4000-8000-000000000002',:ws,'Not mine',false);
insert into public.travel_itinerary_members(itinerary_id,user_id,workspace_id) values('20000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002',:ws);
insert into public.travel_itinerary_items(itinerary_id,workspace_id,title) values('20000000-0000-4000-8000-000000000001',:ws,'Step'),('20000000-0000-4000-8000-000000000002',:ws,'Hidden step');
insert into boundary_private.room_stays(id,workspace_id,label,check_in,check_out,review_on,published) values('30000000-0000-4000-8000-000000000001',:ws,'Stay','2027-01-10','2027-01-15','2027-02-15',true);
insert into boundary_private.rooms(id,stay_id,label,capacity,sort_order) values('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Room',2,0);
insert into boundary_private.room_occupants(stay_id,workspace_id,room_id,user_id) values('30000000-0000-4000-8000-000000000001',:ws,'40000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002');

create schema t; grant usage on schema t to anon,authenticated,service_role;
create function t.be(n int,aal text default 'aal2') returns void language sql as $$select set_config('request.jwt.claims',jsonb_build_object('sub','00000000-0000-4000-8000-00000000000'||n,'role','authenticated','aal',aal)::text,false)$$;
create function t.ok(v boolean,label text) returns text language plpgsql as $$begin if v is not true then raise exception 'FAIL: %',label;end if;raise notice 'PASS: %',label;return label;end$$;
create function t.denied(q text,label text) returns text language plpgsql as $$begin
 begin execute q;exception when others then
  if sqlstate in ('42501','P0001') then raise notice 'PASS: % (refused: %)',label,sqlerrm;return label;end if;raise;end;
 raise exception 'FAIL: % was allowed',label;end$$;
grant execute on all functions in schema t to anon,authenticated,service_role;
create view t.ws as select 'a0402700-0000-4000-8000-000000000001'::uuid id; grant select on t.ws to public;

set role authenticated;
-- Errors: members can report, only a verified administrator can read or resolve.
select t.be(2,'aal1');
select t.ok(public.boundary_log_error(:ws,'TypeError: Cannot read "Bus leaves 6 am" for sam@example.com token eyJhbGciOiJIUzI1NiIsInR5cCI6 at https://x.test/a?code=123456','travel','0.2.0+abc'),'member can report an error');
select t.denied(format('select public.boundary_log_error(%L,''x'',''travel'',''1'')','a0402700-0000-4000-8000-000000000099'),'report into another team');
select t.denied($q$insert into public.client_errors(workspace_id,user_id,member_name,message,page,app_version) values('a0402700-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000003','Forged','x','travel','1')$q$,'member forging a log row');
do $$declare n int;begin
 foreach n in array array[2,3,4,5,6,7] loop
  perform t.be(n,'aal2');
  perform t.ok((select count(*) from public.client_errors)=0,'non-admin '||n||' cannot read errors');
  perform t.ok((select count(*) from public.admin_audit_log)=0,'non-admin '||n||' cannot read audit log');
  perform t.denied('select public.boundary_resolve_error(1,true)','non-admin '||n||' resolving an error');
  perform t.denied('select public.boundary_set_switch((select id from t.ws),''travel'',false)','non-admin '||n||' flipping a switch');
  perform t.denied('update public.feature_switches set enabled=false','non-admin '||n||' writing the switch table');
  perform t.denied('select public.boundary_view_as_start((select id from t.ws),''00000000-0000-4000-8000-000000000003'')','non-admin '||n||' starting view-as');
  perform t.denied('select * from boundary_private.view_as_sessions','non-admin '||n||' reading view-as sessions');
 end loop;end$$;
-- An administrator who has only used a password, and one from another team, are treated the same.
do $$declare who record;begin
 for who in select * from (values(1,'aal1','admin without authenticator'),(8,'aal2','admin of another team')) v(n,aal,label) loop
  perform t.be(who.n,who.aal);
  perform t.ok((select count(*) from public.client_errors)=0 and (select count(*) from public.admin_audit_log)=0,who.label||' cannot read logs');
  perform t.denied('select public.boundary_resolve_error(1,true)',who.label||' resolving');
  perform t.denied('select public.boundary_set_switch((select id from t.ws),''travel'',false)',who.label||' flipping a switch');
  perform t.denied('select public.boundary_view_as_start((select id from t.ws),''00000000-0000-4000-8000-000000000002'')',who.label||' starting view-as');
 end loop;end$$;
select t.be(1);
select t.ok(count(*)=1 and min(member_name)='Synthetic player' and min(page)='travel' and min(app_version)='0.2.0+abc','admin sees who, page and version') from public.client_errors;
select t.ok(message !~ 'Bus|sam@|eyJ|123456|x\.test','server removes quoted text, email, token and link: '||message) from public.client_errors;
select t.ok(public.boundary_resolve_error((select min(id) from public.client_errors),true),'admin can resolve');
select t.ok(bool_and(resolved_at is not null and resolved_by='00000000-0000-4000-8000-000000000001'),'resolved by is recorded') from public.client_errors;
select t.denied('delete from public.client_errors','admin deleting errors');
select t.denied('delete from public.admin_audit_log','admin deleting audit history');
select t.denied('update public.admin_audit_log set outcome=''failed''','admin editing audit history');
select t.denied($q$insert into public.admin_audit_log(workspace_id,actor_id,actor_name,action) values('a0402700-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000001','x','member_removed')$q$,'admin forging audit history');
select t.be(3);
select t.ok((select count(*) from generate_series(1,40) g where public.boundary_log_error('a0402700-0000-4000-8000-000000000001','loop '||g,'nonsense','bad version!'))=30,'crash loop is capped at 30 an hour');

-- Switches.
select t.be(2);
select t.ok((select count(*) from public.travel_itineraries)=1 and (select count(*) from public.travel_itinerary_items)=1 and (select count(*) from public.workspace_settings)=1 and (select count(*) from public.announcements)=1 and (select count(*) from public.availability)=1,'player reads their own content while on');
select t.ok(jsonb_array_length(public.boundary_room_plans(:ws)->'stays')=1,'player sees their room while on');
select t.be(1);
select public.boundary_set_switch(:ws,f,false) from unnest(array['travel','announcements','availability','push','scores']) f;
select t.ok(public.boundary_set_switch(:ws,'travel',false)=false,'repeating a switch is harmless');
select t.denied('select public.boundary_set_switch((select id from t.ws),''travel'',null)','empty switch value');
do $$declare n int;begin foreach n in array array[2,3,4,5,6,7] loop perform t.be(n);
 perform t.ok((select count(*) from public.travel_itineraries)+(select count(*) from public.travel_itinerary_items)+(select count(*) from public.travel_itinerary_members)+(select count(*) from public.workspace_settings)=0,'travel off: server returns nothing to '||n);
 perform t.ok(jsonb_array_length(public.boundary_room_plans((select id from t.ws))->'stays')=0,'travel off: no rooms for '||n);
 perform t.ok((select count(*) from public.announcements)+(select count(*) from public.announcement_reads)+(select count(*) from public.availability)=0,'announcements and availability off for '||n);
 perform t.ok((select count(*) from public.feature_switches where not enabled)=5,'member can tell what is off '||n);
end loop;end$$;
select t.be(2);
select t.denied($q$insert into public.availability(workspace_id,item_type,item_id,squad_member_id,status) values('a0402700-0000-4000-8000-000000000001','event',gen_random_uuid(),'10000000-0000-4000-8000-000000000001','yes')$q$,'answering while availability is off');
select t.denied('select boundary_private.read_room_plans_unswitched((select id from t.ws))','going around the room switch');
select t.be(1);
select t.ok((select count(*) from public.travel_itineraries)=2 and (select count(*) from public.announcements)=1,'admin can still see and fix content');
select t.ok(jsonb_array_length(public.boundary_room_plans(:ws)->'stays')=1,'admin can still see rooms');
select t.ok(count(*)=5 and min(actor_name)='Synthetic admin' and bool_and(outcome='done'),'each switch change audited once') from public.admin_audit_log where action='switch_changed';
-- View-as respects a switch that is off.
create temp table s as select public.boundary_view_as_start(:ws,'00000000-0000-4000-8000-000000000002') v;
select t.ok(jsonb_array_length(public.boundary_view_as_data((v->>'session')::uuid)->'travel_itineraries')=0,'view-as shows travel off') from s;
select public.boundary_set_switch(:ws,f,true) from unnest(array['travel','announcements','availability','push','scores']) f;

-- View-as.
create temp table d as select public.boundary_view_as_data((v->>'session')::uuid) d from s;
select t.ok(auth.uid()='00000000-0000-4000-8000-000000000001' and auth.jwt()->>'aal'='aal2','admin identity restored after view-as read');
select t.ok(jsonb_array_length(d->'travel_itineraries')=1 and d->'travel_itineraries'->0->>'title'='Mine','view-as shows only that player''s travel') from d;
select t.ok(jsonb_array_length(d->'availability')=1 and jsonb_array_length(d->'memberships')=1,'view-as hides other people''s answers and roles') from d;
select t.ok(not d ? 'member_contacts' and d::text !~ 'private@test|0400000000|person[0-9]@','view-as never returns contacts') from d;
select t.ok((d->'boundary_room_plans'->>'editable')='false' and jsonb_array_length(d->'boundary_room_plans'->'members')=0,'view-as room plan is read-only') from d;
select t.denied('select public.boundary_view_as_start((select id from t.ws),''00000000-0000-4000-8000-000000000009'')','viewing as an administrator');
select t.denied('select public.boundary_view_as_start((select id from t.ws),''00000000-0000-4000-8000-000000000008'')','viewing someone outside the team');
create temp table sid as select (v->>'session')::uuid id from s; grant select on sid to public;
select t.be(9); select t.denied('select public.boundary_view_as_data((select id from sid))','another admin using the session');
select t.denied('select public.boundary_view_as_end((select id from sid))','another admin ending the session');
select t.be(2); select t.denied('select public.boundary_view_as_data((select id from sid))','the player using the session');
select t.be(1,'aal1'); select t.denied('select public.boundary_view_as_data((select id from sid))','session without authenticator');
select t.be(1);
create temp table s2 as select public.boundary_view_as_start(:ws,'00000000-0000-4000-8000-000000000003') v;
select t.ok((public.boundary_view_as_data(id)->>'ended')='true','starting again closes the first session') from sid;
select public.boundary_view_as_end((v->>'session')::uuid) from s2;
select public.boundary_view_as_end((v->>'session')::uuid) from s2;
select t.ok((public.boundary_view_as_data((v->>'session')::uuid)->>'ended')='true','ended session returns nothing') from s2;
select t.ok((select count(*) from public.admin_audit_log where action='view_as_started')=2 and (select count(*) from public.admin_audit_log where action='view_as_ended')=2,'view-as start and end audited once each');
create temp table s3 as select public.boundary_view_as_start(:ws,'00000000-0000-4000-8000-000000000002') v;
reset role;
update boundary_private.view_as_sessions set expires_at=now()-interval '1 minute' where ended_at is null;
set role authenticated;
select t.ok((public.boundary_view_as_data((v->>'session')::uuid)->>'ended')='true','session stops after its time limit') from s3;
select t.ok(count(*)=1,'time-out is audited') from public.admin_audit_log where detail='Timed out' and action='view_as_ended';
create temp table s4 as select public.boundary_view_as_start(:ws,'00000000-0000-4000-8000-000000000002') v;
reset role;
update public.memberships set role='admin' where user_id='00000000-0000-4000-8000-000000000002';
set role authenticated;
select t.ok((public.boundary_view_as_data((v->>'session')::uuid)->>'ended')='true','session stops if the member becomes an administrator') from s4;
reset role;
update public.memberships set role='player' where user_id='00000000-0000-4000-8000-000000000002';

-- Signed out, and the key the edge functions use.
select set_config('request.jwt.claims','',false);
set role anon;
select t.denied('select * from public.client_errors','signed-out error log');
select t.denied('select * from public.admin_audit_log','signed-out audit log');
select t.denied('select * from public.feature_switches','signed-out switches');
select t.denied('select public.boundary_log_error((select id from t.ws),''x'',''travel'',''1'')','signed-out error report');
select t.denied('select public.boundary_view_as_data((select id from sid))','signed-out view-as');
reset role; set role service_role;
insert into public.admin_audit_log(workspace_id,actor_id,actor_name,action,outcome) values(:ws,'00000000-0000-4000-8000-000000000001','Synthetic admin','member_removed','started');
update public.admin_audit_log set outcome='done' where action='member_removed';
select t.denied('delete from public.admin_audit_log','edge function deleting audit history');
select t.denied('update public.admin_audit_log set actor_name=''x''','edge function rewriting who did it');
select t.denied('select public.boundary_view_as_data((select id from sid))','view-as through the service key');
reset role;
select t.ok((select count(*) filter(where estimated)=2 and count(*) filter(where not estimated)=1 from public.first_sign_in_notifications),'rollout dates are marked as estimates');

-- Retention: errors 90 days, admin history 12 months.
set role authenticated;select t.be(1);select t.denied('select boundary_private.delete_old_logs()','admin running the clean-up');reset role;
insert into public.client_errors(workspace_id,user_id,member_name,message,page,app_version,occurred_at)
 select :ws,'00000000-0000-4000-8000-000000000002','Synthetic player','age '||d,'other','1',now()-make_interval(days=>d) from unnest(array[89,91]) d;
insert into public.admin_audit_log(workspace_id,actor_id,actor_name,action,detail,occurred_at)
 select :ws,'00000000-0000-4000-8000-000000000001','Synthetic admin','switch_changed','age '||m,now()-make_interval(months=>m) from unnest(array[11,13]) m;
select boundary_private.delete_old_logs();
select t.ok((select array_agg(message) from public.client_errors where message like 'age %')=array['age 89'],'errors older than 90 days are deleted, newer ones stay');
select t.ok((select array_agg(detail) from public.admin_audit_log where detail like 'age %')=array['age 11'],'history older than 12 months is deleted, newer stays');
