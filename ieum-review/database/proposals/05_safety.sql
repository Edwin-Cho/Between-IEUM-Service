-- Proposal 05 · Block and report. Run after 01 and 02.
-- Do not offer reporting to real people before the requirements in ../MODERATION.md are met.
begin;

-- ---------------------------------------------------------------- Block

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked_idx on public.blocks (blocked_id);

-- Used by the request rules in proposal 01. A block works in both directions, whoever set it.
create or replace function private.can_meet(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from public.blocks where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

-- Prevents new meals together and ends open requests between the two. Confirmed seats stay, because removing someone
-- or leaving is a separate, visible decision. The other person is never told about the block.
create or replace function public.block_person(p_user uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_me  uuid := auth.uid();
  v_row record;
begin
  if v_me is null or p_user = v_me or not exists (select 1 from public.get_public_profiles(array[p_user])) then
    raise exception '차단할 수 없는 사람이에요.';
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (v_me, p_user) on conflict do nothing;
  -- In meeting order, so two people blocking at once cannot wait for each other.
  for v_row in
    select p.id from public.meeting_participants p join public.meetings m on m.id = p.meeting_id
    where p.status = 'PENDING' and m.status <> 'CLOSED' and m.meet_at > clock_timestamp()
      and ((m.host_id = v_me and p.user_id = p_user) or (m.host_id = p_user and p.user_id = v_me))
    order by m.id
  loop
    update public.meeting_participants set status = 'CANCELLED' where id = v_row.id;
  end loop;
end;
$$;

-- ---------------------------------------------------------------- Report

create table public.reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid references public.profiles (id) on delete set null,
  subject_id   uuid references public.profiles (id) on delete set null,
  meeting_id   uuid references public.meetings (id) on delete set null,
  message_id   uuid references public.messages (id) on delete set null,
  reason       text not null check (reason in ('no_show', 'harassment', 'unsafe', 'spam', 'other')),
  details      text not null default '' check (char_length(details) <= 500),
  evidence     text,        -- the reported message as it was, in case it disappears
  status       text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  handler_note text,
  created_at   timestamptz not null default now(),
  handled_at   timestamptz
);
-- A second tap on the same report does not create another case.
create unique index reports_one_open_idx on public.reports (reporter_id, subject_id, meeting_id, message_id)
  nulls not distinct where status = 'open' and reporter_id is not null and subject_id is not null;
create index reports_status_idx on public.reports (status, created_at);

create or replace function public.report_problem(
  p_meeting_id uuid, p_reason text, p_details text default '', p_user uuid default null, p_message_id uuid default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me       uuid := auth.uid();
  v_host     uuid;
  v_subject  uuid;
  v_evidence text;
  v_id       uuid;
begin
  select host_id into v_host from public.meetings where id = p_meeting_id;
  if v_me is null or v_host is null then
    raise exception '신고할 수 없는 모임이에요.';
  end if;

  if p_message_id is not null then
    -- Only someone who can read the message may report it.
    select sender_id, content into v_subject, v_evidence from public.messages
    where id = p_message_id and meeting_id = p_meeting_id and public.is_meeting_member(p_meeting_id);
  elsif p_user is null or p_user = v_host then
    v_subject := v_host; -- the meal itself, which is public
  elsif public.is_meeting_member(p_meeting_id) and exists (
    select 1 from public.meeting_participants
    where meeting_id = p_meeting_id and user_id = p_user and (status = 'CONFIRMED' or v_host = v_me)
  ) then
    v_subject := p_user;
  end if;
  if v_subject is null or v_subject = v_me then
    raise exception '신고할 수 없는 대상이에요.';
  end if;

  select id into v_id from public.reports
  where reporter_id = v_me and subject_id = v_subject and meeting_id = p_meeting_id
    and message_id is not distinct from p_message_id and status = 'open';
  if v_id is not null then
    return v_id;
  end if;
  if (select count(*) from public.reports where reporter_id = v_me and created_at > now() - interval '1 day') >= 10 then
    raise exception '오늘은 더 신고할 수 없어요. 급한 위험은 112에 알려 주세요.';
  end if;
  insert into public.reports (reporter_id, subject_id, meeting_id, message_id, reason, details, evidence)
  values (v_me, v_subject, p_meeting_id, p_message_id, p_reason, btrim(coalesce(p_details, '')), v_evidence)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------- Access

revoke all on public.blocks, public.reports from anon, authenticated;
grant select, delete on public.blocks to authenticated;
-- A reporter can follow their own case. Notes, evidence and the reported person stay with the moderators.
grant select (id, meeting_id, reason, status, created_at) on public.reports to authenticated;

alter table public.blocks  enable row level security;
alter table public.reports enable row level security;
create policy "blocks_select_own" on public.blocks for select to authenticated using ((select auth.uid()) = blocker_id);
create policy "blocks_delete_own" on public.blocks for delete to authenticated using ((select auth.uid()) = blocker_id);
create policy "reports_select_own" on public.reports for select to authenticated using ((select auth.uid()) = reporter_id);

revoke all on function private.can_meet(uuid, uuid), public.block_person(uuid),
  public.report_problem(uuid, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function public.block_person(uuid), public.report_problem(uuid, text, text, uuid, uuid) to authenticated;

commit;
