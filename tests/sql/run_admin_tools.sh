#!/usr/bin/env bash
# Usage: tests/sql/run_admin_tools.sh postgresql://user:pass@127.0.0.1:5432
# Builds and drops a throwaway database. Refuses anything that is not on this machine.
set -euo pipefail
cd "$(dirname "$0")/../.."
base="${1:?Give a local PostgreSQL address}"
case "$base" in postgresql://*@127.0.0.1:*|postgresql://*@localhost:*) ;; *) echo 'Refusing a non-local database.' >&2; exit 1;; esac
base="${base%/}"; name="boundary_admin_tools_$$"
trap 'psql "$base/postgres" -Xqc "drop database if exists $name" -c "drop role if exists anon" -c "drop role if exists authenticated" -c "drop role if exists service_role" >/dev/null' EXIT
psql "$base/postgres" -Xqc "create database $name"
run(){ psql "$base/$name" -Xq -v ON_ERROR_STOP=1 -o /dev/null "$@"; }
export PGOPTIONS='-c client_min_messages=warning'
run -f tests/sql/admin_tools_setup.sql
for f in supabase/schema.sql supabase/migrations/20261128114000_security_hardening.sql supabase/migrations/20261129_push_roles_match_run_sheets.sql \
 supabase/migrations/20261129b_travel_itineraries.sql supabase/migrations/20261129c_accessibility_feedback.sql supabase/migrations/20261130012500_travel_workspace_consistency.sql \
 supabase/migrations/20261130143000_first_sign_in_notifications.sql supabase/migrations/20261130_link_squad_accounts.sql supabase/migrations/20261201_availability.sql supabase/migrations/20261211120000_announcement_reads.sql; do run -f "$f"; done
node -e "import('./scripts/build-release-sql.mjs').then(m=>process.stdout.write(m.buildReleaseSql()))" | run --single-transaction -f -
# Two people stamped together at rollout, one who signed in later.
run -c "insert into auth.users(id) select gen_random_uuid() from generate_series(1,3)" -c "insert into public.first_sign_in_notifications(workspace_id,user_id,first_signed_in_at) select 'a0402700-0000-4000-8000-000000000001',id,case when row_number() over()<3 then '2026-11-30 14:30+11'::timestamptz else '2026-12-05 09:00+11' end from auth.users"
run -f supabase/migrations/20261225120000_admin_tools.sql
PGOPTIONS='-c client_min_messages=notice' run -f tests/sql/admin_tools_checks.sql 2>&1 | sed -E 's/^psql:[^ ]+ //'
echo 'All admin tools database checks passed.'
