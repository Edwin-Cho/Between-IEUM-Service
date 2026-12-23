-- Proposal 03 · Notices, bookmarks and unread chat. Run after 01. Only adds, so the team's app is unaffected.
begin;

-- ---------------------------------------------------------------- Notices

create table public.notices (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade, -- the only person who can read it
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  kind       text not null check (kind in ('approved', 'declined', 'removed', 'changed', 'cancelled', 'left')),
  actor_id   uuid references public.profiles (id) on delete set null,
  before     jsonb check (before is null or kind = 'changed'), -- earlier meetAt, location or estimatedCost
  created_at timestamptz not null default now(),
  read_at    timestamptz
);
-- At most one unread notice for the same event. A repeat refreshes it.
create unique index notices_one_unread_idx on public.notices (user_id, meeting_id, kind, actor_id) where read_at is null;
create index notices_user_created_idx on public.notices (user_id, created_at desc);

create or replace function private.notify(p_user uuid, p_meeting uuid, p_kind text, p_actor uuid, p_before jsonb default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  -- An ending makes older unread news about the same meal pointless.
  if p_kind in ('declined', 'removed', 'cancelled') then
    update public.notices set read_at = now()
    where user_id = p_user and meeting_id = p_meeting and kind <> p_kind and read_at is null;
  end if;
  insert into public.notices (user_id, meeting_id, kind, actor_id, before)
  values (p_user, p_meeting, p_kind, p_actor, p_before)
  on conflict (user_id, meeting_id, kind, actor_id) where read_at is null
  do update set created_at = now(), before = excluded.before;
end;
$$;

-- Runs in the same transaction as the change. If the change fails, so does the notice, and the other way round.
create or replace function private.participants_notify()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_host uuid;
begin
  select host_id into v_host from public.meetings where id = new.meeting_id;
  if new.status = 'CONFIRMED' then
    perform private.notify(new.user_id, new.meeting_id, 'approved', v_host);
  elsif new.ended in ('declined', 'removed') then
    perform private.notify(new.user_id, new.meeting_id, new.ended, v_host);
  else
    -- The diner applied again or withdrew, so they have seen what came before.
    update public.notices set read_at = now()
    where user_id = new.user_id and meeting_id = new.meeting_id and read_at is null;
    -- The host only needs to hear about a seat that was already taken.
    if old.status = 'CONFIRMED' then
      perform private.notify(v_host, new.meeting_id, 'left', new.user_id);
    end if;
  end if;
  return null;
end;
$$;
create trigger participants_notify
  after update on public.meeting_participants
  for each row when (old.status is distinct from new.status)
  execute function private.participants_notify();

create or replace function private.meetings_notify()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_person uuid;
  v_before jsonb;
begin
  for v_person in
    select user_id from public.meeting_participants where meeting_id = new.id and status <> 'CANCELLED' order by user_id
  loop
    if new.cancelled_at is not null then
      perform private.notify(v_person, new.id, 'cancelled', new.host_id);
      continue;
    end if;
    -- Two edits before the diner looks become one notice, compared with the terms they last saw.
    select before into v_before from public.notices
    where user_id = v_person and meeting_id = new.id and kind = 'changed' and read_at is null;
    v_before := jsonb_build_object('meetAt', old.meet_at, 'location', old.location, 'estimatedCost', old.estimated_cost)
      || coalesce(v_before, '{}');
    if (v_before ->> 'meetAt')::timestamptz = new.meet_at then v_before := v_before - 'meetAt'; end if;
    if v_before ->> 'location' = new.location then v_before := v_before - 'location'; end if;
    if (v_before ->> 'estimatedCost')::integer is not distinct from new.estimated_cost then v_before := v_before - 'estimatedCost'; end if;
    if v_before = '{}' then
      delete from public.notices where user_id = v_person and meeting_id = new.id and kind = 'changed' and read_at is null;
    else
      perform private.notify(v_person, new.id, 'changed', new.host_id, v_before);
    end if;
  end loop;
  return null;
end;
$$;
create trigger meetings_notify
  after update on public.meetings
  for each row when (
    old.cancelled_at is distinct from new.cancelled_at
    or (new.status <> 'CLOSED' and (old.meet_at, old.location, old.estimated_cost) is distinct from (new.meet_at, new.location, new.estimated_cost))
  )
  execute function private.meetings_notify();

-- ---------------------------------------------------------------- Bookmarks and read position

create table public.bookmarks (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, meeting_id)
);

create table public.chat_reads (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  read_at    timestamptz not null,
  primary key (user_id, meeting_id)
);

create or replace function public.mark_notices_read(p_ids uuid[])
returns void
language sql security definer set search_path = ''
as $$
  update public.notices set read_at = now()
  where user_id = (select auth.uid()) and id = any (p_ids) and read_at is null;
$$;

-- Up to the last message the person really saw, so one that arrives meanwhile stays unread. Never moves back.
create or replace function public.mark_chat_read(p_meeting_id uuid, p_message_id uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_at timestamptz;
begin
  if not public.is_meeting_member(p_meeting_id) then
    raise exception '확정된 참여자만 대화할 수 있어요.';
  end if;
  select max(created_at) into v_at from public.messages
  where meeting_id = p_meeting_id and (p_message_id is null or id = p_message_id);
  if v_at is not null then
    insert into public.chat_reads (user_id, meeting_id, read_at) values (auth.uid(), p_meeting_id, v_at)
    on conflict (user_id, meeting_id) do update set read_at = greatest(chat_reads.read_at, excluded.read_at);
  end if;
end;
$$;

-- ---------------------------------------------------------------- One request instead of five

-- Both functions run with the caller's own rights, so the access rules below decide what they return.
create or replace function public.get_my_activity()
returns json
language sql stable security invoker set search_path = ''
as $$
  select json_build_object(
    'notices', coalesce((
      select json_agg(n order by n.created_at desc)
      from (select * from public.notices where user_id = (select auth.uid()) order by created_at desc limit 100) n
    ), '[]'),
    'reasons', coalesce((select json_object_agg(c.meeting_id, c.reason) from public.meeting_cancellations c), '{}'),
    'saved', coalesce((
      select json_agg(b.meeting_id order by b.created_at desc) from public.bookmarks b where b.user_id = (select auth.uid())
    ), '[]'),
    'unread', coalesce((
      select json_object_agg(u.meeting_id, u.waiting)
      from (
        select m.meeting_id, count(*) as waiting
        from public.messages m
        left join public.chat_reads r on r.meeting_id = m.meeting_id and r.user_id = (select auth.uid())
        where m.meeting_id in (select private.my_meetings(false)) and m.sender_id <> (select auth.uid()) and m.created_at > coalesce(r.read_at, '-infinity')
        group by m.meeting_id
      ) u
    ), '{}')
  );
$$;

-- A short text that changes when there is something new. Cheap enough to ask once a minute.
create or replace function public.get_activity_version()
returns text
language sql stable security invoker set search_path = ''
as $$
  select concat_ws('/',
    (select max(created_at) from public.notices where user_id = (select auth.uid())),
    (select max(updated_at) from public.meeting_participants
      where user_id = (select auth.uid()) or meeting_id in (select private.my_meetings(true))),
    (select max(created_at) from public.messages
      where meeting_id in (select private.my_meetings(false)) and sender_id <> (select auth.uid())));
$$;

-- ---------------------------------------------------------------- Access

revoke all on public.notices, public.bookmarks, public.chat_reads from anon, authenticated;
grant select on public.notices, public.chat_reads to authenticated;
grant select, insert (user_id, meeting_id), delete on public.bookmarks to authenticated;

alter table public.notices    enable row level security;
alter table public.bookmarks  enable row level security;
alter table public.chat_reads enable row level security;
create policy "notices_select_own" on public.notices for select to authenticated using ((select auth.uid()) = user_id);
create policy "chat_reads_select_own" on public.chat_reads for select to authenticated using ((select auth.uid()) = user_id);
create policy "bookmarks_select_own" on public.bookmarks for select to authenticated using ((select auth.uid()) = user_id);
create policy "bookmarks_insert_own" on public.bookmarks for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "bookmarks_delete_own" on public.bookmarks for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on function private.notify(uuid, uuid, text, uuid, jsonb), private.participants_notify(), private.meetings_notify(),
  public.mark_notices_read(uuid[]), public.mark_chat_read(uuid, uuid), public.get_my_activity(), public.get_activity_version()
  from public, anon, authenticated;
grant execute on function public.mark_notices_read(uuid[]), public.mark_chat_read(uuid, uuid),
  public.get_my_activity(), public.get_activity_version() to authenticated;

commit;
