\set ON_ERROR_STOP on
-- 007 Storage/profile policy contract. Disposable database, rolled back.
-- No real images, Storage API traffic, JWT verification or external data.
begin;

create function pg_temp.avatar_assert(ok boolean, note text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'DB007 FAIL: %', note; end if;
  raise notice 'DB007 PASS: %', note;
end;
$$;
create function pg_temp.avatar_reject(statement text, expected text, note text)
returns void language plpgsql as $$
declare actual text;
begin
  begin
    execute statement;
  exception when others then
    get stacked diagnostics actual = returned_sqlstate;
    if actual <> expected then
      raise exception 'DB007 FAIL: % expected %, received % (%)', note, expected, actual, sqlerrm;
    end if;
    raise notice 'DB007 PASS: % rejected (%)', note, actual;
    return;
  end;
  raise exception 'DB007 FAIL: % was permitted', note;
end;
$$;

select pg_temp.avatar_assert(
  (select public and name = 'avatars' and file_size_limit = 524288 and allowed_mime_types = array['image/webp']
    from storage.buckets where id='avatars'), 'public bucket only WebP and 512KiB max configured');
select pg_temp.avatar_assert(
  (select count(*) = 0 from public.profiles where avatar_path is not null), 'legacy profiles unchanged (null avatar_path)');
select pg_temp.avatar_assert(has_column_privilege('authenticated', 'public.profiles', 'avatar_path', 'UPDATE'),
  'authenticated avatar_path column grant');
select pg_temp.avatar_assert(not has_column_privilege('anon', 'public.profiles', 'avatar_path', 'UPDATE'),
  'anon cannot update avatar_path');
select pg_temp.avatar_assert(not has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE'),
  'role privilege remains protected');

-- Fixture owner A/B are the existing seeded auth users.
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000001',true);
insert into storage.objects(bucket_id,name,owner_id)
values ('avatars','11111111-1111-4111-8111-000000000001/avatar-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp',
        '11111111-1111-4111-8111-000000000001');
select pg_temp.avatar_assert(
  (select count(*)=1 from storage.objects where bucket_id='avatars'), 'owner can insert and read own object metadata');
update public.profiles set avatar_path='11111111-1111-4111-8111-000000000001/avatar-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp'
where id='11111111-1111-4111-8111-000000000001';
select pg_temp.avatar_assert(
  (select avatar_path is not null from public.profiles where id='11111111-1111-4111-8111-000000000001'),
  'own profile can publish own canonical image reference');
select pg_temp.avatar_reject($sql$
  update public.profiles set avatar_path='11111111-1111-4111-8111-000000000002/avatar-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.webp'
  where id='11111111-1111-4111-8111-000000000001'
$sql$, '23514','profile rejects other user path');
select pg_temp.avatar_reject($sql$
  update public.profiles set avatar_path='https://example.invalid/image.webp' where id='11111111-1111-4111-8111-000000000001'
$sql$, '23514','profile rejects external URL');
select pg_temp.avatar_reject($sql$
  update public.profiles set avatar_path='11111111-1111-4111-8111-000000000001/avatar-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png'
  where id='11111111-1111-4111-8111-000000000001'
$sql$, '23514','profile rejects other extension');
select pg_temp.avatar_reject($sql$
  update public.profiles set avatar_path='11111111-1111-4111-8111-000000000001/avatar-AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA.webp'
  where id='11111111-1111-4111-8111-000000000001'
$sql$, '23514','profile rejects noncanonical uppercase UUID');
select pg_temp.avatar_reject($sql$
  insert into storage.objects(bucket_id,name,owner_id)
  values ('avatars','11111111-1111-4111-8111-000000000002/avatar-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp',
  '11111111-1111-4111-8111-000000000001')
$sql$,'42501','object insert into another user folder');
select pg_temp.avatar_reject($sql$
  insert into storage.objects(bucket_id,name,owner_id)
  values ('avatars','11111111-1111-4111-8111-000000000001/avatar-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.webp',
  '11111111-1111-4111-8111-000000000002')
$sql$,'42501','object insert forged owner_id');
select pg_temp.avatar_reject($sql$
  insert into storage.objects(bucket_id,name,owner_id)
  values ('avatars','11111111-1111-4111-8111-000000000001/avatar-cccccccc-cccc-4ccc-8ccc-cccccccccccc.webp', null)
$sql$,'42501','object insert without JWT owner assignment');
select pg_temp.avatar_reject($sql$
  insert into storage.objects(bucket_id,name,owner_id)
  values ('avatars','11111111-1111-4111-8111-000000000001/../avatar-cccccccc-cccc-4ccc-8ccc-cccccccccccc.webp',
  '11111111-1111-4111-8111-000000000001')
$sql$,'42501','object insert path traversal');
select pg_temp.avatar_reject($sql$
  insert into storage.objects(bucket_id,name,owner_id)
  values ('avatars','11111111-1111-4111-8111-000000000001/avatar-cccccccc-cccc-1ccc-cccc-cccccccccccc.webp',
  '11111111-1111-4111-8111-000000000001')
$sql$,'42501','object insert malformed UUIDv4');
select pg_temp.avatar_reject($sql$
  insert into storage.objects(bucket_id,name,owner_id)
  values ('avatars','11111111-1111-4111-8111-000000000001/avatar-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp',
  '11111111-1111-4111-8111-000000000001')
$sql$,'23505','duplicate immutable upload rejected by storage uniqueness');

with removed as (
  delete from storage.objects where bucket_id='avatars' returning 1
)
select pg_temp.avatar_assert((select count(*)=0 from removed), 'owner cannot delete currently referenced avatar');
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000002',true);
select pg_temp.avatar_assert((select count(*)=0 from storage.objects where bucket_id='avatars'),
  'other user cannot list owner object metadata');
select pg_temp.avatar_assert(
  (select avatar_path is not null from public.profiles where id='11111111-1111-4111-8111-000000000001'),
  'public profile reference readable by another user');
with changed as (
  update public.profiles set avatar_path=null where id='11111111-1111-4111-8111-000000000001' returning 1
)
select pg_temp.avatar_assert((select count(*)=0 from changed), 'other user cannot modify profile avatar');
with removed as (
  delete from storage.objects where bucket_id='avatars' returning 1
)
select pg_temp.avatar_assert((select count(*)=0 from removed), 'other user cannot delete avatar object');

reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true);
select pg_temp.avatar_assert(
  (select avatar_path is not null from public.profiles where id='11111111-1111-4111-8111-000000000001'),
  'anonymous public profile path is intentionally readable');
select pg_temp.avatar_assert((select count(*)=0 from storage.objects where bucket_id='avatars'),
  'anon cannot enumerate avatar object metadata; exact public file delivery not exercised here');
select pg_temp.avatar_reject($sql$
  update public.profiles set avatar_path=null where id='11111111-1111-4111-8111-000000000001'
$sql$,'42501','anon cannot update profile');

-- Simulate dangerously broad policies in an older project. Restrictive guards
-- still deny cross-user metadata and mutations and all avatar UPDATEs.
reset role;
create policy fixture_broad_objects on storage.objects for all to anon, authenticated using (true) with check (true);
create policy fixture_broad_buckets on storage.buckets for all to anon, authenticated using (true) with check (true);
insert into storage.buckets (id,name) values ('fixture-other','fixture-other');

set local role anon;
select pg_temp.avatar_assert((select count(*)=0 from storage.objects where bucket_id='avatars'),
  'broad permissive policy still cannot expose avatar metadata to anon');
select pg_temp.avatar_reject($sql$
  insert into storage.objects(bucket_id,name,owner_id)
  values ('avatars','11111111-1111-4111-8111-000000000001/avatar-cccccccc-cccc-4ccc-8ccc-cccccccccccc.webp',
    '11111111-1111-4111-8111-000000000001')
$sql$,'42501','broad permissive policy still cannot allow anonymous upload');

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000002',true);
select pg_temp.avatar_assert((select count(*)=0 from storage.objects where bucket_id='avatars'),
  'broad permissive policy still cannot expose other owner metadata');
with removed as (
  delete from storage.objects where bucket_id='avatars' returning 1
)
select pg_temp.avatar_assert((select count(*)=0 from removed), 'broad permissive policy still cannot allow other owner deletion');
with changed as (
  update storage.buckets set public=false,file_size_limit=9999999 where id='avatars' returning 1
)
select pg_temp.avatar_assert((select count(*)=0 from changed), 'broad permissive bucket policy cannot alter avatar settings');
select pg_temp.avatar_reject($sql$
  insert into storage.objects(bucket_id,name,owner_id)
  values ('avatars','11111111-1111-4111-8111-000000000001/avatar-dddddddd-dddd-4ddd-8ddd-dddddddddddd.webp',
  '11111111-1111-4111-8111-000000000002')
$sql$,'42501','broad permissive policy still cannot allow cross-folder upload');
insert into storage.objects(bucket_id,name,owner_id) values ('fixture-other','own-other-file','unrelated');
select pg_temp.avatar_assert((select count(*)=1 from storage.objects where bucket_id='fixture-other'),
  'avatar restrictions preserve unrelated bucket policies');
select pg_temp.avatar_reject($sql$
  update storage.objects set bucket_id='avatars',name='11111111-1111-4111-8111-000000000002/avatar-bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.webp',
  owner_id='11111111-1111-4111-8111-000000000002' where bucket_id='fixture-other'
$sql$,'42501','cannot move unrelated object into avatar bucket by UPDATE');

select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000001',true);
with changed as (
  update storage.objects set name='11111111-1111-4111-8111-000000000001/avatar-eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.webp'
  where bucket_id='avatars' returning 1
)
select pg_temp.avatar_assert((select count(*)=0 from changed), 'own avatar UPDATE/rename denied despite broad permissive');
with changed as (
  update storage.objects set bucket_id='fixture-other' where bucket_id='avatars' returning 1
)
select pg_temp.avatar_assert((select count(*)=0 from changed), 'own avatar move-out by UPDATE denied');
select pg_temp.avatar_reject($sql$
  insert into storage.objects (bucket_id,name,owner_id)
  values ('avatars','11111111-1111-4111-8111-000000000001/avatar-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.webp',
  '11111111-1111-4111-8111-000000000001')
  on conflict (bucket_id,name) do update set metadata='{}'::jsonb
$sql$,'42501','upsert cannot overwrite avatar');
with removed as (
  delete from storage.buckets where id='avatars' returning 1
)
select pg_temp.avatar_assert((select count(*)=0 from removed), 'avatar bucket deletion denied despite broad permissive');
with removed as (
  delete from storage.objects where bucket_id='avatars' returning 1
)
select pg_temp.avatar_assert((select count(*)=0 from removed), 'owner cannot delete currently referenced avatar');
update public.profiles set avatar_path=null where id='11111111-1111-4111-8111-000000000001';
with removed as (
  delete from storage.objects where bucket_id='avatars' returning 1
)
select pg_temp.avatar_assert((select count(*)=1 from removed), 'owner can unlink profile and remove own old object');
select pg_temp.avatar_assert(
  (select avatar_path is null from public.profiles where id='11111111-1111-4111-8111-000000000001'),
  'avatar clear returns to null');
reset role;
rollback;
