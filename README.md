# Boundary

**Teamwork. Coordination. Game day.**

Boundary is a responsive team coordination platform, starting with Blind Cricket ACT and designed to be configurable and reusable by other sporting clubs.

## Current stage

The front end now supports Supabase email/password sign-in, shared team data, realtime refreshes and role-aware run-sheet views. The database schema and row-level security policies are in `supabase/schema.sql`.

Boundary is live and in testing with Blind Cricket ACT. The Supabase backend is connected, sign-in works, and invitation emails have been sent and accepted. Jespah Soegeng tested the app on 7 December 2026: it is screen reader compatible and the built-in reader worked well. A navigation test with a totally blind user is still to come. Feedback from testers so far has been positive. A Blind Cricket ACT board decision on adopting Boundary is pending (8 December 2026). Boundary has not been through a formal accessibility certification.

## Set up the shared backend

The live Blind Cricket ACT deployment is already configured. The steps below are for setting up a new deployment or rebuilding the backend.

1. Create a Supabase project at https://supabase.com/dashboard.
2. In the new project, open **SQL Editor**, create a query, paste the full contents of `supabase/schema.sql`, and run it.
3. In Supabase **Project Settings → API**, copy the Project URL and the publishable key (or legacy anon public key). Never use the service-role key in the website.
4. In GitHub, open this repository's **Settings → Secrets and variables → Actions → New repository secret**. Add:
   - `VITE_SUPABASE_URL` = your Supabase Project URL
   - `VITE_SUPABASE_ANON_KEY` = the publishable/anon public key
5. In Supabase **Authentication → URL Configuration**, add the deployed site URL to the allowed redirect URLs:
   `https://jasonschmidt1983-ai.github.io/boundary-platform/`
6. In Supabase **Authentication → Providers**, keep Email enabled. Disable public sign-ups if the setting is available; Boundary is invitation-only. Configure an SMTP provider in Supabase for reliable invitation delivery.
7. In Supabase **Authentication → Users**, invite your own account by email. Copy the new user's UUID.
8. In Supabase SQL Editor, add the first administrator membership (replace the UUID and email/name as appropriate):

```sql
insert into public.memberships (user_id, workspace_id, role, display_name)
values (
  'PASTE_AUTH_USER_UUID_HERE',
  'a0402700-0000-4000-8000-000000000001',
  'admin',
  'Boundary Administrator'
);
```

9. Install the Supabase CLI, link it to your project with `supabase link --project-ref YOUR_PROJECT_REF`, then deploy the invitation Edge Function from this repository: `supabase functions deploy boundary-invite`. The function uses Supabase's server-side `SUPABASE_SERVICE_ROLE_KEY`; never expose this key in GitHub Pages or frontend environment variables.
10. Once the app is configured and the Edge Function is deployed, managers can use **Manage access** inside Boundary to invite people, assign roles and store mobile numbers in the manager-only contact directory. Managers can assign `manager`, `coach`, `captain`, `support` or `player`; only the initial administrator is assigned manually.
11. The invitee receives an email from Supabase, accepts the invitation and signs in to Boundary. The workspace membership is created by the Edge Function when the invitation is sent.
12. Push any commit to `main` or run the Deploy Boundary workflow manually. The build reads the two GitHub Actions secrets.

## Tournament centre

The tournament area is designed as a campaign hub rather than a document store. Managers can publish:

- Tournament name, dates, host location and overview.
- Group departure and arrival arrangements.
- Team accommodation and local transport information.
- Fixture schedule updates, including opponents, times and venues.
- Structured fixture records with date, start time, opponent, venue, notes and match status. Fixtures are visible to all workspace members; only administrators and managers can add, edit or remove them.
- A date-by-date team itinerary and shared preparation reminders.

Players and support staff can read the published plan. Managers maintain the shared details. Use group-level logistics only; individual travel records, health/support information and identity documents must remain outside the platform.

The initial workspace is configured for the NCIC 2027 campaign in Ballarat, 10–15 January 2027. Fixture details remain to be confirmed by tournament organisers.

## Roles and permissions

- **Administrator / Manager:** full workspace administration, including adding/removing squad members and managing all team information.
- **Coach / Captain:** can select or deselect players for a match and set/change the batting order. They cannot add or remove people from the underlying squad roster or edit other player records. Captains also receive coach-level run-sheet visibility.
- **Support staff:** sees support and player-facing run-sheet items.
- **Player:** sees player-facing run-sheet items only; the player view has no tick boxes or completion reporting.

These permissions are enforced by Supabase Row Level Security and a database trigger, not just by hiding buttons in the interface. The squad list stores match selection and batting order separately from the underlying roster.

## Data and privacy

- No document upload or document storage.
- Do not store medical details, formal classifications, emergency contacts, identity documents, guide-dog arrangements, frequent flyer details or individual travel records. Personal email addresses and mobile numbers may be stored only in `member_contacts`, which is readable by administrators and managers only.
- Shared tournament information is limited to group logistics, fixture schedules and team itineraries.
- The tournament centre stores campaign details, host location, group departure, accommodation, local transport, fixture schedule and team itinerary in the workspace settings record.
- Keep individual travel arrangements and sensitive personal information outside Boundary.
- The browser uses the Supabase publishable/anon key. Never add a Supabase service-role key to the frontend, GitHub Pages, or a VITE_ environment variable.

## Local development

```bash
npm install
cp .env.example .env.local
# Add the Supabase URL and publishable/anon key to .env.local
npm run dev
```

Requires Node.js 20 or later.

## Hosting

GitHub Pages serves the static website. Supabase provides authentication, database, row-level security and realtime events. The intended site address is:

https://jasonschmidt1983-ai.github.io/boundary-platform/

## Before operational use

Testing so far: invitation delivery and acceptance work, and a screen reader test passed on 7 December 2026. Still to do before full team use: test with separate accounts for each role and confirm that a player cannot see manager-only run-sheet items or edit team data; test VoiceOver and TalkBack end to end; test keyboard-only use and password recovery; complete a navigation test with a totally blind user; agree a regular database backup routine; and review the privacy policy before inviting the full team.


### Fixture-specific team selection

Each fixture has its own match selection records in `match_selections`, keyed to the fixture text and squad member. Admins/managers, coaches and captains can select players and set batting order for that fixture. A selection for one match does not change another match. All workspace members can read published selections. When fixture details are edited, treat the fixture key as a new fixture record; existing selections remain associated with the original fixture key until management updates them.


## Match team publication

Coaches, captains, managers and administrators can work on a fixture-specific team selection. The selection remains a draft until one of those roles publishes it. Players can only read published selection rows; draft rows are hidden by the database row-level security policy as well as the player interface. Any subsequent selection or batting-order edit unpublishes the full fixture team, preventing players from seeing a partly updated team. The coach/captain/manager must publish the revised team again.


## Invitations and team access

The **Manage access** page is visible only to administrators and managers. It calls the `boundary-invite` Supabase Edge Function. The function validates the caller's signed-in identity and manager/admin workspace role before using the Supabase Admin API to send an invitation and create the workspace membership. The service-role key remains server-side in the Supabase Edge Function environment.

The `member_contacts` table is separate from the player-facing squad roster. Row Level Security permits only administrators and managers to read it; browser clients cannot insert or modify contact records directly. Configure Supabase Auth email delivery/SMTP and deploy the Edge Function before using invitations. Invitation delivery and acceptance have been tested in the live project: invitations sent on 7 December 2026 were received and accepted. Retest after any change to email delivery or the Edge Function.


## Public repository

This repository contains application source and setup scripts only. It does not contain team rosters, personal contact records, credentials or the private development repository's commit history. Keep service-role credentials in Supabase Edge Function secrets; never commit them here.
