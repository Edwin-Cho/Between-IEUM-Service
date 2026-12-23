-- Undo proposal 04. No data is lost.
begin;

drop trigger analytics_guard on public.analytics_events;
drop function private.analytics_guard();
drop function private.purge_events(integer);
drop index public.events_session_created_idx;
drop index public.events_user_created_idx;
drop index public.events_created_idx;
revoke all on public.analytics_events from anon, authenticated;
grant insert on public.analytics_events to anon, authenticated;

commit;
