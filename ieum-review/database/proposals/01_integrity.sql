-- Proposal 01 · Seats, requests, cancellation and message times. Run after 001_init.sql and 002_funnel_sessions.sql.
-- Fixes audit findings 2, 3, 4, 5, 6 and 9. The team's current app keeps working unchanged.
-- Not applied automatically. See ../README.md for the order, the checks before running and the way back.
begin;

do $$
begin
  if exists (
    select 1 from public.meetings m
    where (select count(*) from public.meeting_participants p where p.meeting_id = m.id and p.status = 'CONFIRMED') + 1 > m.max_participants
  ) then
    raise exception 'Some meetings already have more people than seats. Resolve them first, see the README.';
  end if;
end;
$$;

-- Internal objects live here, because the API publishes everything in "public".
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated; -- every function in it still needs its own permission

-- ---------------------------------------------------------------- Columns

-- The seat count is public. Who holds the seats is not (proposal 02).
alter table public.meetings
  add column confirmed_count integer not null default 0 check (confirmed_count >= 0),
  add column cancelled_at timestamptz;

update public.meetings m set confirmed_count =
  (select count(*) from public.meeting_participants p where p.meeting_id = m.id and p.status = 'CONFIRMED');

-- The last line of defence. No statement can commit an overfilled meeting, whatever path it takes.
alter table public.meetings
  add constraint meetings_seats_check check (confirmed_count + 1 <= max_participants),
  add constraint meetings_cancelled_check check (cancelled_at is null or status = 'CLOSED');

alter table public.meeting_participants
  add column ended text check (ended in ('withdrawn', 'declined', 'removed')),
  add column updated_at timestamptz not null default now(),
  add constraint participants_ended_check check (ended is null or status = 'CANCELLED');

-- Existing rows are left alone. New messages may not be blank.
alter table public.messages add constraint messages_not_blank check (content ~ '\S') not valid;

-- The reason is free text for the people involved, so it stays out of the public meetings table.
create table public.meeting_cancellations (
  meeting_id   uuid primary key references public.meetings (id) on delete cascade,
  reason       text not null default '' check (char_length(reason) <= 60),
  cancelled_by uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);

-- Every change of a request, kept when someone applies again. Only administrators can read it.
create table private.participation_log (
  id          bigint generated always as identity primary key,
  meeting_id  uuid not null references public.meetings (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  actor_id    uuid references public.profiles (id) on delete set null,
  from_status text,
  to_status   text not null,
  ended       text,
  created_at  timestamptz not null default now()
);
create index participation_log_meeting_idx on private.participation_log (meeting_id, created_at);
alter table private.participation_log enable row level security;

-- ---------------------------------------------------------------- Rules

-- The caller's own meals: hosted, or also those with a confirmed seat. The access rules ask once per statement.
-- Asking for every row made one look at 40,000 messages take seconds.
create or replace function private.my_meetings(p_hosted_only boolean)
returns setof uuid
language sql stable security definer set search_path = '' rows 20
as $$
  select id from public.meetings where host_id = (select auth.uid())
  union all
  select meeting_id from public.meeting_participants
  where not p_hosted_only and user_id = (select auth.uid()) and status = 'CONFIRMED';
$$;

-- Whether two people may join each other's meals. Proposal 05 replaces this with the block list.
create or replace function private.can_meet(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select true $$;

-- Whether someone deleted their account. Proposal 06 replaces this with a real answer.
create or replace function private.has_left(p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select false $$;

-- Replaces the team's function. Runs before every insert and update of a meeting.
create or replace function public.meetings_compute_status()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  -- False when a change of participants updates the meeting, which must also work on closed or past ones.
  v_direct boolean := auth.uid() is not null and pg_trigger_depth() = 1;
begin
  if tg_op = 'UPDATE' and (new.id <> old.id or (new.host_id <> old.host_id and not private.has_left(new.host_id))) then
    raise exception '모임 호스트는 바꿀 수 없어요.';
  end if;

  if v_direct then
    if tg_op = 'UPDATE' and (old.status = 'CLOSED' or old.meet_at <= clock_timestamp()) then
      raise exception '이미 종료된 모임은 바꿀 수 없어요.';
    end if;
    if (tg_op = 'INSERT' or new.meet_at <> old.meet_at) and new.meet_at <= clock_timestamp() then
      raise exception '앞으로의 일시를 선택해 주세요.';
    end if;
    -- PostgreSQL also accepts 'infinity' and the year 290000, which no browser can show.
    if (tg_op = 'INSERT' or new.meet_at <> old.meet_at) and new.meet_at > clock_timestamp() + interval '1 year' then
      raise exception '1년 안의 일시를 선택해 주세요.';
    end if;
    if new.title !~ '\S' or new.location !~ '\S' then
      raise exception '제목과 만날 장소를 적어 주세요.';
    end if;
  end if;

  -- Counted again each time, after this row is locked. A stored number is never trusted.
  select count(*) into new.confirmed_count
  from public.meeting_participants
  where meeting_id = new.id and status = 'CONFIRMED';

  if new.confirmed_count + 1 > new.max_participants then
    raise exception '확정된 인원보다 정원을 줄일 수 없어요.';
  end if;
  if new.status <> 'CLOSED' then
    new.status := case when new.confirmed_count + 1 >= new.max_participants then 'FULL' else 'OPEN' end;
  end if;
  return new;
end;
$$;

-- Replaces the team's function. Allowed changes, each before the start and only while the meeting is not closed:
--   (none) or CANCELLED → PENDING    the diner applies
--   PENDING   → CONFIRMED            the host approves, if a seat is free
--   PENDING   → CANCELLED            the diner withdraws, or the host declines
--   CONFIRMED → CANCELLED            the diner withdraws, or the host removes them
create or replace function public.participants_enforce_rules()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_user      uuid := auth.uid();
  v_before    text := case when tg_op = 'UPDATE' then old.status end;
  v_meeting   public.meetings%rowtype;
  v_confirmed integer;
begin
  if tg_op = 'UPDATE' and new.id = old.id and new.meeting_id = old.meeting_id and new.user_id <> old.user_id and private.has_left(new.user_id) then
    return new; -- Someone left IEUM. Their seat in a past meal stays, without them.
  elsif tg_op = 'UPDATE' and (new.id <> old.id or new.meeting_id <> old.meeting_id or new.user_id <> old.user_id) then
    raise exception '신청 대상은 바꿀 수 없어요.';
  end if;
  -- Repeating a request changes nothing, so a retry after a lost answer is safe.
  if v_user is not null and new.status = v_before then
    return old;
  end if;

  -- One decision at a time for each meeting. Everything below reads what the previous one left behind.
  select * into v_meeting from public.meetings where id = new.meeting_id for no key update;
  if not found then
    raise exception '모임을 찾을 수 없어요.';
  end if;

  -- Rules for people. Administrators and seed data have no user and skip them, but not the seat limit.
  if v_user is not null then
    if v_meeting.status = 'CLOSED' or v_meeting.meet_at <= clock_timestamp() then
      raise exception '이미 종료된 모임이에요.';
    end if;

    if new.status = 'PENDING' then
      if new.user_id <> v_user then
        raise exception '본인만 신청할 수 있어요.';
      elsif v_meeting.host_id = v_user then
        raise exception '내가 만든 모임에는 신청할 수 없어요.';
      elsif v_before = 'CONFIRMED' then
        raise exception '이미 신청한 모임이에요.';
      elsif v_meeting.status <> 'OPEN' then
        raise exception '모집이 마감된 모임이에요.';
      elsif not private.can_meet(v_user, v_meeting.host_id) then
        raise exception '지금은 신청할 수 없는 모임이에요.';
      end if;
      new.joined_at := now();
      new.ended := null;

    elsif new.status = 'CONFIRMED' then
      if v_meeting.host_id <> v_user then
        raise exception '모임 호스트만 신청을 승인할 수 있어요.';
      elsif v_before is distinct from 'PENDING' then
        raise exception '승인할 신청이 없어요.';
      elsif not private.can_meet(new.user_id, v_user) then
        raise exception '지금은 승인할 수 없는 신청이에요.'; -- does not say who blocked whom
      end if;
      new.joined_at := old.joined_at;
      new.ended := null;

    else
      if v_before is null then
        raise exception '취소할 신청이 없어요.';
      elsif new.user_id = v_user then
        new.ended := 'withdrawn';
      elsif v_meeting.host_id = v_user then
        new.ended := case v_before when 'CONFIRMED' then 'removed' else 'declined' end;
      else
        raise exception '이 신청을 바꿀 수 없어요.';
      end if;
      new.joined_at := old.joined_at;
    end if;
  end if;

  if new.status = 'CONFIRMED' and v_before is distinct from 'CONFIRMED' then
    select count(*) into v_confirmed
    from public.meeting_participants
    where meeting_id = new.meeting_id and status = 'CONFIRMED';
    if v_confirmed + 1 >= v_meeting.max_participants then
      raise exception '정원이 가득 찼어요.';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- Replaces the team's function. Keeps the history and updates the seat count when a seat is taken or freed.
create or replace function public.participants_sync_meeting()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_before text := case when tg_op <> 'INSERT' then old.status end;
  v_after  text := case when tg_op <> 'DELETE' then new.status end;
begin
  if v_before is not distinct from v_after then
    return null;
  end if;
  if tg_op <> 'DELETE' then
    insert into private.participation_log (meeting_id, user_id, actor_id, from_status, to_status, ended)
    values (new.meeting_id, new.user_id, auth.uid(), v_before, v_after, new.ended);
  end if;
  if v_before is not distinct from 'CONFIRMED' or v_after is not distinct from 'CONFIRMED' then
    update public.meetings set status = status where id = coalesce(new.meeting_id, old.meeting_id);
  end if;
  return null;
end;
$$;

-- Cancelling needs a reason, a record and a status change together, so it is one function.
create or replace function public.cancel_meeting(p_meeting_id uuid, p_reason text default '')
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_meeting public.meetings%rowtype;
  v_reason  text := btrim(coalesce(p_reason, ''));
begin
  select * into v_meeting from public.meetings where id = p_meeting_id for no key update;
  if not found or v_meeting.host_id is distinct from auth.uid() then
    raise exception '모임 호스트만 취소할 수 있어요.';
  elsif v_meeting.status = 'CLOSED' or v_meeting.meet_at <= clock_timestamp() then
    raise exception '이미 종료된 모임이에요.';
  elsif char_length(v_reason) > 60 then
    raise exception '취소 이유는 60자까지 적을 수 있어요.';
  elsif v_reason = '' and exists (
    select 1 from public.meeting_participants where meeting_id = p_meeting_id and status <> 'CANCELLED'
  ) then
    raise exception '참여자에게 알릴 취소 이유를 적어 주세요.';
  end if;

  insert into public.meeting_cancellations (meeting_id, reason, cancelled_by) values (p_meeting_id, v_reason, auth.uid());
  update public.meetings set status = 'CLOSED', cancelled_at = now() where id = p_meeting_id;
end;
$$;

-- ---------------------------------------------------------------- Access

-- People may write only the columns they own. Status, counts and times are set by the database.
revoke all on public.meetings, public.meeting_participants, public.messages, public.meeting_cancellations from anon, authenticated;

grant select on public.meetings to anon, authenticated;
grant insert (host_id, title, menu_category, location, meet_at, max_participants, description, estimated_cost),
      update (title, menu_category, location, meet_at, max_participants, description, estimated_cost)
  on public.meetings to authenticated;

grant select (meeting_id, status) on public.meeting_participants to anon;
grant select, insert (meeting_id, user_id), update (status, joined_at) on public.meeting_participants to authenticated;

grant select, insert (meeting_id, sender_id, content) on public.messages to authenticated;
grant select on public.meeting_cancellations to authenticated;

-- Hosts cancel instead of deleting, so guests keep their history and learn the reason.
drop policy "meetings_delete_host" on public.meetings;

drop policy "messages_select_members" on public.messages;
create policy "messages_select_members" on public.messages
  for select to authenticated using (meeting_id in (select private.my_meetings(false)));

drop policy "messages_insert_members" on public.messages;
create policy "messages_insert_members" on public.messages
  for insert to authenticated
  with check (
    (select auth.uid()) = sender_id
    and public.is_meeting_member(meeting_id)
    and exists (select 1 from public.meetings m where m.id = meeting_id and m.status <> 'CLOSED')
  );

alter table public.meeting_cancellations enable row level security;
create policy "cancellations_select_involved" on public.meeting_cancellations
  for select to authenticated
  using (
    public.is_meeting_host(meeting_id)
    or exists (
      select 1 from public.meeting_participants p
      where p.meeting_id = meeting_cancellations.meeting_id and p.user_id = (select auth.uid()) and p.status <> 'CANCELLED'
    )
  );

revoke all on function public.cancel_meeting(uuid, text), public.is_meeting_host(uuid), public.is_meeting_member(uuid),
  public.meetings_compute_status(), public.participants_enforce_rules(), public.participants_sync_meeting(), private.can_meet(uuid, uuid),
  private.my_meetings(boolean), private.has_left(uuid)
  from public, anon, authenticated;
grant execute on function public.cancel_meeting(uuid, text), public.is_meeting_host(uuid), public.is_meeting_member(uuid),
  private.my_meetings(boolean) to authenticated;

commit;
