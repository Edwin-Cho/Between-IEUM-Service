# Sourced only after the empty ieum_test database guard and 001–009 fixtures.
media_host=11111111-1111-4111-8111-000000000001
media_meeting=d0081000-0000-4000-8000-000000000008
media_name=menu-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.webp
media_path="$media_host/$media_meeting/$media_name"
db -c "insert into public.meetings(id,host_id,title,menu_category,location,meet_at,max_participants)
  values('$media_meeting','$media_host','DB008 race','기타','isolated fixture',now()+interval '1 day',2);
  insert into storage.objects(bucket_id,name) values ('meeting-menu-photos','$media_path');
  select public.ieum_register_menu_photo('$media_host','$media_meeting','$media_name');"

menu_race() {
  local first="$1" second="$2" expected="$3"
  PGAPPNAME=ieum-db008-a psql "$LOCAL_TEST_DSN" -X -v ON_ERROR_STOP=1 \
    -c "$auth_sql $first; select pg_sleep(8); commit" >"$a_log" 2>&1 &
  a_pid=$!
  if ! wait_for "application_name='ieum-db008-a' and wait_event='PgSleep'"; then
    cat "$a_log" >&2; echo 'DB008 first session did not hold expected locks' >&2; exit 1
  fi
  PGAPPNAME=ieum-db008-b psql "$LOCAL_TEST_DSN" -X -v ON_ERROR_STOP=1 \
    -c "$auth_sql $second; commit" >"$b_log" 2>&1 &
  b_pid=$!
  if ! wait_for "application_name='ieum-db008-b' and wait_event_type='Lock'"; then
    cat "$b_log" >&2; echo 'DB008 second session did not actually wait for the first' >&2; exit 1
  fi
  if ! wait "$a_pid"; then cat "$a_log" >&2; exit 1; fi
  a_pid=
  if wait "$b_pid"; then
    [[ "$expected" == linked ]] || { echo 'DB008 retired photo unexpectedly linked' >&2; exit 1; }
  else
    [[ "$expected" == meetings_ready_photo_fk ]] || { cat "$b_log" >&2; exit 1; }
  fi
  b_pid=
  if ! grep -Fq "$expected" "$b_log"; then cat "$b_log" >&2; exit 1; fi
}
link_photo="update public.meetings set menu_photo_path='$media_path' where id='$media_meeting'"
retire_photo="select public.ieum_retire_menu_photo('$media_meeting','$media_name')"
menu_race "$link_photo" "$retire_photo" linked
[[ "$(db -Atqc "select m.menu_photo_path=r.path and r.active from public.meetings m, public.ieum_menu_media r
  where m.id='$media_meeting' and r.path='$media_path'")" == t ]] || { echo 'DB008 active link lost' >&2; exit 1; }
echo 'PASS: concurrent link commits first; retirement observes linked and physical cleanup is forbidden'
db -c "update public.meetings set menu_photo_path=null where id='$media_meeting'"
menu_race "$retire_photo" "$link_photo" meetings_ready_photo_fk
[[ "$(db -Atqc "select m.menu_photo_path is null and not r.active from public.meetings m, public.ieum_menu_media r
  where m.id='$media_meeting' and r.path='$media_path'")" == t ]] || { echo 'DB008 retired link visible' >&2; exit 1; }
echo 'PASS: concurrent retirement commits first; FK refuses stale relink before physical cleanup'
