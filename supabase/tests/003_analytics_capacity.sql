\set ON_ERROR_STOP on
-- Run ONLY against a disposable Supabase database after 001..003.
-- All fixture data and JWT claim changes are rolled back.
begin;

create temporary table metrics_before as
select public.get_analytics_summary() as summary;

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
select '00000000-0000-0000-0000-000000000000'::uuid, id::uuid,
  'authenticated', 'authenticated', email, '', now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('nickname', nickname), now(), now(), '', '', '', ''
from (values
  ('d0030000-0000-4000-8000-000000000001', 'db003-host@example.test', 'DB003 host'),
  ('d0030000-0000-4000-8000-000000000002', 'db003-a@example.test', 'DB003 A'),
  ('d0030000-0000-4000-8000-000000000003', 'db003-b@example.test', 'DB003 B'),
  ('d0030000-0000-4000-8000-000000000004', 'db003-c@example.test', 'DB003 C')
) as u(id, email, nickname);

insert into public.meetings (id, host_id, title, menu_category, location, meet_at, max_participants, status)
values
  ('d0031000-0000-4000-8000-000000000001','d0030000-0000-4000-8000-000000000001','DB003 last seat','삼겹살','DB003',now()+interval '1 day',2,'OPEN'),
  ('d0031000-0000-4000-8000-000000000002','d0030000-0000-4000-8000-000000000001','DB003 shrink','삼겹살','DB003',now()+interval '1 day',3,'OPEN'),
  ('d0031000-0000-4000-8000-000000000003','d0030000-0000-4000-8000-000000000001','DB003 past explicit','삼겹살','DB003',now()-interval '1 day',2,'CLOSED'),
  ('d0031000-0000-4000-8000-000000000004','d0030000-0000-4000-8000-000000000001','DB003 past derived','삼겹살','DB003',now()-interval '1 day',2,'OPEN'),
  ('d0031000-0000-4000-8000-000000000005','d0030000-0000-4000-8000-000000000001','DB003 closed pending','삼겹살','DB003',now()+interval '1 day',2,'CLOSED'),
  ('d0031000-0000-4000-8000-000000000006','d0030000-0000-4000-8000-000000000001','DB003 elapsed pending','삼겹살','DB003',now()-interval '1 day',2,'OPEN'),
  ('d0031000-0000-4000-8000-000000000007','d0030000-0000-4000-8000-000000000001','DB003 reapplication','삼겹살','DB003',now()+interval '1 day',2,'OPEN');

insert into public.meeting_participants (id, meeting_id, user_id, status)
values
  ('d0032000-0000-4000-8000-000000000001','d0031000-0000-4000-8000-000000000001','d0030000-0000-4000-8000-000000000002','PENDING'),
  ('d0032000-0000-4000-8000-000000000002','d0031000-0000-4000-8000-000000000001','d0030000-0000-4000-8000-000000000003','PENDING'),
  ('d0032000-0000-4000-8000-000000000003','d0031000-0000-4000-8000-000000000002','d0030000-0000-4000-8000-000000000002','CONFIRMED'),
  ('d0032000-0000-4000-8000-000000000004','d0031000-0000-4000-8000-000000000002','d0030000-0000-4000-8000-000000000003','CONFIRMED'),
  ('d0032000-0000-4000-8000-000000000005','d0031000-0000-4000-8000-000000000005','d0030000-0000-4000-8000-000000000004','PENDING'),
  ('d0032000-0000-4000-8000-000000000006','d0031000-0000-4000-8000-000000000006','d0030000-0000-4000-8000-000000000004','PENDING'),
  ('d0032000-0000-4000-8000-000000000007','d0031000-0000-4000-8000-000000000007','d0030000-0000-4000-8000-000000000004','PENDING');

-- Replay a confirmed seed row while full: no duplicate and no capacity failure.
insert into public.meeting_participants (id, meeting_id, user_id, status)
values ('d0032000-0000-4000-8000-000000000004','d0031000-0000-4000-8000-000000000002','d0030000-0000-4000-8000-000000000003','CONFIRMED')
on conflict (id) do nothing;

-- Privileged maintenance cannot create a new over-capacity row either.
do $$
declare rejected boolean := false;
begin
  begin
    insert into public.meeting_participants (meeting_id, user_id, status)
    values ('d0031000-0000-4000-8000-000000000002','d0030000-0000-4000-8000-000000000004','CONFIRMED');
  exception when raise_exception then
    if sqlerrm <> '정원이 가득 찼어요.' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'DB003: privileged overbooking accepted'; end if;
end $$;

-- A non-host must not approve their own pending request.
set local role authenticated;
select set_config('request.jwt.claim.sub','d0030000-0000-4000-8000-000000000002',true);
select set_config('request.jwt.claims','{"sub":"d0030000-0000-4000-8000-000000000002","role":"authenticated"}',true);
do $$
declare rejected boolean := false;
begin
  begin
    update public.meeting_participants set status='CONFIRMED'
    where id='d0032000-0000-4000-8000-000000000001';
  exception when raise_exception or insufficient_privilege then
    rejected := true;
  end;
  if not rejected then raise exception 'DB003: non-host approval accepted'; end if;
end $$;

-- Host authentication and RLS remain active for the ordinary app path.
select set_config('request.jwt.claim.sub','d0030000-0000-4000-8000-000000000001',true);
select set_config('request.jwt.claims','{"sub":"d0030000-0000-4000-8000-000000000001","role":"authenticated"}',true);
do $$
declare rejected boolean := false;
        old_request_time timestamptz;
        blocked_request uuid;
begin
  update public.meeting_participants set status='CONFIRMED'
  where id='d0032000-0000-4000-8000-000000000001';
  if (select status from public.meetings where id='d0031000-0000-4000-8000-000000000001') is distinct from 'FULL' then
    raise exception 'DB003: final seat did not mark FULL';
  end if;

  begin
    update public.meeting_participants set status='CONFIRMED'
    where id='d0032000-0000-4000-8000-000000000002';
  exception when raise_exception then
    if sqlerrm <> '정원이 가득 찼어요.' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'DB003: last-seat overbooking accepted'; end if;

  -- A confirmed member can cancel their own participation; host decisions
  -- remain limited to pending requests.
  perform set_config('request.jwt.claim.sub','d0030000-0000-4000-8000-000000000002',true);
  perform set_config('request.jwt.claims','{"sub":"d0030000-0000-4000-8000-000000000002","role":"authenticated"}',true);
  update public.meeting_participants set status='CANCELLED'
  where id='d0032000-0000-4000-8000-000000000001';
  perform set_config('request.jwt.claim.sub','d0030000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"d0030000-0000-4000-8000-000000000001","role":"authenticated"}',true);
  if (select status from public.meetings where id='d0031000-0000-4000-8000-000000000001') is distinct from 'OPEN' then
    raise exception 'DB003: cancellation did not reopen a non-CLOSED meeting';
  end if;

  -- A directly-written stale host decision must not resurrect the cancellation.
  rejected := false;
  begin
    update public.meeting_participants set status='CONFIRMED'
    where id='d0032000-0000-4000-8000-000000000001';
  exception when raise_exception then
    if sqlerrm <> '대기 중인 신청만 승인하거나 거절할 수 있어요.' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'DB003: cancelled request resurrected'; end if;

  -- The app may reject a stale UI row with status/joined_at compare-and-swap.
  select joined_at into old_request_time from public.meeting_participants
  where id='d0032000-0000-4000-8000-000000000007';
  perform set_config('request.jwt.claim.sub','d0030000-0000-4000-8000-000000000004',true);
  perform set_config('request.jwt.claims','{"sub":"d0030000-0000-4000-8000-000000000004","role":"authenticated"}',true);
  update public.meeting_participants set status='CANCELLED'
  where id='d0032000-0000-4000-8000-000000000007';
  update public.meeting_participants set status='PENDING',joined_at=old_request_time
  where id='d0032000-0000-4000-8000-000000000007';
  if (select joined_at from public.meeting_participants where id='d0032000-0000-4000-8000-000000000007') is not distinct from old_request_time then
    raise exception 'DB003: reapplication failed to refresh server request timestamp';
  end if;
  rejected := false;
  begin
    update public.meeting_participants set joined_at=old_request_time
    where id='d0032000-0000-4000-8000-000000000007';
  exception when raise_exception then
    if sqlerrm <> '신청 일시를 직접 바꿀 수 없어요.' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'DB003: client modified request timestamp'; end if;
  perform set_config('request.jwt.claim.sub','d0030000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"d0030000-0000-4000-8000-000000000001","role":"authenticated"}',true);
  update public.meeting_participants set status='CONFIRMED'
  where id='d0032000-0000-4000-8000-000000000007' and status='PENDING' and joined_at=old_request_time;
  if found then raise exception 'DB003: old request token matched a fresh application'; end if;

  -- No new member can be approved after meet_at or while explicitly CLOSED.
  foreach blocked_request in array array[
    'd0032000-0000-4000-8000-000000000005'::uuid,
    'd0032000-0000-4000-8000-000000000006'::uuid
  ] loop
    rejected := false;
    begin
      update public.meeting_participants set status='CONFIRMED' where id=blocked_request;
    exception when raise_exception then
      if sqlerrm <> '이미 종료되었거나 모집이 마감된 모임이에요.' then raise; end if;
      rejected := true;
    end;
    if not rejected then raise exception 'DB003: approval accepted for elapsed or CLOSED meeting'; end if;
  end loop;

  update public.meeting_participants set status='CONFIRMED'
  where id='d0032000-0000-4000-8000-000000000002';

  rejected := false;
  begin
    update public.meetings set max_participants=2
    where id='d0031000-0000-4000-8000-000000000002';
  exception when raise_exception then
    if sqlerrm not like '이미 확정된 참여자가 있어 최대 인원은 %' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'DB003: invalid capacity shrink accepted'; end if;

  update public.meetings set status='CLOSED'
  where id='d0031000-0000-4000-8000-000000000002';
  rejected := false;
  begin
    update public.meetings set max_participants=2
    where id='d0031000-0000-4000-8000-000000000002';
  exception when raise_exception then
    if sqlerrm not like '이미 확정된 참여자가 있어 최대 인원은 %' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'DB003: invalid capacity shrink accepted for CLOSED'; end if;

  update public.meetings set meet_at=now()+interval '2 days'
  where id in ('d0031000-0000-4000-8000-000000000003','d0031000-0000-4000-8000-000000000004');
  if (select status from public.meetings where id='d0031000-0000-4000-8000-000000000003') is distinct from 'CLOSED' then
    raise exception 'DB003: explicit CLOSED incorrectly reopened';
  end if;
  if (select status from public.meetings where id='d0031000-0000-4000-8000-000000000004') is distinct from 'OPEN' then
    raise exception 'DB003: time-based closure did not recover';
  end if;
end $$;

-- Persist actual chat in room 1; forge a telemetry event in room 2 only.
-- The anonymous aggregate must count the first but never the second.
insert into public.messages (meeting_id,sender_id,content)
values ('d0031000-0000-4000-8000-000000000001','d0030000-0000-4000-8000-000000000001','DB003 actual chat'),
       ('d0031000-0000-4000-8000-000000000001','d0030000-0000-4000-8000-000000000001','DB003 same room again');
insert into public.analytics_events (user_id,session_id,event_name,properties)
values ('d0030000-0000-4000-8000-000000000001','DB003-event-only','chat_message_sent',
        '{"meetingId":"d0031000-0000-4000-8000-000000000002","messageLength":16}');

reset role;
do $$
declare
  prior json;
  actual json;
begin
  select summary into prior from metrics_before;
  actual := public.get_analytics_summary();
  if (actual->>'confirmedMatches')::integer <> (prior->>'confirmedMatches')::integer + 2 then
    raise exception 'DB003: confirmed rooms count mismatch';
  end if;
  if (actual->>'chattedConfirmedMatches')::integer <> (prior->>'chattedConfirmedMatches')::integer + 1 then
    raise exception 'DB003: real distinct chat count mismatch';
  end if;
  if (actual->'eventCounts'->>'chat_message_sent')::integer <> (prior->'eventCounts'->>'chat_message_sent')::integer + 1 then
    raise exception 'DB003: telemetry should still be counted in eventCounts';
  end if;
  if json_array_length(actual->'funnelSessions') is distinct from 5 then
    raise exception 'DB003: funnelSessions contract broken';
  end if;
end $$;

-- Verify anon RPC still executes without exposing message content.
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{"role":"anon"}',true);
set local role anon;
do $$
declare result json;
begin
  result := public.get_analytics_summary();
  if result is null or result->'chattedConfirmedMatches' is null or result->'funnelSessions' is null then
    raise exception 'DB003: anonymous RPC no longer usable';
  end if;
end $$;
reset role;

rollback;
\echo 'PASS: 003 analytics, capacity, CLOSED, seed replay and RLS regression'
