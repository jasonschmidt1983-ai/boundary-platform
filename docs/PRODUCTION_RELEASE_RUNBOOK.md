# Boundary ACT production release — gated, no paid services

Status: development branch only. 13 December 2026. Main remains the pre-upgrade release. Latest full integration runs 49057020042 and 49057020058 passed. Production preflight confirmed one admin, zero verified TOTP factors and none of the new competition/score/travel audit columns present. Never merge all changes while the production database is still on the old schema.

## Gate 1 — administrator recovery (owner action)
- Release the separate browser-only security setup patch first. Sign into Boundary, open Manage access > Account security, confirm password, register primary and backup authenticators and test each from fresh sign-in. See ADMINISTRATOR_ONBOARDING.md. No terminal or source download for club administrators. Do not enable enforcement yet.
- Nominate a trusted backup administrator / independent recovery custodian, with explicit club approval. Current UI does not permit administrator promotion. No person will be promoted automatically. Confirm authorised Supabase dashboard owner access and platform-account MFA; confirm how a lost-factor incident will be recovered through the authorised owner, with identity verification and audit, rather than bypassing RLS or changing the role of an unverified user. App MFA and dashboard MFA are distinct.
- Repeat read-only verified-factor count before mandatory MFA; require actual device recovery rehearsal. Never put passwords, QR/secret, recovery codes or OTPs in chat, logs or GitHub. Synthetic test verifies second factor restores AAL2; not proof of live admin recovery.

## Gate 2 — backup and migration coordination
Free plan has no automatic daily backups. Use official CLI backup procedure https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore on a trusted machine with local encrypted storage outside the repo. Back up roles, schema and data including Auth, migration history and relevant configuration/edge versions; Storage objects separately if used. Never upload plaintext backup, JWT keys, secrets or account data to public GitHub or Actions artifacts. Record snapshot time, encrypted-file checksum and owner-held restore instructions; rehearse restoration in disposable LOCAL Supabase, not another hosted project. User/owner must confirm actual backup and successful restore. No production dump taken in chat.
- Recheck production schema, relevant constraints, grants/RLS, old cached data, orphan assignments, and all-member legacy campaign fields; do not copy real travel data into CI.
- Review the exact staged SQL in this dependency order:
  1. STAGING_MATCH_OPERATIONS.sql
  2. STAGING_ADMIN_PERMISSIONS.sql
  3. STAGING_TRAVEL_AUDIT.sql
  4. STAGING_TRAVEL_RETENTION.sql
  5. STAGING_TRAVEL_SHARING.sql
  6. STAGING_ADMIN_MFA.sql
  7. STAGING_TRIGGER_HARDENING.sql
  8. STAGING_COMPETITION_TRAVEL.sql
  9. STAGING_ROOM_ALLOCATIONS.sql
  10. STAGING_ATOMIC_MATCH_OPERATIONS.sql
- These files are tested drafts, not applied migrations. Generate migration history entries with the official CLI/management API only after verifying drift, backup and recovery. Arrange a maintenance window, pause normal team edits, verify all SQL in an isolated database and preserve records. Each draft contains its own transaction; do not assume the sequence is globally atomic. Prepare exact rollback for the approved schema and edge versions before executing. Do not restore weaker travel policies as an automatic rollback. If any step fails, stop and assess.
- Coordinate frontend VITE_REQUIRE_ADMIN_MFA=true and Edge BOUNDARY_REQUIRE_ADMIN_MFA=true with database policies; validate real edge functions, membership and JWT assurance. No real flight/hotel details until verified. The production build automatically deploys on main, so merge only after backend compatibility and verified recovery. Confirm a second administrator/custodian or approved independent recovery route before enforcement.
- Review actual iPhone VoiceOver, Android TalkBack, offline/PWA/notifications and accessible recovery. Public demo and Chromium smoke tests do not replace real device validation.

## Gate 3 — release and verify
Open a draft PR. Release approval applies only after gates are satisfied. Record passing CI SHA, backup confirmation, owner recovery rehearsal and device checks. Apply reviewed migrations in approved maintenance window, deploy reviewed Edge functions with matching MFA config, set GitHub Actions variable, merge the tested SHA and verify live Pages. Check admin login, coach/captain team edits, player own travel/room, no other rooms, read aloud and navigation. Sign out or refresh old clients; existing legacy browser caches may remain on devices until updated. If an issue appears, stop entering sensitive data and restore compatible app/functions with the secure database policies retained unless a separately reviewed recovery requires otherwise. No paid Supabase branching, PITR, extra hosting or data copies in CI.

## User communications
Curated release notes are bundled with the state build, not posted as a team announcement. Major versions show a one-time role-specific modal after welcome and outstanding announcement prompts; dismiss with Got it or close. History is always available under Settings & support > What's new. Acknowledgement is per workspace, user, release and browser, not a server read receipt; clearing browser storage can show it again. No private content or credentials. Only add notes for features included in that state build; minor releases appear in history without a popup. Do not claim scheduled Now/Next is confirmed live, or PlayHQ is connected. Feature release notes remain on the full upgrade branch, so they do not announce undeployed changes on main.

## First stage released
PR #5 merged as d203cb9b3fd5c6e6029f55854c894ed7260c113f; Pages deployment 49060379630 succeeded. Administrator browser onboarding is live without mandatory MFA or database changes. Full release branch reconciles that merge, retaining its newer app, wizard and preview guard; brings forward all three onboarding-specific test/workflow files. CI run 49060353834 failed on a raw JSON substring check for a short room number; the check could match an unrelated random UUID or timestamp even when the permitted room field was correct. Replace with exact recursive scalar comparison and retain room count/field/role assertions. Rerun before release; no conclusion about actual production privacy is drawn from this failure. Live admin enrolment, backup, actual recovery and coordinated database rollout remain gates.
