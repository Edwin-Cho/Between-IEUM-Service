\set ON_ERROR_STOP on
do $$
declare s json := public.get_analytics_summary();
begin
  if s->>'confirmedMatches' is distinct from '3'
      or s->>'chattedConfirmedMatches' is distinct from '1'
      or s->'eventCounts'->>'chat_message_sent' is distinct from '13'
      or s->>'totalMeetings' is distinct from '8'
      or (select count(*) from public.meeting_participants) <> 5
      or (select count(*) from public.analytics_events) <> 452 then
    raise exception 'Unexpected seed aggregate or duplicated seed records: %',s;
  end if;
end $$;
\echo 'PASS: seed replay and actual-message activation 1/3'
