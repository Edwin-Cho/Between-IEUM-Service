\set ON_ERROR_STOP on
-- 006 actual DB/RLS contract; disposable DB only; rolls back all fixtures.
begin;

create function pg_temp.map_assert(ok boolean, description text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'DB006 FAIL: %', description; end if;
  raise notice 'DB006 PASS: %', description;
end;
$$;
create function pg_temp.map_reject(statement text, expected text, description text)
returns void language plpgsql as $$
declare actual text;
begin
  begin
    execute statement;
  exception when others then
    get stacked diagnostics actual = returned_sqlstate;
    if actual <> expected then
      raise exception 'DB006 FAIL: %; expected %, got % (%)', description, expected, actual, sqlerrm;
    end if;
    raise notice 'DB006 PASS: % (SQLSTATE %)', description, actual;
    return;
  end;
  raise exception 'DB006 FAIL: %; write unexpectedly accepted', description;
end;
$$;

select pg_temp.map_assert(not exists(select 1 from public.meetings where location_pin is not null),
  'existing seed rows have no fabricated coordinates');

set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000001',true);
insert into public.meetings(id,host_id,title,menu_category,location,region_code,meet_at,max_participants,location_pin)
values ('d0061000-0000-4000-8000-000000000001','11111111-1111-4111-8111-000000000001',
  'DB006 fixture','기타','서울특별시 강남구 · User-authored fixture venue','1168000000',now()+interval '1 day',3,
  '{"provider":"kakao","kind":"manual-pin","lat":37.5,"lng":127.0}');
select pg_temp.map_assert((select location_pin = '{"provider":"kakao","kind":"manual-pin","lat":37.5,"lng":127}'::jsonb
  from public.meetings where id='d0061000-0000-4000-8000-000000000001'),
  'host saves independent manual point');
update public.meetings set title='DB006 revised'
where id='d0061000-0000-4000-8000-000000000001';
select pg_temp.map_assert((select location_pin is not null from public.meetings
  where id='d0061000-0000-4000-8000-000000000001'), 'unrelated edit retains pin');

-- Invalid shape/type/range and forbidden search result metadata must fail.
do $$
declare fixture record;
begin
  for fixture in select * from (values
    ('{"provider":"kakao","kind":"manual-pin","lat":91,"lng":127}', 'latitude bound'),
    ('{"provider":"kakao","kind":"manual-pin","lat":37,"lng":181}', 'longitude bound'),
    ('{"provider":"kakao","kind":"manual-pin","lat":"37","lng":127}', 'coordinate string'),
    ('{"provider":"kakao","kind":"manual-pin","lat":"NaN","lng":127}', 'nonfinite string'),
    ('{"provider":"kakao","kind":"manual-pin","lat":null,"lng":127}', 'null coordinate'),
    ('{"provider":"kakao","kind":"manual-pin","lat":37}', 'missing longitude'),
    ('{"provider":"other","kind":"manual-pin","lat":37,"lng":127}', 'foreign provider'),
    ('{"provider":"kakao","kind":"manual-pin","lat":37,"lng":127,"placeId":"123"}', 'combined search ID and manual coords'),
    ('{"provider":"kakao","kind":"manual-pin","lat":37,"lng":127,"name":"not allowed"}', 'stored venue name'),
    ('{"provider":"kakao","kind":"place-link","placeId":"123","lat":37,"lng":127}', 'stored search coordinates'),
    ('{"provider":"kakao","kind":"place-link","placeId":"123","address":"not allowed"}', 'stored search address'),
    ('{"provider":"kakao","kind":"place-link","placeId":"123","url":"https://example.invalid"}', 'arbitrary link'),
    ('{"provider":"kakao","kind":"place-link","placeId":"abc"}', 'non-digit ID'),
    ('{"provider":"kakao","kind":"place-link","placeId":123}', 'numeric ID rather than string'),
    ('{"provider":"kakao","kind":"place-link","placeId":""}', 'empty ID'),
    ('{"provider":"kakao","kind":"place-link","placeId":"' || repeat('1',65) || '"}', 'oversized ID'),
    ('null','JSON null (must use SQL NULL)'),
    ('[]','non-object'),
    ('{}','empty object')
  ) as x(pin, label)
  loop
    perform pg_temp.map_reject(format(
      'update public.meetings set location_pin=%L::jsonb where id=''d0061000-0000-4000-8000-000000000001''',
      fixture.pin),
      '23514', fixture.label);
  end loop;
end $$;

-- A public venue reference is visible to guests, just like the existing
-- meeting; only its host can write it. Do not store personal/home locations.
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true), set_config('request.jwt.claims','',true);
select pg_temp.map_assert((select location_pin->>'kind'='manual-pin'
  from public.meetings where id='d0061000-0000-4000-8000-000000000001'), 'guest reads public meeting point');
select pg_temp.map_reject(
  $$update public.meetings set location_pin=null where id='d0061000-0000-4000-8000-000000000001'$$,
  '42501','guest cannot edit point');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000002',true);
with edited as (
  update public.meetings set location_pin=null where id='d0061000-0000-4000-8000-000000000001' returning id
)
select pg_temp.map_assert(count(*)=0, 'unrelated member cannot change host pin') from edited;
select pg_temp.map_reject(
  $$insert into public.meetings(host_id,title,menu_category,location,region_code,meet_at,max_participants,location_pin)
    values ('11111111-1111-4111-8111-000000000001','Wrong host','기타','서울특별시 강남구 · Fixture','1168000000',now()+interval '1 day',3,
      '{"provider":"kakao","kind":"place-link","placeId":"123"}')$$,
  '42501','member cannot create for another host');

select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000001',true);
update public.meetings set location_pin='{"provider":"kakao","kind":"place-link","placeId":"123456789"}'
where id='d0061000-0000-4000-8000-000000000001';
select pg_temp.map_assert((select location_pin = '{"provider":"kakao","kind":"place-link","placeId":"123456789"}'::jsonb
  from public.meetings where id='d0061000-0000-4000-8000-000000000001'),
  'host changes point to link-only Kakao ID');
update public.meetings set location='서울특별시 강남구 · Different location text'
where id='d0061000-0000-4000-8000-000000000001';
select pg_temp.map_assert((select location_pin is null from public.meetings
  where id='d0061000-0000-4000-8000-000000000001'), 'old client text-only change clears stale link');
update public.meetings set location_pin='{"provider":"kakao","kind":"manual-pin","lat":37,"lng":127}'
where id='d0061000-0000-4000-8000-000000000001';
update public.meetings set location='서울특별시 강남구 · Different text again',
  location_pin='{"provider":"kakao","kind":"manual-pin","lng":127,"lat":37}'
where id='d0061000-0000-4000-8000-000000000001';
select pg_temp.map_assert((select location_pin is null from public.meetings
  where id='d0061000-0000-4000-8000-000000000001'), 'old identical point with changed location text clears');
update public.meetings set location='서울특별시 강남구 · User-selected new fixture point',
  location_pin='{"provider":"kakao","kind":"manual-pin","lat":-90,"lng":180}'
where id='d0061000-0000-4000-8000-000000000001';
select pg_temp.map_assert((select location_pin->>'kind'='manual-pin' and (location_pin->>'lat')::numeric=-90
  from public.meetings where id='d0061000-0000-4000-8000-000000000001'), 'new point and changed text are stored with valid coordinate bounds');
update public.meetings set location_pin=null where id='d0061000-0000-4000-8000-000000000001';
select pg_temp.map_assert((select location_pin is null from public.meetings
  where id='d0061000-0000-4000-8000-000000000001'), 'explicit NULL clears pin without text edit');

rollback;
