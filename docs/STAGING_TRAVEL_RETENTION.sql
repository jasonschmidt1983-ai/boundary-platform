-- STAGING ONLY. Apply after the travel audit draft. No deletion or scheduled job.
begin;
alter table public.travel_itineraries add column review_on date;
-- Defence in depth: only an MFA-verified admin can change a review date.
-- Existing row permissions still apply to all travel changes.
create function boundary_private.guard_retention_date() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if (TG_OP='INSERT' and NEW.review_on is not null) or (TG_OP='UPDATE' and NEW.review_on is distinct from OLD.review_on) then
  if public.boundary_role(NEW.workspace_id) is distinct from 'admin' or (select auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Administrator verification required'; end if;
 end if;
 return NEW;
end $$;
revoke all on function boundary_private.guard_retention_date() from public,anon,authenticated;
create trigger guard_travel_retention before insert or update on public.travel_itineraries for each row execute function boundary_private.guard_retention_date();
commit;
