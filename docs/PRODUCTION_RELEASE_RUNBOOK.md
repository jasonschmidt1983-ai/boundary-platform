# Boundary ACT production release — gated, no paid services

Status: development branch only. 13 December 2026. Main remains the pre-upgrade release. Latest full integration runs 49057020042 and 49057020058 passed. Production preflight confirmed one admin, zero verified TOTP factors and none of the new competition/score/travel audit columns present. Never merge all changes while the production database is still on the old schema.

## Gate 1 — administrator recovery (owner action)
- On a trusted computer, clone the repository, check out feature/playhq-integration and inspect the reviewed commit. Run npm install, then npm run admin:setup. Open http://127.0.0.1:4179/admin-setup.html locally. This page is intentionally not included in the deployed production app. It uses the normal public Auth endpoint and the signed-in admin's own account; no service key. Do not use port forwarding, share screen, share password, codes or QR/seed.
- Sign in with the existing Boundary account. Register primary and independent backup authenticator (on a separately secured device). Sign out and test each independently using a fresh password sign-in. Supabase supports multiple factors but not recovery codes: https://supabase.com/docs/reference/javascript/auth-mfa .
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
