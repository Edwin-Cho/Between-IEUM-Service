-- Proposal 07 · Agreement to the terms, and deleting old records. Run after 01 to 06.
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
  v_events  bigint;
begin
  delete from public.reports where status in ('resolved', 'dismissed') and handled_at < now() - interval '90 days';
  get diagnostics v_reports = row_count;
  delete from private.participation_log where created_at < now() - interval '180 days';
  get diagnostics v_history = row_count;
  v_events := private.purge_events(180);
  -- Someone who left stays only as long as anything refers to them. See proposal 06.
  delete from public.profiles p
  where not exists (select 1 from auth.users where id = p.id)
    and not exists (select 1 from public.meetings where host_id = p.id)
    and not exists (select 1 from public.meeting_participants where user_id = p.id)
    and not exists (select 1 from public.notices where actor_id = p.id)
    and not exists (select 1 from public.reports where subject_id = p.id);
  return jsonb_build_object('reports', v_reports, 'history', v_history, 'events', v_events);
end;
$$;

revoke all on function public.agree_to_terms(date), private.close_report(), private.purge_old_records() from public, anon, authenticated;
grant execute on function public.agree_to_terms(date) to authenticated;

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
