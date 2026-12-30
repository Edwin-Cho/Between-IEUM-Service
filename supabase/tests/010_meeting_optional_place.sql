\set ON_ERROR_STOP on
begin;
create function pg_temp.region_assert(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'DB010 FAIL: %',label; end if;
  raise notice 'DB010 PASS: %',label;
end;
$$;
create function pg_temp.region_reject(statement text, expected text, label text) returns void language plpgsql as $$
declare actual text;
begin
  begin execute statement;
  exception when others then
    get stacked diagnostics actual = returned_sqlstate;
    if actual <> expected then raise exception 'DB010 FAIL: %, expected %, got % (%)',label,expected,actual,sqlerrm; end if;
    raise notice 'DB010 PASS: %',label;
    return;
  end;
  raise exception 'DB010 FAIL: accepted %',label;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000001',true);
insert into public.meetings (id,host_id,title,menu_category,location,region_code,meet_at,max_participants)
values ('d0101000-0000-4000-8000-000000000001','11111111-1111-4111-8111-000000000001','Pin first','기타','서울특별시 강남구','1168000000',now()+interval '2 days',4);
select pg_temp.region_assert((select location='서울특별시 강남구' from public.meetings where id='d0101000-0000-4000-8000-000000000001'),'no made-up detail or trailing separator needed');
select pg_temp.region_reject($q$update public.meetings set location='서울특별시 강남구 ·    ' where id='d0101000-0000-4000-8000-000000000001'$q$,'23514','reject dangling separator');
select pg_temp.region_reject($q$update public.meetings set location='서울특별시 중구' where id='d0101000-0000-4000-8000-000000000001'$q$,'23514','reject region-only mismatch');
rollback;
