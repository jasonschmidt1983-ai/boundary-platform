-- Public store for Boundary's pre-recorded Scotty phrases (generic words only, no team data).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice-clips', 'voice-clips', true, 1048576, array['audio/mpeg'])
on conflict (id) do nothing;
create extension if not exists pg_net with schema extensions;
