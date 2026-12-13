-- STAGING ONLY, after admin permissions and MFA. All writes use invoker RLS.
begin;
create function public.boundary_save_match_selection(p_workspace uuid,p_fixture uuid,p_member uuid,p_selected boolean,p_batting int,p_expected_updated_at timestamptz)
returns uuid language plpgsql security invoker set search_path='' as $$
declare r text; old_time timestamptz; target uuid;
begin
 r:=public.boundary_role(p_workspace);
 if auth.uid() is null or r is null or r not in ('admin','coach','captain') or (r='admin' and (select auth.jwt()->>'aal') is distinct from 'aal2') then raise exception 'Selection permission required';end if;
 if p_selected is null or (p_batting is not null and (p_batting not between 1 and 30 or not p_selected)) then raise exception 'Invalid selection or batting order';end if;
 perform pg_advisory_xact_lock(hashtextextended('boundary-selection:'||p_workspace::text||':'||p_fixture::text,0));
 if not exists(select 1 from public.tournament_fixtures where id=p_fixture and workspace_id=p_workspace and status<>'cancelled') then raise exception 'Choose a current fixture';end if;
 if not exists(select 1 from public.squad_members where id=p_member and workspace_id=p_workspace) then raise exception 'Choose a current squad member';end if;
 select updated_at into old_time from public.match_selections where workspace_id=p_workspace and fixture_key=p_fixture::text and squad_member_id=p_member;
 if old_time is distinct from p_expected_updated_at then raise exception 'Selection has changed. Refresh before retrying.';end if;
 update public.match_selections set published=false where workspace_id=p_workspace and fixture_key=p_fixture::text and published=true;
 insert into public.match_selections(workspace_id,fixture_key,squad_member_id,selected_for_match,batting_order,published,updated_at)
 values(p_workspace,p_fixture::text,p_member,p_selected,p_batting,false,clock_timestamp())
 on conflict(workspace_id,fixture_key,squad_member_id) do update set selected_for_match=excluded.selected_for_match,batting_order=excluded.batting_order,published=false,updated_at=excluded.updated_at
 returning id into target;
 return target;
end $$;

create function public.boundary_publish_match_selection(p_workspace uuid,p_fixture uuid,p_expected jsonb)
returns int language plpgsql security invoker set search_path='' as $$
declare r text; n int; snapshot jsonb;
begin
 r:=public.boundary_role(p_workspace);
 if auth.uid() is null or r is null or r not in ('admin','coach','captain') or (r='admin' and (select auth.jwt()->>'aal') is distinct from 'aal2') then raise exception 'Selection permission required';end if;
 perform pg_advisory_xact_lock(hashtextextended('boundary-selection:'||p_workspace::text||':'||p_fixture::text,0));
 if not exists(select 1 from public.tournament_fixtures where id=p_fixture and workspace_id=p_workspace and status<>'cancelled') then raise exception 'Choose a current fixture';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',squad_member_id,'batting_order',batting_order) order by squad_member_id),'[]'::jsonb) into snapshot from public.match_selections where workspace_id=p_workspace and fixture_key=p_fixture::text and selected_for_match;
 if snapshot is distinct from p_expected then raise exception 'Team selection has changed. Refresh and review before publishing.';end if;
 if jsonb_array_length(snapshot)=0 then raise exception 'Select at least one player';end if;
 update public.match_selections set published=selected_for_match where workspace_id=p_workspace and fixture_key=p_fixture::text;
 get diagnostics n=row_count;
 return jsonb_array_length(snapshot);
end $$;

-- Match shift computes times using authoritative rows, not stale client data.
-- An all-day stage label is not a clock time; ambiguous/invalid clock values are rejected.
create function public.boundary_shift_match_run_sheet(p_workspace uuid,p_fixture uuid,p_minutes int)
returns int language plpgsql security invoker set search_path='' as $$
declare item record; parts text[]; hh int; mm int; moved int; output text; n int:=0;
begin
 if auth.uid() is null or public.boundary_role(p_workspace) is distinct from 'admin' or (select auth.jwt()->>'aal') is distinct from 'aal2' then raise exception 'Administrator verification required';end if;
 if p_minutes is null or p_minutes not between -300 and 300 or p_minutes=0 then raise exception 'Choose a valid time shift';end if;
 perform pg_advisory_xact_lock(hashtextextended('boundary-run:'||p_workspace::text||':'||p_fixture::text,0));
 if not exists(select 1 from public.tournament_fixtures where id=p_fixture and workspace_id=p_workspace and status<>'cancelled') then raise exception 'Choose a current fixture';end if;
 -- Lock the currently effective standard and fixture-specific rows.
 for item in select s.* from public.run_sheet_items s where s.workspace_id=p_workspace and (s.fixture_id=p_fixture or (s.fixture_id is null and not exists(select 1 from public.run_sheet_items x where x.workspace_id=p_workspace and x.fixture_id=p_fixture and x.replaces_id=s.id))) order by s.id for update of s loop
  parts:=regexp_match(btrim(coalesce(item.time,'')),'^([0-9]{1,2})(:([0-9]{2}))?[[:space:]]*(am|pm)?$','i');
  if parts is null then continue;end if;
  hh:=parts[1]::int;mm:=coalesce(parts[3],'0')::int;
  if mm>59 or (parts[4] is not null and hh not between 1 and 12) or (parts[4] is null and hh not between 0 and 23) then raise exception 'Correct an invalid run-sheet clock time before shifting';end if;
  if parts[4] is not null then hh:=mod(hh,12)+case when lower(parts[4])='pm' then 12 else 0 end;end if;
  moved:=hh*60+mm+p_minutes;
  if moved not between 0 and 1439 then raise exception 'Shift crosses midnight. Edit affected steps individually.';end if;
  output:=case when mod(moved/60,12)=0 then '12' else mod(moved/60,12)::text end||':'||lpad(mod(moved,60)::text,2,'0')||case when moved<720 then ' am' else ' pm' end;
  if item.fixture_id=p_fixture then
   update public.run_sheet_items set time=output where id=item.id and workspace_id=p_workspace;
   if not found then raise exception 'Run sheet changed. Refresh before retrying.';end if;
  else
   insert into public.run_sheet_items(workspace_id,fixture_id,replaces_id,time,title,detail,visible_to,sort_order)
   values(p_workspace,p_fixture,item.id,output,item.title,item.detail,item.visible_to,item.sort_order);
  end if;
  n:=n+1;
 end loop;
 return n;
end $$;

-- The previous UI promised fixture deletion removes its structured team selection.
-- This trigger fixes that promise without touching legacy string-key records.
create function public.boundary_remove_fixture_selection() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 delete from public.match_selections where workspace_id=old.workspace_id and fixture_key=old.id::text;
 return old;
end $$;
create trigger remove_fixture_selection after delete on public.tournament_fixtures for each row execute function public.boundary_remove_fixture_selection();
revoke all on function public.boundary_remove_fixture_selection() from public,anon,authenticated;
revoke all on function public.boundary_save_match_selection(uuid,uuid,uuid,boolean,int,timestamptz),public.boundary_publish_match_selection(uuid,uuid,jsonb),public.boundary_shift_match_run_sheet(uuid,uuid,int) from public,anon,authenticated;
grant execute on function public.boundary_save_match_selection(uuid,uuid,uuid,boolean,int,timestamptz),public.boundary_publish_match_selection(uuid,uuid,jsonb),public.boundary_shift_match_run_sheet(uuid,uuid,int) to authenticated;
commit;
