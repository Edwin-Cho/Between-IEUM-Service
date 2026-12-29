#!/usr/bin/env bash
# Disposable PostgreSQL integration test: no Supabase connection or service keys.
set -euo pipefail
: "$LOCAL_TEST_DSN"
repo="$(cd -- "$(dirname -- "$0")/../.." && pwd)"
db() { psql "$LOCAL_TEST_DSN" -X -v ON_ERROR_STOP=1 "$@"; }
if [[ "$(db -Atqc "select current_database()='ieum_test' and to_regnamespace('auth') is null and to_regnamespace('storage') is null and not exists(select 1 from pg_tables where schemaname='public')")" != "t" ]]; then
  echo "Refusing to run: use a fresh disposable ieum_test database with no auth/storage/public tables." >&2
  exit 1
fi
db -f "$repo/supabase/tests/bootstrap-postgres.sql"
for migration in "$repo"/supabase/migrations/*.sql; do
  db -f "$migration"
  # Deliberate upgrade fixture in the already-verified disposable database.
  case "${migration##*/}" in
    004_phase2_expansion.sql)
      db -f "$repo/supabase/tests/004_phase2_legacy_fixture.sql" ;;
    005_phase2_integrity.sql)
      db -f "$repo/supabase/tests/005_phase2_legacy_assert.sql"
      db -f "$repo/supabase/tests/006_meeting_location_legacy_fixture.sql" ;;
    006_meeting_location_pin.sql)
      db -f "$repo/supabase/tests/006_meeting_location_legacy_assert.sql" ;;
  esac
done
db -f "$repo/supabase/seed.sql"
db -f "$repo/supabase/seed.sql"
db -f "$repo/supabase/tests/assert-seed.sql"
db -f "$repo/supabase/tests/003_analytics_capacity.sql"
db -f "$repo/supabase/tests/005_phase2_integrity.sql"
db -f "$repo/supabase/tests/006_meeting_location_pin.sql"
db -f "$repo/supabase/tests/007_profile_avatar.sql"
db -f "$repo/supabase/tests/008_meeting_menu_photo.sql"
db -f "$repo/supabase/tests/009_meeting_region.sql"
db -f "$repo/supabase/tests/010_meeting_optional_place.sql"

# Real two-session tests under READ COMMITTED. The first transaction sleeps with
# its locks held. Poll PG wait events to verify that the second actually waits.
db <<'SQL'
insert into public.meetings (id,host_id,title,menu_category,location,meet_at,max_participants)
values ('d0031000-0000-4000-8000-000000000010','11111111-1111-4111-8111-000000000001',
        'DB003 concurrent local test','삼겹살','local fixture',now()+interval '1 day',2);
insert into public.meeting_participants (id,meeting_id,user_id,status)
values
('d0032000-0000-4000-8000-000000000010','d0031000-0000-4000-8000-000000000010','11111111-1111-4111-8111-000000000002','PENDING'),
('d0032000-0000-4000-8000-000000000011','d0031000-0000-4000-8000-000000000010','11111111-1111-4111-8111-000000000003','PENDING');
SQL

a_log="$(mktemp)"
b_log="$(mktemp)"
a_pid=
b_pid=
cleanup() {
  [[ -z "$a_pid" ]] || kill "$a_pid" 2>/dev/null || true
  [[ -z "$b_pid" ]] || kill "$b_pid" 2>/dev/null || true
  rm -f -- "$a_log" "$b_log"
}
trap cleanup EXIT

auth_sql="begin isolation level read committed;
set local statement_timeout='25s';
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000001',true);
select set_config('request.jwt.claims','{\"sub\":\"11111111-1111-4111-8111-000000000001\",\"role\":\"authenticated\"}',true);"

wait_for() {
  local condition="$1"
  for _ in {1..50}; do
    if [[ "$(db -Atqc "select exists(select 1 from pg_stat_activity where $condition)")" == "t" ]]; then
      return 0
    fi
    sleep 0.1
  done
  return 1
}

race() {
  local first="$1" second="$2" expected_error="$3" expected_state="$4"
  # Labels are fixed at this test harness; never run it against another app.
  PGAPPNAME=ieum-db003-a psql "$LOCAL_TEST_DSN" -X -v ON_ERROR_STOP=1 \
    -c "$auth_sql $first; select pg_sleep(12); commit;" >"$a_log" 2>&1 &
  a_pid=$!
  if ! wait_for "application_name='ieum-db003-a' and wait_event='PgSleep'"; then
    cat "$a_log" >&2
    echo 'First transaction did not reach the lock-held checkpoint' >&2
    exit 1
  fi

  PGAPPNAME=ieum-db003-b psql "$LOCAL_TEST_DSN" -X -v ON_ERROR_STOP=1 \
    -c "$auth_sql $second; commit;" >"$b_log" 2>&1 &
  b_pid=$!
  if ! wait_for "application_name='ieum-db003-b' and wait_event_type='Lock'"; then
    cat "$b_log" >&2
    echo 'Second transaction did not wait for the first lock' >&2
    exit 1
  fi
  if ! wait "$a_pid"; then
    cat "$a_log" >&2
    exit 1
  fi
  a_pid=
  if wait "$b_pid"; then
    cat "$b_log" >&2
    echo 'Concurrent invalid mutation unexpectedly committed' >&2
    exit 1
  fi
  b_pid=
  if ! grep -Fq "$expected_error" "$b_log"; then
    cat "$b_log" >&2
    echo 'Wrong rejection reason' >&2
    exit 1
  fi
  local state
  state="$(db -Atqc "select m.status||'|'||m.max_participants||'|'||count(*) filter (where p.status='CONFIRMED')
    from public.meetings m join public.meeting_participants p on p.meeting_id=m.id
    where m.id='d0031000-0000-4000-8000-000000000010' group by m.id,m.status,m.max_participants")"
  if [[ "$state" != "$expected_state" ]]; then
    echo "Unexpected final state: $state versus $expected_state" >&2
    exit 1
  fi
  echo "PASS: two-session contention ($state)"
}

approve_a="update public.meeting_participants set status='CONFIRMED' where id='d0032000-0000-4000-8000-000000000010'"
approve_b="update public.meeting_participants set status='CONFIRMED' where id='d0032000-0000-4000-8000-000000000011'"
shrink="update public.meetings set max_participants=2 where id='d0031000-0000-4000-8000-000000000010'"
expand="update public.meetings set max_participants=3 where id='d0031000-0000-4000-8000-000000000010'"

race "$approve_a" "$approve_b" '정원이 가득 찼어요.' 'FULL|2|1'
db -c "$expand"
race "$shrink" "$approve_b" '정원이 가득 찼어요.' 'FULL|2|1'
db -c "$expand"
race "$approve_b" "$shrink" '이미 확정된 참여자가 있어 최대 인원은' 'FULL|3|2'
# This uses this harness's already-verified disposable DSN, two-session helper
# variables, and EXIT cleanup trap. No URL or env fallback to a hosted app.
source "$repo/supabase/tests/008_photo_race.sh"
echo 'PASS: all disposable PostgreSQL integration tests'
