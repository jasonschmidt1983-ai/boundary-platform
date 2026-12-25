# Admin tools

Error log, admin history, view-as, feature switches, and member search with dates. All of it lives on **Manage access**.

Nothing here has been applied to production. No paid service is used.

## Release order (Jason only)

The order matters. The new edge functions refuse to act if the new tables are missing.

1. Back up the database.
2. Apply `supabase/migrations/20261225120000_admin_tools.sql`. The current app and functions keep working with it.
3. Deploy the edge functions `boundary-invite`, `boundary-push` and `availability-alerts`.
4. Merge the pull request. That publishes the app.
5. On your phone: view as one player, exit, switch Live scores off and on, then open Admin history and check all four entries are there.

If the app goes out before steps 2 and 3, members see no change. The new admin panels say they could not load.

## What is recorded

| | Error log | Admin history |
|---|---|---|
| Holds | Fault text, page, member, time, app version | Who, what, affected member, time, outcome |
| Never holds | Passwords, codes, emails, links, quoted text, message bodies, travel details | Emails, mobiles, sign-in codes |
| Who can read | Administrators who have used their authenticator | The same |
| Can be edited | Only "resolved" | No |
| Kept for | 90 days, then deleted automatically | 12 months, then deleted automatically |

- Error text is cleaned on the phone and again in the database. Cleaning works on patterns, so it cannot promise to catch a private word that is not quoted.
- Not recorded: errors before sign-in, while offline, or beyond 30 an hour for one person.
- Invites, role changes, removals and sign-in codes are written to the history first. If that fails, nothing is changed. "Not confirmed" means the action started but its result was not saved.

## View-as

- The server checks the administrator and the session, then reads as that member through the normal row rules. It gives out no sign-in for the member.
- It cannot write or send. Contacts are never read. Administrators cannot be viewed.
- A session ends on exit, after 30 minutes, or if the member's access changes. Start and end are both recorded. If the browser is closed, the end is recorded the next time anyone starts view-as.
- The member's phone alert setting and what they have saved on their own phone cannot be shown.

## Feature switches

| Switch | Off on the server | Off in the app |
|---|---|---|
| Phone alerts | No alert is sent | Notice |
| Live scores | **No. Hidden in the app only** | Notice |
| Travel and logistics | Travel plans, rooms and shared logistics are not sent | Notice |
| Announcements | Not sent, and no alert | Notice |
| Availability | Not sent, answers refused, no reminders | Notice |

- Decided: administrators keep access while a feature is off, so they can fix it.
- The public scorecard and its alerts (`score-push`) are separate and are not affected.

## Undo

Switching every feature back on undoes the switches. To remove everything, republish the previous app and functions first, then run:

```sql
begin;
select cron.unschedule('delete-old-admin-logs');
drop function boundary_private.delete_old_logs();
drop policy feature_travel on public.travel_itineraries;
drop policy feature_travel on public.travel_itinerary_items;
drop policy feature_travel on public.travel_itinerary_members;
drop policy feature_travel on public.workspace_settings;
drop policy feature_announcements on public.announcements;
drop policy feature_announcements on public.announcement_reads;
drop policy feature_availability on public.availability;
drop function public.boundary_view_as_data(uuid), public.boundary_view_as_end(uuid), public.boundary_view_as_start(uuid,uuid),
 public.boundary_set_switch(uuid,text,boolean), public.boundary_resolve_error(bigint,boolean), public.boundary_log_error(uuid,text,text,text);
drop function boundary_private.view_as_target(uuid), boundary_private.end_view_as(uuid), boundary_private.start_view_as(uuid,uuid),
 boundary_private.close_view_as(uuid,text), boundary_private.set_switch(uuid,text,boolean), boundary_private.read_room_plans(uuid),
 boundary_private.feature_allowed(uuid,text), boundary_private.resolve_error(bigint,boolean), boundary_private.log_error(uuid,text,text,text),
 boundary_private.scrub_error(text), boundary_private.member_name(uuid,uuid), boundary_private.require_admin(uuid);
alter function boundary_private.read_room_plans_unswitched(uuid) rename to read_room_plans;
grant execute on function boundary_private.read_room_plans(uuid) to authenticated;
-- The next line deletes both logs. Export them first if you need them.
drop table boundary_private.view_as_sessions, public.feature_switches, public.client_errors, public.admin_audit_log;
alter table public.first_sign_in_notifications drop column estimated;
commit;
```

## Tests

- `npm test`
- `tests/sql/run_admin_tools.sh postgresql://USER@127.0.0.1:PORT`: permissions, role by role, on a throwaway database.
- `node tests/integration/admin-tools.mjs local.env`: real local Supabase sign-in, authenticator, functions and browser. Runs in the "Local Supabase security integration" workflow.
