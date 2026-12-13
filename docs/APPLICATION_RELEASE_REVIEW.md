# Boundary ACT release review — development only

Verified run 49053149277 passed real local Supabase Auth and REST room permissions, including reassignment, publication withdrawal, manager/admin all numbers, assigned occupant own number, coach own number, revocation, MFA and audit. Run 49053149331 passed JS/build and disposable PostgreSQL. No hosted staging cost.

## Fixed during review
- Preview starts without creating a live Supabase client or mounting the real App authentication effects.
- GitHub Pages build only runs from main even if manually dispatched; explicitly wire the MFA release variable (default false until coordinated rollout).
- Invalidate pending workspace and contact directory responses when account, role, background or network state changes; clear additional sensitive forms; make sign-out clear UI immediately.
- Preserve in-progress tournament form during background synchronisation; query contacts only for admin; clear former-role fixture view; use legacy campaign location fallback for Maps.
- Fixture calendar export strips arbitrary notes and private data; escaped line breaks and deterministic all-day dates; calendar times remain floating local venue time (not yet explicit TZID).
- One-minute inactivity warning and keyboard-focusable lock heading; no change to 15-minute timeout. Actual assistive technology still needs testing.

## Remaining release blockers and decisions
- Actual mobile VoiceOver/TalkBack, real device push delivery, sign-in/recovery, browser interaction and offline tests. Automated Auth REST tests do not cover the React UI.
- One live administrator only; agree a trusted recovery administrator and rehearse recovery before enabling MFA. Coordinate frontend variable VITE_REQUIRE_ADMIN_MFA, staged policies and Edge secrets BOUNDARY_REQUIRE_ADMIN_MFA. Existing deployments don't automatically pick up staging drafts.
- Review production schema drift, database advisor warnings and restore strategy; actual encrypted backup/restore rehearsal needed. No production changes made. Review the shared campaign text for private flight/hotel details before any release; migrate only approved information to restricted itineraries. Free-text fields cannot guarantee prevention of sensitive data entered in the wrong place.
- Match selection edit currently unpublishes then upserts in two requests; failure can leave a draft. Run-sheet bulk shifts can partially apply. Match deletion confirmation says team selection lost, but legacy fixture_key selection records are not proven cascaded. Must fix/review before calling release fully ready.
- Legacy campaign schedule includes all fixtures; separate per-competition travel association not implemented. PlayHQ optional and no live key.
- No independent penetration test, real browser accessibility certification, or guaranteed server-side idle timeout. Public demo is synthetic, not acceptance testing. No paid resources or production deployment.

## Browser smoke gate added
The local Auth/REST CI job also launches Chromium against an isolated Vite build using synthetic accounts. Narrow player and unassigned views, wide coach and manager views, room number redaction, no edit/access controls, storage exclusions and reloading an expired session are checked. Requests to non-local hosts are blocked; service workers are disabled in this smoke test. Actual mobile screen readers, PWA and notifications remain separate release gates. First run must pass before claiming browser coverage.

## Operational fixes staged
Selection save and publish now use transactional invoker RPCs for structured fixtures, serialised by fixture; stale row edits and stale publication snapshots are rejected. A failed edit does not silently unpublish an existing team. Legacy/cancelled selections are read only. Direct authorised legacy table writes remain possible, so RPC atomicity is an app-path guarantee. Run-sheet bulk shifts use authoritative rows in one transaction, preserve the standard plan, reject cross-midnight shifts instead of silently wrapping, and interpret times without am/pm as 24-hour clock times. Structured fixture deletion cleans matching selection rows; legacy strings are not deleted. Tests added to local Auth REST suite. Ubuntu 24.04 runner pinned because Chromium install failed on Ubuntu 26.04. New browser and transaction runs need verification. No production or paid resources.

## Tournament separation staged
Named competition filter in Tournament scopes structured fixtures, assigned travel itineraries, room stays and retention. Existing unlinked records remain unassigned, and the old shared campaign is explicitly labelled as not linked, hidden while a named tournament is selected. Administrators explicitly link itineraries and accommodation; new records inherit the selected scope. Composite foreign keys prevent cross-workspace association; room and itinerary visibility rules unchanged. PlayHQ remains ACT NCIC-specific and optional; imports label their target and never automatically reassign a fixture from another tournament. Archived records remain visible for review. No automatic migration of historical links, no independent per-competition milestone editor (legacy shared campaign remains), and no production changes. Test new links on synthetic Auth sessions.

## Navigation redesign
One shared grouped navigation: Overview; On the field (Matches, Squad, Training & events, Game day); Off the field (Logistics, Announcements); Settings & support (Accessibility, admin-only Manage access). Competition directory and optional PlayHQ import move to Matches. Logistics retains scope, existing shared campaign, restricted travel, room allocation, retention and audit; duplicate fixture list removed. Game day has Today and Full run sheet views, with automatic/current/explicit fixture and standard plan selection; admin edits and transactional shifts retained. Now/Next is scheduled, not confirmed live. Match links target the correct fixture; cancelled fixtures excluded from the picker. Preview uses the same grouped menu and fictional data; mobile preview has menu toggle. Removed duplicate sample pages accidentally embedded in signed-in UI. No database or role changes. New browser tests verify navigation order, role restrictions, view switching and Logistics access. Real-device assistive technology testing still required.

## Release preflight
Navigation CI 49057020042 and local security/browser CI 49057020058 passed. Production metadata shows one administrator, no verified TOTP and older schema. Added local-only setup page and synthetic backup-factor recovery test; a real admin must enrol and test their own authenticators and confirm a recovery custodian and encrypted backup before enforcement. See PRODUCTION_RELEASE_RUNBOOK.md. No production changes.
