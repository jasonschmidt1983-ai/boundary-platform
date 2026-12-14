-- Uses disposable audit fixture. No production data.
-- Grant update in this synthetic harness to isolate the retention trigger.
grant select,update on public.travel_itineraries to authenticated;
set role authenticated;
set test.uid='20000000-0000-0000-0000-000000000003';
set test.aal='aal1';
do $$begin
 begin
  update public.travel_itineraries set review_on='2027-02-14' where id='30000000-0000-0000-0000-000000000002';
  raise exception 'AAL1 unexpectedly allowed';
 exception when raise_exception then
  if sqlerrm <> 'Administrator verification required' then raise;end if;
 end;
end$$;
set test.aal='aal2';
set test.uid='20000000-0000-0000-0000-000000000002';
do $$begin
 begin
  update public.travel_itineraries set review_on='2027-02-14' where id='30000000-0000-0000-0000-000000000002';
  raise exception 'Non-admin unexpectedly allowed';
 exception when raise_exception then
  if sqlerrm <> 'Administrator verification required' then raise;end if;
 end;
end$$;
set test.uid='20000000-0000-0000-0000-000000000003';
update public.travel_itineraries set review_on='2027-02-14' where id='30000000-0000-0000-0000-000000000002';
reset role;
do $$begin
 if (select review_on from public.travel_itineraries where id='30000000-0000-0000-0000-000000000002') is distinct from date '2027-02-14' then raise exception 'AAL2 admin review date not saved';end if;
 if (select count(*) from public.travel_audit_log)<>10 then raise exception 'Expected a single extra audit record';end if;
 if (select count(*) from public.travel_itineraries)<>1 then raise exception 'Retention unexpectedly deleted a record';end if;
end$$;
