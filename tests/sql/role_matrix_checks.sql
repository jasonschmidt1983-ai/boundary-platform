set role authenticated;
set test.uid='20000000-0000-0000-0000-000000000010';
set test.aal='aal2';
select public.boundary_save_itinerary('10000000-0000-0000-0000-000000000004',null,null,'Synthetic restricted group',null,null,'synthetic private',false,array['20000000-0000-0000-0000-000000000013']::uuid[]) as test_itin \gset
select set_config('test.itin', :'test_itin',false);
insert into public.travel_itinerary_items(id,itinerary_id,workspace_id,detail) values(gen_random_uuid(),:'test_itin','10000000-0000-0000-0000-000000000004','synthetic flight');
insert into public.match_selections(workspace_id,published) values('10000000-0000-0000-0000-000000000004',false);
do $$begin
 if (select count(*) from public.travel_itineraries where id=current_setting('test.itin')::uuid)<>1 or (select count(*) from public.travel_itinerary_items where itinerary_id=current_setting('test.itin')::uuid)<>1 or (select count(*) from public.member_contacts)<>1 then raise exception 'AAL2 admin could not read authorised data';end if;
end$$;
set test.aal='aal1';
do $$begin if exists(select 1 from public.travel_itineraries where id=current_setting('test.itin')::uuid) or exists(select 1 from public.travel_itinerary_items where itinerary_id=current_setting('test.itin')::uuid) or exists(select 1 from public.member_contacts) then raise exception 'AAL1 admin saw private data';end if;end$$;
set test.uid='20000000-0000-0000-0000-000000000011';
do $$begin
 if exists(select 1 from public.travel_itineraries where id=current_setting('test.itin')::uuid) or exists(select 1 from public.travel_itinerary_items where itinerary_id=current_setting('test.itin')::uuid) then raise exception 'Coach saw private travel';end if;
 update public.match_selections set published=true where workspace_id='10000000-0000-0000-0000-000000000004';
 if not found then raise exception 'Coach could not publish';end if;
end$$;
set test.uid='20000000-0000-0000-0000-000000000012';
do $$begin update public.match_selections set published=true where workspace_id='10000000-0000-0000-0000-000000000004';if not found then raise exception 'Captain could not edit';end if;end$$;
set test.uid='20000000-0000-0000-0000-000000000013';
do $$begin
 if (select count(*) from public.travel_itineraries where id=current_setting('test.itin')::uuid)<>1 or (select count(*) from public.travel_itinerary_items where itinerary_id=current_setting('test.itin')::uuid)<>1 then raise exception 'Assigned player cannot access itinerary';end if;
 update public.travel_itineraries set title='Denied' where id=current_setting('test.itin')::uuid;if found then raise exception 'Player edited itinerary';end if;
 update public.match_selections set published=false where workspace_id='10000000-0000-0000-0000-000000000004';if found then raise exception 'Player edited selection';end if;
 if not exists(select 1 from public.match_selections where workspace_id='10000000-0000-0000-0000-000000000004' and published) then raise exception 'Player cannot see published selection';end if;
end$$;
-- Unassigned player, manager, vice captain and another workspace admin.
do $$declare u text;begin
 foreach u in array array['20000000-0000-0000-0000-000000000014','20000000-0000-0000-0000-000000000015','20000000-0000-0000-0000-000000000016','20000000-0000-0000-0000-000000000003'] loop
  perform set_config('test.uid',u,false);perform set_config('test.aal','aal2',false);
  if exists(select 1 from public.travel_itineraries where id=current_setting('test.itin')::uuid) or exists(select 1 from public.travel_itinerary_items where itinerary_id=current_setting('test.itin')::uuid) or exists(select 1 from public.travel_itinerary_members where itinerary_id=current_setting('test.itin')::uuid) then raise exception 'Unassigned account saw private data';end if;
  update public.match_selections set published=false where workspace_id='10000000-0000-0000-0000-000000000004';if found then raise exception 'Unauthorised selection edit';end if;
 end loop;
end$$;
reset role;
delete from public.memberships where user_id='20000000-0000-0000-0000-000000000013' and workspace_id='10000000-0000-0000-0000-000000000004';
delete from public.test_members where user_id='20000000-0000-0000-0000-000000000013' and workspace_id='10000000-0000-0000-0000-000000000004';
set role authenticated;
set test.uid='20000000-0000-0000-0000-000000000013';
set test.aal='aal1';
do $$begin if exists(select 1 from public.travel_itineraries where id=current_setting('test.itin')::uuid) or exists(select 1 from public.travel_itinerary_items where itinerary_id=current_setting('test.itin')::uuid) or exists(select 1 from public.travel_itinerary_members where itinerary_id=current_setting('test.itin')::uuid) then raise exception 'Revoked member retained access';end if;end$$;
reset role;
do $$begin if exists(select 1 from public.travel_itinerary_members where itinerary_id=current_setting('test.itin')::uuid and user_id='20000000-0000-0000-0000-000000000013') then raise exception 'Revoked assignment retained';end if;end$$;
