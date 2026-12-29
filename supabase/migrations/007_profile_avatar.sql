-- 007: User-owned profile avatar references and restricted Storage access.
-- Public bucket serves actual profile photos by URL. It does not permit
-- public object listing. Supabase Storage already manages its schema and RLS.
-- Do not change a pre-existing bucket into a public bucket: a conflict must
-- fail this migration for the operator to inspect, rather than disclose files.
do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='storage' and c.relname='objects' and c.relrowsecurity
  ) or not exists (
    select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='storage' and c.relname='buckets' and c.relrowsecurity
  ) then
    raise exception 'Storage metadata RLS is not enabled; inspect Storage setup before creating profiles avatars';
  end if;
end;
$$;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 524288, array['image/webp']);

alter table public.profiles add column avatar_path text;
alter table public.profiles add constraint profiles_avatar_path_check check (
  avatar_path is null
  or (
    char_length(avatar_path) = 85
    and avatar_path ~ (
      '^' || id::text || '/avatar-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$'
    )
  )
);
comment on column public.profiles.avatar_path is
  'Nullable publicly accessible profile photo reference; owner UUID folder and random lowercase UUIDv4 WebP filename, never an arbitrary URL.';
revoke update (avatar_path) on public.profiles from public, anon;
grant update (avatar_path) on public.profiles to authenticated;
-- Existing profiles_select_all and profiles_update_own policies remain in force.

-- Supabase Storage fills owner_id from the signed-in user's JWT. The
-- restrictive rule protects this bucket even in projects that already have
-- permissive storage policies. It leaves other buckets' policies untouched.
create policy ieum_avatars_object_scope
  on storage.objects as restrictive for all to anon, authenticated
  using (
    bucket_id is distinct from 'avatars'
    or (
      current_user = 'authenticated'
      and owner_id = (select auth.uid()::text)
      and char_length(name) = 85
      and name ~ (
        '^' || (select auth.uid()::text) || '/avatar-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$'
      )
    )
  )
  with check (
    bucket_id is distinct from 'avatars'
    or (
      current_user = 'authenticated'
      and owner_id = (select auth.uid()::text)
      and char_length(name) = 85
      and name ~ (
        '^' || (select auth.uid()::text) || '/avatar-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$'
      )
    )
  );

create policy ieum_avatars_owner_select
  on storage.objects for select to authenticated
  using (
    bucket_id = 'avatars'
    and owner_id = (select auth.uid()::text)
    and char_length(name) = 85
    and name ~ (
      '^' || (select auth.uid()::text) || '/avatar-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$'
    )
  );

create policy ieum_avatars_owner_insert
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and owner_id = (select auth.uid()::text)
    and char_length(name) = 85
    and name ~ (
      '^' || (select auth.uid()::text) || '/avatar-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$'
    )
  );

create policy ieum_avatars_owner_delete
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and owner_id = (select auth.uid()::text)
    and char_length(name) = 85
    and name ~ (
      '^' || (select auth.uid()::text) || '/avatar-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$'
    )
  );

-- Preserve a currently referenced avatar until its owner switches/unlinks
-- their profile. This protects the current statement snapshot, not cross-API
-- transactionality; clients still use compare-and-set and careful cleanup.
create policy ieum_avatars_no_active_delete
  on storage.objects as restrictive for delete to anon, authenticated
  using (
    bucket_id is distinct from 'avatars'
    or not exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.avatar_path = storage.objects.name
    )
  );
-- A generated name is an immutable upload. Neither an upsert nor a rename
-- into/out of this bucket may modify an existing object.
create policy ieum_avatars_no_object_update
  on storage.objects as restrictive for update to anon, authenticated
  using (bucket_id is distinct from 'avatars')
  with check (bucket_id is distinct from 'avatars');

-- Never let a broad pre-existing bucket policy inadvertently let ordinary
-- users change the public flag, upload limits, or delete the avatar bucket.
-- No global Storage grants or table definitions are changed.
create policy ieum_avatars_no_bucket_insert
  on storage.buckets as restrictive for insert to anon, authenticated
  with check (id is distinct from 'avatars');
create policy ieum_avatars_no_bucket_update
  on storage.buckets as restrictive for update to anon, authenticated
  using (id is distinct from 'avatars')
  with check (id is distinct from 'avatars');
create policy ieum_avatars_no_bucket_delete
  on storage.buckets as restrictive for delete to anon, authenticated
  using (id is distinct from 'avatars');
