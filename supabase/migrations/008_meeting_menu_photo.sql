-- Apply transactionally before deploying Edge ingress and the frontend.
-- A conflicting bucket is an error: never repurpose a pre-existing public/private bucket.
do $$ begin
  if not exists (select 1 from pg_class where oid='storage.objects'::regclass and relrowsecurity)
     or not exists (select 1 from pg_class where oid='storage.buckets'::regclass and relrowsecurity) then
    raise exception 'Storage RLS must be enabled before installing menu photos';
  end if;
end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('meeting-menu-photos','meeting-menu-photos',true,524288,array['image/webp']);

alter table public.meetings add column menu_name text, add column menu_photo_path text;
alter table public.meetings add constraint meetings_menu_name_valid check (menu_name is null or (
  length(menu_name) between 1 and 60 and menu_name=btrim(menu_name) and menu_name !~ '[[:cntrl:]]'
));
alter table public.meetings add constraint meetings_menu_photo_scoped check (menu_photo_path is null or (
  length(menu_photo_path)=120 and menu_photo_path ~ ('^'||host_id::text||'/'||id::text||
  '/menu-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$')
));
comment on column public.meetings.menu_photo_path is 'Validated public menu photo owned by this meeting host; immutable scoped key, never a URL.';

-- No direct client upload, rename, overwrite, or metadata browse outside the
-- caller namespace (even if the project already has another permissive policy).
create policy ieum_menu_no_direct_upload on storage.objects as restrictive for insert to public
  with check (bucket_id is distinct from 'meeting-menu-photos');
create policy ieum_menu_immutable on storage.objects as restrictive for update to public
  using (bucket_id is distinct from 'meeting-menu-photos') with check (bucket_id is distinct from 'meeting-menu-photos');
create policy ieum_menu_scope on storage.objects as restrictive for all to anon,authenticated
  using (bucket_id is distinct from 'meeting-menu-photos' or (current_user='authenticated'
    and split_part(name,'/',1)=(select auth.uid()::text)))
  with check (bucket_id is distinct from 'meeting-menu-photos' or (current_user='authenticated'
    and split_part(name,'/',1)=(select auth.uid()::text)));
create policy ieum_menu_owner_read on storage.objects for select to authenticated using (
  bucket_id='meeting-menu-photos' and split_part(name,'/',1)=(select auth.uid()::text)
);
-- Deletion is exclusively through the retirement protocol below. RLS
-- snapshot checks alone do not serialize a simultaneous new reference.
create policy ieum_menu_no_direct_delete on storage.objects as restrictive for delete to public
  using (bucket_id is distinct from 'meeting-menu-photos');
create policy ieum_menu_bucket_no_insert on storage.buckets as restrictive for insert to anon,authenticated
  with check (id is distinct from 'meeting-menu-photos');
create policy ieum_menu_bucket_no_update on storage.buckets as restrictive for update to anon,authenticated
  using (id is distinct from 'meeting-menu-photos') with check (id is distinct from 'meeting-menu-photos');
create policy ieum_menu_bucket_no_delete on storage.buckets as restrictive for delete to anon,authenticated
  using (id is distinct from 'meeting-menu-photos');

-- Only verified Edge uploads are registered. Converting active -> retired
-- changes the composite referenced key. PostgreSQL's actual FK row locks
-- serialize it against concurrent link inserts/updates, unlike SELECT EXISTS.
-- Tombstones keep physical cleanup retryable and prevent key reuse.
create table public.ieum_menu_media (
  path text primary key, active boolean not null default true,
  registered_at timestamptz not null default statement_timestamp(), retired_at timestamptz,
  unique (path,active), check (active = (retired_at is null))
);
alter table public.ieum_menu_media enable row level security;
revoke all on table public.ieum_menu_media from public, anon, authenticated, service_role;

alter table public.meetings add column menu_photo_active boolean
  generated always as (menu_photo_path is not null) stored;
alter table public.meetings add constraint meetings_ready_photo_fk foreign key (menu_photo_path,menu_photo_active)
  references public.ieum_menu_media(path,active) on update restrict on delete restrict;

-- Only the trusted Edge ingress can call this once a bounded, checked WebP
-- has actually been stored. A retired key cannot be reactivated.
create function public.ieum_register_menu_photo(p_host uuid,p_meeting_id uuid,p_name text) returns boolean
language plpgsql security definer set search_path='' as $$
declare k text; was_active boolean;
begin
  if p_host is null or p_meeting_id is null or p_name is null or length(p_name)<>46
    or p_name !~ '^menu-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$' then return false; end if;
  k := p_host::text||'/'||p_meeting_id::text||'/'||p_name;
  if not exists (select 1 from storage.objects where bucket_id='meeting-menu-photos' and name=k) then return false; end if;
  insert into public.ieum_menu_media(path) values (k) on conflict(path) do nothing;
  select active into was_active from public.ieum_menu_media where path=k;
  return coalesce(was_active,false);
end $$;
revoke all on function public.ieum_register_menu_photo(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.ieum_register_menu_photo(uuid,uuid,text) to service_role;

-- The caller may retire only their verified key. Already retired is
-- idempotent; missing/linked objects are NEVER passed to physical cleanup.
create function public.ieum_retire_menu_photo(p_meeting_id uuid,p_name text) returns text
language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); k text; remains_active boolean;
begin
  if who is null or p_meeting_id is null or p_name is null or length(p_name)<>46
    or p_name !~ '^menu-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}[.]webp$' then return 'missing'; end if;
  k := who::text||'/'||p_meeting_id::text||'/'||p_name;
  begin
    update public.ieum_menu_media set active=false, retired_at=statement_timestamp() where path=k and active;
    if found then return 'retired'; end if;
  exception when foreign_key_violation or restrict_violation then return 'linked';
  end;
  select active into remains_active from public.ieum_menu_media where path=k;
  return case when remains_active is false then 'retired' else 'missing' end;
end $$;
revoke all on function public.ieum_retire_menu_photo(uuid,text) from public,anon;
grant execute on function public.ieum_retire_menu_photo(uuid,text) to authenticated;

-- Limit unpublished uploads too. This RPC uses the user's JWT, not a caller-provided host.
-- One row per uploader; no public grant, row-level access, or caller-controlled quota.
create table public.ieum_menu_upload_budget (
  user_id uuid primary key references auth.users(id) on delete cascade, day date not null, uses integer not null
);
alter table public.ieum_menu_upload_budget enable row level security;
revoke all on public.ieum_menu_upload_budget from public,anon,authenticated;
create function public.ieum_reserve_menu_upload(p_meeting_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare who uuid := auth.uid(); owner uuid; n integer; today date := (statement_timestamp() at time zone 'UTC')::date;
begin
  if who is null or p_meeting_id is null then return false; end if;
  select host_id into owner from public.meetings where id=p_meeting_id;
  if owner is not null and owner<>who then return false; end if;
  -- Serialize per-user reservations, including concurrent tabs.
  insert into public.ieum_menu_upload_budget as b(user_id,day,uses) values (who,today,1)
    on conflict (user_id) do update set day=today,
      uses=case when b.day<>today then 1 else b.uses+1 end where b.day<>today or b.uses<30
    returning uses into n;
  if n is null then return false; end if;
  return (select count(*) < 256 from storage.objects where bucket_id='meeting-menu-photos'
    and name like who::text||'/%');
end $$;
revoke all on function public.ieum_reserve_menu_upload(uuid) from public,anon;
grant execute on function public.ieum_reserve_menu_upload(uuid) to authenticated;
