-- Proposal 07 · What the terms and the privacy notice promise: agreement, questions, and deleting old records. Run after 01 to 06.
-- The privacy notice promises these periods, so change both together. The team's app is unaffected.
begin;

-- ---------------------------------------------------------------- Agreement

-- One row says: this person confirmed the minimum age and agreed to the terms of that date.
-- The app asks. The database only remembers, and does not refuse people who have not agreed.
create table public.agreements (
  user_id   uuid not null references public.profiles (id) on delete cascade,
  version   date not null,
  agreed_at timestamptz not null default now(),
  primary key (user_id, version)
);
alter table public.agreements enable row level security;
create policy agreements_select_own on public.agreements for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.agreements from anon, authenticated;
grant select on public.agreements to authenticated;

create or replace function public.agree_to_terms(p_version date)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or p_version is null or p_version not between date '2026-12-01' and (now() at time zone 'Asia/Seoul')::date then
    raise exception '새로고침한 뒤 약관을 다시 확인해 주세요.';
  end if;
  -- The first answer counts.
  insert into public.agreements (user_id, version) values (auth.uid(), p_version) on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------- Questions

-- IEUM answers in the app, not by email. Whoever answers fills in the column `answer` in the dashboard. The rest happens by itself.
create table public.inquiries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles (id) on delete cascade, -- empty for a visitor, who reads the answer with the id
  topic       text not null check (topic in ('account', 'privacy', 'appeal', 'bug', 'other')),
  content     text not null check (char_length(btrim(content)) between 1 and 1000),
  answer      text check (char_length(answer) <= 4000),
  state       text not null default 'open' check (state in ('open', 'answered', 'seen')),
  created_at  timestamptz not null default now(),
  answered_at timestamptz
);
create index inquiries_user_idx on public.inquiries (user_id, created_at);
create index inquiries_state_idx on public.inquiries (state, created_at);
alter table public.inquiries enable row level security;
create policy inquiries_select_own on public.inquiries for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.inquiries from anon, authenticated;
grant select (id, state) on public.inquiries to authenticated; -- to count new answers

create or replace function private.answer_inquiry()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.answer := nullif(btrim(new.answer), '');
  if new.answer is distinct from old.answer then
    new.state := case when new.answer is null then 'open' else 'answered' end;
    new.answered_at := case when new.answer is not null then now() end;
  end if;
  return new;
end;
$$;
create trigger answer_inquiry
  before update on public.inquiries
  for each row execute function private.answer_inquiry();

create or replace function public.send_inquiry(p_topic text, p_content text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_id uuid;
begin
  if v_me is not null and (select count(*) from public.inquiries where user_id = v_me and created_at > now() - interval '1 day') >= 5 then
    raise exception '문의는 하루에 다섯 번까지 보낼 수 있어요. 내일 다시 보내 주세요.';
  end if;
  -- Visitors cannot be told apart, so they share one limit.
  if v_me is null and (select count(*) from public.inquiries where user_id is null and created_at > now() - interval '1 hour') >= 30 then
    raise exception '지금은 문의가 많아요. 로그인하고 보내거나 잠시 후 다시 보내 주세요.';
  end if;
  insert into public.inquiries (user_id, topic, content) values (v_me, p_topic, btrim(p_content)) returning id into v_id;
  return v_id;
end;
$$;

-- The own questions, and those of a visitor whose ids are known. An id is random and cannot be guessed.
create or replace function public.get_inquiries(p_ids uuid[] default '{}')
returns table (id uuid, topic text, content text, answer text, created_at timestamptz, answered_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
begin
  update public.inquiries i set state = 'seen' where i.user_id = auth.uid() and i.state = 'answered';
  return query select i.id, i.topic, i.content, i.answer, i.created_at, i.answered_at from public.inquiries i
    where i.user_id = auth.uid() or (i.user_id is null and i.id = any (p_ids[1:20]))
    order by i.created_at desc limit 50;
end;
$$;

-- ---------------------------------------------------------------- Old records

-- The period of a report starts when it is closed. Whoever closes it in the dashboard does not have to fill in the time.
create or replace function private.close_report()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.handled_at := case when new.status not in ('resolved', 'dismissed') then null
    when old.status in ('resolved', 'dismissed') then coalesce(old.handled_at, now()) else now() end;
  return new;
end;
$$;
create trigger close_report
  before update on public.reports
  for each row execute function private.close_report();

create or replace function private.purge_old_records()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_reports bigint;
  v_history bigint;
  v_asked   bigint;
  v_events  bigint;
begin
  delete from public.reports where status in ('resolved', 'dismissed') and handled_at < now() - interval '90 days';
  get diagnostics v_reports = row_count;
  delete from private.participation_log where created_at < now() - interval '180 days';
  get diagnostics v_history = row_count;
  delete from public.inquiries where answered_at < now() - interval '90 days';
  get diagnostics v_asked = row_count;
  v_events := private.purge_events(180);
  -- Someone who left stays only as long as anything refers to them. See proposal 06.
  delete from public.profiles p
  where not exists (select 1 from auth.users where id = p.id)
    and not exists (select 1 from public.meetings where host_id = p.id)
    and not exists (select 1 from public.meeting_participants where user_id = p.id)
    and not exists (select 1 from public.notices where actor_id = p.id)
    and not exists (select 1 from public.reports where subject_id = p.id);
  return jsonb_build_object('reports', v_reports, 'history', v_history, 'inquiries', v_asked, 'events', v_events);
end;
$$;

revoke all on function public.agree_to_terms(date), private.answer_inquiry(), public.send_inquiry(text, text), public.get_inquiries(uuid[]),
  private.close_report(), private.purge_old_records() from public, anon, authenticated;
grant execute on function public.agree_to_terms(date) to authenticated;
grant execute on function public.send_inquiry(text, text), public.get_inquiries(uuid[]) to anon, authenticated;

-- Every night at 04:30 in Korea.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('ieum-old-records', '30 19 * * *', 'select private.purge_old_records()');
  else
    raise warning 'pg_cron is missing. Run private.purge_old_records() every day in another way.';
  end if;
end;
$$;

commit;
