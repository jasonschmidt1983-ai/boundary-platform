-- Synthetic harness extends prior audit/retention test fixture only.
alter table public.travel_itineraries alter column id set default gen_random_uuid(),add column departure_location text,add column arrival_location text,add column notes text;
create table public.memberships(user_id uuid,workspace_id uuid,primary key(user_id,workspace_id));
insert into public.memberships select user_id,workspace_id from public.test_members;
grant select on public.memberships to authenticated;
grant insert,update,delete,select on public.travel_itineraries,public.travel_itinerary_members to authenticated;
