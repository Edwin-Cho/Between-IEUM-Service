\set ON_ERROR_STOP on
begin;
create function pg_temp.region_assert(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'DB009 FAIL: %',label; end if;
  raise notice 'DB009 PASS: %',label;
end;
$$;
create function pg_temp.region_reject(statement text, expected text, label text) returns void language plpgsql as $$
declare actual text;
begin
  begin execute statement;
  exception when others then
    get stacked diagnostics actual = returned_sqlstate;
    if actual <> expected then raise exception 'DB009 FAIL: %, expected %, got % (%)',label,expected,actual,sqlerrm; end if;
    raise notice 'DB009 PASS: %',label;
    return;
  end;
  raise exception 'DB009 FAIL: accepted %',label;
end;
$$;
select pg_temp.region_assert((select count(*)=5336 from public.meeting_region_catalog),'exact catalog row count');
insert into public.meetings(id,host_id,title,menu_category,location,meet_at,max_participants)
values('d0091000-0000-4000-8000-000000000001','11111111-1111-4111-8111-000000000001','Legacy','기타','옛날 주소 표현',now()+interval '2 day',4);
select pg_temp.region_assert((select region_code is null and location='옛날 주소 표현' from public.meetings where id='d0091000-0000-4000-8000-000000000001'),'legacy unchanged');
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000001',true);
update public.meetings set title='Legacy title edit' where id='d0091000-0000-4000-8000-000000000001';
select pg_temp.region_assert((select region_code is null and title='Legacy title edit' and location='옛날 주소 표현' from public.meetings where id='d0091000-0000-4000-8000-000000000001'),'legacy non-location edit permitted');
select pg_temp.region_reject($q$update public.meetings set location='임의 지역' where id='d0091000-0000-4000-8000-000000000001'$q$,'23514','legacy location cannot be replaced with free text');
select pg_temp.region_reject($q$insert into public.meetings(host_id,title,menu_category,location,meet_at,max_participants) values ('11111111-1111-4111-8111-000000000001','Free text','기타','임의 지역',now()+interval '2 day',4)$q$,'23514','new authenticated meeting requires official region');
select pg_temp.region_reject($q$insert into public.meetings(host_id,title,menu_category,location,region_code,meet_at,max_participants) values ('11111111-1111-4111-8111-000000000001','Fake code','기타','임의 지역 · 식당','9999999999',now()+interval '2 day',4)$q$,'23514','unknown official code rejected');
select pg_temp.region_reject($q$update public.meetings set location='서울특별시 성동구 · 식당',region_code='1168000000' where id='d0091000-0000-4000-8000-000000000001'$q$,'23514','code/name mismatch rejected');
update public.meetings set location='서울특별시 강남구 · 임의가 아닌 사용자가 적은 장소',region_code='1168000000' where id='d0091000-0000-4000-8000-000000000001';
select pg_temp.region_assert((select region_code='1168000000' from public.meetings where id='d0091000-0000-4000-8000-000000000001'),'existing record adopts official region explicitly');
select pg_temp.region_reject($q$update public.meetings set region_code=null where id='d0091000-0000-4000-8000-000000000001'$q$,'23514','cannot unset a selected region');
select pg_temp.region_reject($q$update public.meeting_region_catalog set name='Fake' where code='1168000000'$q$,'42501','authenticated cannot modify canonical catalog');
rollback;
