-- Disposable Storage metadata contract only, not hosted HTTP/S3. Roll back all fixtures.
\set ON_ERROR_STOP on
begin;
create function pg_temp.ok(v boolean, label text) returns void language plpgsql as $$
begin if v is distinct from true then raise exception 'DB008 FAIL: %',label; end if; raise notice 'DB008 PASS: %',label; end $$;
create function pg_temp.reject(q text, code text, label text) returns void language plpgsql as $$
begin
  begin execute q;
  exception when others then
    if sqlstate<>code then raise exception 'DB008 FAIL % expected %, received %: %',label,code,sqlstate,sqlerrm; end if;
    raise notice 'DB008 PASS: %',label; return;
  end;
  raise exception 'DB008 FAIL allowed %',label;
end $$;
select pg_temp.ok((select public and allowed_mime_types=array['image/webp'] and file_size_limit=524288 from storage.buckets where id='meeting-menu-photos'),'bounded image-only bucket');
select pg_temp.ok((select count(*)=0 from public.meetings where menu_name is not null or menu_photo_path is not null),'existing meeting data unchanged');
-- Simulate a trusted Edge Storage write and make broad policies to verify
-- restrictive rules continue protecting this bucket alongside existing apps.
insert into storage.objects(bucket_id,name,owner_id) values ('meeting-menu-photos','11111111-1111-4111-8111-000000000001/22222222-2222-4222-8222-000000000001/menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp',null);
set local role service_role;
select pg_temp.ok(public.ieum_register_menu_photo('11111111-1111-4111-8111-000000000001','22222222-2222-4222-8222-000000000001','menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp'),'service registers existing object');
reset role;
select pg_temp.ok(not has_function_privilege('authenticated','public.ieum_register_menu_photo(uuid,uuid,text)','execute'),'user cannot register media');
select pg_temp.ok(not has_table_privilege('authenticated','public.ieum_menu_media','UPDATE'),'no direct registry writes');
create policy db008_broad_fixture on storage.objects for all to anon,authenticated using (true) with check(true);
create policy db008_broad_bucket on storage.buckets for all to anon,authenticated using (true) with check(true);
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000001',true);
select pg_temp.ok(public.ieum_reserve_menu_upload('22222222-2222-4222-8222-000000000001'),'host reservation');
select pg_temp.ok(not public.ieum_reserve_menu_upload('22222222-2222-4222-8222-000000000002'),'different host not eligible');
select pg_temp.ok((select count(*)=1 from storage.objects where bucket_id='meeting-menu-photos'),'host can see own object metadata');
select pg_temp.reject($q$insert into storage.objects(bucket_id,name) values('meeting-menu-photos','11111111-1111-4111-8111-000000000001/22222222-2222-4222-8222-000000000001/menu-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.webp')$q$,'42501','direct authenticated upload blocked');
select pg_temp.reject($q$update public.meetings set menu_photo_path='11111111-1111-4111-8111-000000000001/22222222-2222-4222-8222-000000000001/menu-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.webp' where id='22222222-2222-4222-8222-000000000001'$q$,'23503','nonexistent photo not published');
select pg_temp.reject($q$update public.meetings set menu_photo_path='https://example.invalid/fixture.webp' where id='22222222-2222-4222-8222-000000000001'$q$,'23514','external reference not published');
select pg_temp.reject($q$update public.meetings set menu_name=repeat('가',61) where id='22222222-2222-4222-8222-000000000001'$q$,'23514','menu name limit');
update public.meetings set menu_photo_path='11111111-1111-4111-8111-000000000001/22222222-2222-4222-8222-000000000001/menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp', menu_name='새우 완탕면' where id='22222222-2222-4222-8222-000000000001';
select pg_temp.ok((select menu_photo_path='11111111-1111-4111-8111-000000000001/22222222-2222-4222-8222-000000000001/menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp' and menu_name='새우 완탕면' from public.meetings where id='22222222-2222-4222-8222-000000000001'),'owner can link photo and custom menu');
with affected as (delete from storage.objects where name='11111111-1111-4111-8111-000000000001/22222222-2222-4222-8222-000000000001/menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp' returning 1) select pg_temp.ok(not exists(select from affected),'active reference prevents delete');
select pg_temp.ok(public.ieum_retire_menu_photo('22222222-2222-4222-8222-000000000001','menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp')='linked','FK denies retiring a linked image');
with affected as (update storage.objects set name='11111111-1111-4111-8111-000000000001/22222222-2222-4222-8222-000000000001/menu-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.webp' where name='11111111-1111-4111-8111-000000000001/22222222-2222-4222-8222-000000000001/menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp' returning 1) select pg_temp.ok(not exists(select from affected),'immutable object');
with affected as (update storage.buckets set public=false where id='meeting-menu-photos' returning 1) select pg_temp.ok(not exists(select from affected),'bucket config protected');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000002',true);
select pg_temp.ok((select count(*)=0 from storage.objects where bucket_id='meeting-menu-photos'),'no foreign metadata listing');
with affected as (update public.meetings set menu_name='다른 사람' where id='22222222-2222-4222-8222-000000000001' returning 1) select pg_temp.ok(not exists(select from affected),'guest cannot change menu');
select pg_temp.reject($q$update public.meetings set menu_photo_path='11111111-1111-4111-8111-000000000001/22222222-2222-4222-8222-000000000001/menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp' where id='22222222-2222-4222-8222-000000000002'$q$,'23514','owner cannot claim different host or room photo');
with affected as (delete from storage.objects where name='11111111-1111-4111-8111-000000000001/22222222-2222-4222-8222-000000000001/menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp' returning 1) select pg_temp.ok(not exists(select from affected),'foreign user cannot delete');
select pg_temp.ok(public.ieum_retire_menu_photo('22222222-2222-4222-8222-000000000001','menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp')='missing','other user cannot retire owner media');
reset role;
set local role anon;
select pg_temp.ok((select count(*)=0 from storage.objects where bucket_id='meeting-menu-photos'),'no anonymous metadata listing');
select pg_temp.ok((select menu_name='새우 완탕면' from public.meetings where id='22222222-2222-4222-8222-000000000001'),'public meeting read remains available');
select pg_temp.ok(not has_function_privilege('anon','public.ieum_reserve_menu_upload(uuid)','execute'),'anon cannot reserve');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000001',true);
update public.meetings set menu_photo_path=null where id='22222222-2222-4222-8222-000000000001';
with affected as (delete from storage.objects where name='11111111-1111-4111-8111-000000000001/22222222-2222-4222-8222-000000000001/menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp' returning 1) select pg_temp.ok(not exists(select from affected),'owner cannot directly delete even an unlinked object');
select pg_temp.ok(public.ieum_retire_menu_photo('22222222-2222-4222-8222-000000000001','menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp')='retired','unlinked owner can safely retire image');
select pg_temp.ok(public.ieum_retire_menu_photo('22222222-2222-4222-8222-000000000001','menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp')='retired','retirement is idempotent for cleanup retry');
select pg_temp.reject($q$update public.meetings set menu_photo_path='11111111-1111-4111-8111-000000000001/22222222-2222-4222-8222-000000000001/menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp' where id='22222222-2222-4222-8222-000000000001'$q$,'23503','retired image cannot be relinked');
reset role;
set local role service_role;
select pg_temp.ok(not public.ieum_register_menu_photo('11111111-1111-4111-8111-000000000001','22222222-2222-4222-8222-000000000001','menu-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp'),'tombstones cannot be reactivated by registration');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000001',true);
do $$ begin
  for i in 1..29 loop
    if not public.ieum_reserve_menu_upload('22222222-2222-4222-8222-000000000001') then raise exception 'quota terminated early'; end if;
  end loop;
  perform pg_temp.ok(not public.ieum_reserve_menu_upload('22222222-2222-4222-8222-000000000001'),'upload budget is bounded');
end $$;
rollback;
