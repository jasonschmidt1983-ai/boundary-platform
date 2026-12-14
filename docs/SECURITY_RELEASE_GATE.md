# ACT release security gate — 13 December 2026

Production read-only preflight: one administrator account; zero orphaned travel assignments and zero whole-team itineraries at time of check. No staging Supabase branch exists. Do not enforce MFA until verified recovery and a second trusted administrator/recovery process are available. Do not use real travel data in tests. No production changes authorised for this stage.

Previous build, JS and disposable SQL tests passed (run 49048134165). Expanded role matrix executes actual staged admin and MFA policies against a disposable Postgres harness with synthetic JWT claims and policy-compatible stubs. Covers AAL2/admin access, AAL1 denied, coach/captain publishing, assigned/unassigned players, manager, vice captain, other workspace and revoked users. This is not a live Supabase session test and does not test all tables; actual auth, push delivery and mobile screen readers are still required.

Live Supabase security advisor: six INFO tables with RLS/no policy (likely service-only; verify grants); one anon and six authenticated SECURITY DEFINER function warnings. announcement_reads_fill is a trigger helper and should have direct execute revoked (staging draft below), existing role/visibility helpers require careful review, not blanket revocation because RLS depends on them. Leaked-password protection is disabled; review availability and enable if supported. See https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable and https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection .

Release blockers: isolated Supabase staging with synthetic accounts; verify schema drift and ordered drafts, direct REST access with real JWTs, admin MFA enrolment and recovery, revocation while signed in, legacy offline cleanup, iOS VoiceOver and Android TalkBack, cross-tab idle lock, generic lock-screen alerts, deployment/rollback plan. Staging branch may incur cost; no paid resource created. Review general campaign text and keep detailed logistics in restricted itineraries. No independent penetration testing completed.

Do not merge or apply production migration until explicit release approval after all blockers are resolved.

## Updated preflight
13 Dec: production remains on the old schema, one administrator and zero verified TOTP factors. Current feature CI 49057020042 and 49057020058 passed all automated checks including browser smoke tests. The local-only administrator setup page and second-factor recovery test are now staged. See PRODUCTION_RELEASE_RUNBOOK.md for ordered release and backup. Do not merge until backup, live enrolment/recovery, production compatibility and real-device checks are confirmed.
