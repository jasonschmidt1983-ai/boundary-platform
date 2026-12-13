set role authenticated;
set test.uid='20000000-0000-0000-0000-000000000001';
set test.aal='aal2';
do $$
declare t uuid; rev timestamptz; old_title text; before_count bigint;
begin
 t:=public.boundary_save_itinerary('10000000-0000-0000-0000-000000000001',null,null,'Group',null,null,null,false,array['20000000-0000-0000-0000-000000000002']::uuid[]);
 select updated_at,title into rev,old_title from public.travel_itineraries where id=t;
 if (select count(*) from public.travel_itinerary_members where itinerary_id=t)<>1 then raise exception 'Missing assignment';end if;
 select count(*) into before_count from public.travel_audit_log;
 begin
  perform public.boundary_save_itinerary('10000000-0000-0000-0000-000000000001',t,rev,'Invalid change',null,null,null,false,array['20000000-0000-0000-0000-000000000003']::uuid[]);
  raise exception 'Cross workspace assignment allowed';
 exception when raise_exception then if sqlerrm<>'Choose current members of this workspace' then raise;end if;end;
 if (select title from public.travel_itineraries where id=t)<>old_title or (select count(*) from public.travel_itinerary_members where itinerary_id=t)<>1 or (select count(*) from public.travel_audit_log)<>before_count then raise exception 'Failed request changed state';end if;
 perform public.boundary_save_itinerary('10000000-0000-0000-0000-000000000001',t,rev,'Whole team',null,null,null,true,array[]::uuid[]);
 if exists(select 1 from public.travel_itinerary_members where itinerary_id=t) then raise exception 'Old assignments retained';end if;
 begin
  perform public.boundary_save_itinerary('10000000-0000-0000-0000-000000000001',t,rev,'Stale',null,null,null,false,array[]::uuid[]);
  raise exception 'Stale update allowed';
 exception when raise_exception then if sqlerrm<>'Itinerary changed or is no longer available. Refresh and retry.' then raise;end if;end;
end $$;
set test.aal='aal1';
do $$begin begin
 perform public.boundary_save_itinerary('10000000-0000-0000-0000-000000000001',null,null,'Denied',null,null,null,false,array[]::uuid[]);
 raise exception 'AAL1 allowed';
 exception when raise_exception then if sqlerrm<>'Administrator verification required' then raise;end if;end;end$$;
set test.aal='aal2';
set test.uid='20000000-0000-0000-0000-000000000002';
do $$begin begin
 perform public.boundary_save_itinerary('10000000-0000-0000-0000-000000000001',null,null,'Denied',null,null,null,false,array[]::uuid[]);
 raise exception 'Player allowed';
 exception when raise_exception then if sqlerrm<>'Administrator verification required' then raise;end if;end;end$$;
reset role;
