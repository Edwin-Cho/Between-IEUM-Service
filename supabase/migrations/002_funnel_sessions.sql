-- 002: get_analytics_summary 에 깔때기 단계별 고유 세션 수(funnelSessions) 추가
-- 전환율은 원시 이벤트 건수가 아니라 고유 세션으로 계산해야 100% 를 넘지 않습니다.
-- 001 의 다른 필드는 그대로 두고 funnelSessions 만 덧붙입니다.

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
          select 1 from public.analytics_events e
          where e.event_name = 'chat_message_sent'
            and e.properties ->> 'meetingId' = p.meeting_id::text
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
