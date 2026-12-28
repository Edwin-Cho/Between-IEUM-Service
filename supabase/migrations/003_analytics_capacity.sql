-- 003: 실제 메시지 기반 채팅 활성률, 동시 승인/정원 축소 무결성.
-- 001/002 배포 이력을 변경하지 않고 함수 구현만 교체한다.
-- 명시적으로 저장된 CLOSED 는 유지하며 RLS 및 기존 함수 권한은 변경하지 않는다.
-- Legacy overbooked rows are not modified silently; see tests/README.md.

create or replace function public.meetings_compute_status()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_confirmed integer;
begin
  if tg_op = 'UPDATE' and new.host_id <> old.host_id then
    raise exception '모임 호스트는 바꿀 수 없어요.';
  end if;
  select count(*) into v_confirmed
  from public.meeting_participants
  where meeting_id = new.id and status = 'CONFIRMED';

  -- The host occupies one seat. Refuse changing capacity to an invalid value,
  -- even on CLOSED meetings. Allow unrelated updates to legacy overbooked rows
  -- so they can be corrected rather than made impossible to cancel.
  if tg_op = 'UPDATE' and new.max_participants is distinct from old.max_participants
      and v_confirmed + 1 > new.max_participants then
    raise exception '이미 확정된 참여자가 있어 최대 인원은 %명 이상이어야 해요.', v_confirmed + 1;
  end if;

  -- An explicit CLOSED status remains CLOSED. Past-time presentation is still
  -- derived by the repository; moving an OPEN/FULL meeting to the future works.
  if new.status <> 'CLOSED' then
    new.status := case when v_confirmed + 1 >= new.max_participants then 'FULL' else 'OPEN' end;
  end if;
  return new;
end;
$$;

create or replace function public.participants_enforce_rules()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_meeting   public.meetings%rowtype;
  v_confirmed integer;
  v_actor     uuid := (select auth.uid());
begin
  if tg_op = 'UPDATE' and
    (new.id <> old.id or new.meeting_id <> old.meeting_id or new.user_id <> old.user_id) then
    raise exception '신청 대상을 바꿀 수 없어요.';
  end if;

  -- Serialize capacity changes and participant transitions per meeting.
  -- NO KEY UPDATE conflicts with other such locks and capacity UPDATEs,
  -- without unnecessarily conflicting with foreign-key KEY SHARE checks.
  select * into v_meeting from public.meetings where id = new.meeting_id
    for no key update;

  if not found then
    raise exception '모임을 찾을 수 없어요.';
  end if;

  -- Keep the existing seed/administrative bypass of actor-specific rules.
  -- For real application requests validate both actor and state transition.
  if v_actor is not null then
    if tg_op = 'INSERT' then
      if new.user_id <> v_actor or new.status <> 'PENDING' then
        raise exception '본인의 대기 신청만 등록할 수 있어요.';
      end if;
    else
      if v_actor <> v_meeting.host_id and v_actor <> new.user_id then
        raise exception '신청 상태를 바꿀 권한이 없어요.';
      end if;
      if new.status is distinct from old.status then
        if v_actor = v_meeting.host_id then
          -- A stale approval must never resurrect a cancelled request.
          if old.status <> 'PENDING' or new.status not in ('CONFIRMED', 'CANCELLED') then
            raise exception '대기 중인 신청만 승인하거나 거절할 수 있어요.';
          end if;
          if new.status = 'CONFIRMED' and
            (v_meeting.status = 'CLOSED' or v_meeting.meet_at <= clock_timestamp()) then
            raise exception '이미 종료되었거나 모집이 마감된 모임이에요.';
          end if;
        elsif not (
          (old.status in ('PENDING', 'CONFIRMED') and new.status = 'CANCELLED')
          or (old.status = 'CANCELLED' and new.status = 'PENDING')
        ) then
          raise exception '신청 상태를 바꿀 수 없어요.';
        end if;
      end if;
    end if;

    -- New request/reapplication: server-generated request timestamp prevents
    -- a stale client from matching the previous application after reapplication.
    if new.status = 'PENDING' and (tg_op = 'INSERT' or old.status <> 'PENDING') then
      if v_meeting.host_id = new.user_id then
        raise exception '내가 만든 모임에는 신청할 수 없어요.';
      end if;
      if v_meeting.meet_at <= clock_timestamp() then
        raise exception '이미 지난 모임에는 신청할 수 없어요.';
      end if;
      if v_meeting.status <> 'OPEN' then
        raise exception '모집이 마감된 모임이에요.';
      end if;
      new.joined_at := clock_timestamp();
      if tg_op = 'UPDATE' and new.joined_at = old.joined_at then
        new.joined_at := new.joined_at + interval '1 microsecond';
      end if;
    elsif tg_op = 'UPDATE' and new.joined_at is distinct from old.joined_at then
      raise exception '신청 일시를 직접 바꿀 수 없어요.';
    end if;

    if tg_op = 'UPDATE' and new.status = 'CANCELLED' and old.status <> 'CANCELLED' then
      if v_meeting.meet_at <= clock_timestamp() then
        raise exception '이미 지난 모임의 참여는 취소할 수 없어요.';
      end if;
    end if;
  end if;

  -- Capacity is an invariant even for privileged maintenance/seed writes.
  -- Exclude the same participant ID so rerunning the seed's INSERT ...
  -- ON CONFLICT DO NOTHING does not reject an already-confirmed seat.
  if new.status = 'CONFIRMED' and (tg_op = 'INSERT' or old.status <> 'CONFIRMED') then
    select count(*) into v_confirmed
    from public.meeting_participants
    where meeting_id = new.meeting_id and status = 'CONFIRMED' and id <> new.id;
    if v_confirmed + 1 >= v_meeting.max_participants then
      raise exception '정원이 가득 찼어요.';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.participants_sync_meeting()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.meetings
  set status = status
  -- Update the parent tuple even if explicitly CLOSED; its trigger preserves
  -- CLOSED. This also prevents stale snapshots silently overbooking a CLOSED
  -- meeting in REPEATABLE READ (a concurrent change must retry).
  where id = coalesce(new.meeting_id, old.meeting_id);
  return null;
end;
$$;

create or replace function public.get_analytics_summary()
returns json
language sql stable security definer set search_path = ''
as $$
  select json_build_object(
    'eventCounts', (
      select json_object_agg(n.name, coalesce(e.cnt, 0))
      from unnest(array[
        'page_view', 'filter_applied', 'meeting_viewed', 'meeting_created',
        'join_requested', 'join_cancelled', 'chat_message_sent'
      ]) as n(name)
      left join (
        select event_name, count(*) as cnt from public.analytics_events group by event_name
      ) e on e.event_name = n.name
    ),
    'totalMeetings', (select count(*) from public.meetings),
    'activeJoinRequests', (select count(*) from public.meeting_participants where status <> 'CANCELLED'),
    'categoryStats', coalesce((
      select json_agg(
        json_build_object('menuCategory', m.menu_category, 'meetingCount', m.cnt, 'joinCount', coalesce(j.cnt, 0))
        order by m.cnt desc
      )
      from (select menu_category, count(*) as cnt from public.meetings group by menu_category) m
      left join (
        select mt.menu_category, count(*) as cnt
        from public.meeting_participants p
        join public.meetings mt on mt.id = p.meeting_id
        where p.status <> 'CANCELLED'
        group by mt.menu_category
      ) j on j.menu_category = m.menu_category
    ), '[]'::json),
    'confirmedMatches', (
      select count(distinct meeting_id) from public.meeting_participants where status = 'CONFIRMED'
    ),
    'chattedConfirmedMatches', (
      select count(distinct p.meeting_id)
      from public.meeting_participants p
      where p.status = 'CONFIRMED'
        and exists (
          select 1 from public.messages msg
          where msg.meeting_id = p.meeting_id
        )
    ),
    -- 단계별 고유 세션 수와, 그중 직전 단계도 남긴 세션 수
    'funnelSessions', (
      select json_agg(
        json_build_object(
          'event', f.name,
          'sessions', (
            select count(distinct a.session_id) from public.analytics_events a where a.event_name = f.name
          ),
          'fromPrevious', (
            select count(distinct a.session_id)
            from public.analytics_events a
            where a.event_name = f.name
              and (
                f.prev is null
                or exists (
                  select 1 from public.analytics_events b
                  where b.session_id = a.session_id and b.event_name = f.prev
                )
              )
          )
        )
        order by f.ord
      )
      from (
        select name, ord, lag(name) over (order by ord) as prev
        from unnest(array[
          'page_view', 'filter_applied', 'meeting_viewed', 'join_requested', 'chat_message_sent'
        ]) with ordinality as t(name, ord)
      ) f
    )
  );
$$;

revoke execute on function public.get_analytics_summary() from public;
grant execute on function public.get_analytics_summary() to anon, authenticated;
