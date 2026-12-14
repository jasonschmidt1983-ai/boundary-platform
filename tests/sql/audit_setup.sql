-- Disposable PostgreSQL fixture only; mocks Supabase JWT and membership helpers.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('aal',current_setting('test.aal',true))$$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid(),auth.jwt() to authenticated;
create table public.workspaces(id uuid primary key);
create table public.test_members(workspace_id uuid,user_id uuid,role text,primary key(workspace_id,user_id));
create function public.boundary_role(target uuid) returns text language sql stable security definer set search_path='' as $$select role from public.test_members where workspace_id=target and user_id=auth.uid()$$;
create table public.travel_itineraries(id uuid primary key,workspace_id uuid references public.workspaces(id) on delete cascade,title text,whole_team boolean default false,updated_at timestamptz default now());
create table public.travel_itinerary_items(id uuid primary key,itinerary_id uuid references public.travel_itineraries(id) on delete cascade,workspace_id uuid references public.workspaces(id) on delete cascade,detail text);
create table public.travel_itinerary_members(itinerary_id uuid references public.travel_itineraries(id) on delete cascade,workspace_id uuid references public.workspaces(id) on delete cascade,user_id uuid,primary key(itinerary_id,user_id));
create table public.workspace_settings(workspace_id uuid primary key references public.workspaces(id) on delete cascade,travel_details jsonb);
insert into public.workspaces values ('10000000-0000-0000-0000-000000000001'),('10000000-0000-0000-0000-000000000002');
insert into public.test_members values ('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','admin'),('10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','player'),('10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000003','admin');
