-- Proposal 04 · Limits on usage events. Run after 01.
-- Fixes audit finding 10. The team's tracking code keeps working. Events that break a rule are dropped without
-- an error, so statistics never get in a visitor's way.
begin;

create index events_session_created_idx on public.analytics_events (session_id, created_at);
create index events_user_created_idx on public.analytics_events (user_id, created_at);
create index events_created_idx on public.analytics_events (created_at);

create or replace function private.analytics_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_user    uuid := auth.uid();
  v_meeting uuid;
  v_true    boolean;
  v_keys    text[] := array['path', 'menuCategory', 'status', 'date', 'hasQuery', 'maxCost', 'meetingId', 'maxParticipants', 'messageLength', 'reason'];
begin
  -- The role chosen by the API. Administrators and seed data are not limited.
  if coalesce(current_setting('role', true), '') not in ('anon', 'authenticated') then
    return new;
  end if;
  new.user_id := v_user;
  new.created_at := now();
  if jsonb_typeof(new.properties) is distinct from 'object' then
    return null;
  end if;

  -- Keep known, short, single values. This drops search text, places, referrers and anything unexpected.
  select coalesce(jsonb_object_agg(e.key, case e.key
      when 'path' then to_jsonb(regexp_replace(split_part(split_part(e.value #>> '{}', '?', 1), '#', 1),
        '[0-9a-fA-F]{8}-[0-9a-fA-F-]{27}', ':id', 'g'))
      else e.value end), '{}')
  into new.properties
  from jsonb_each(new.properties) e
  where e.key = any (v_keys) and jsonb_typeof(e.value) in ('string', 'number', 'boolean', 'null')
    and coalesce(char_length(e.value #>> '{}'), 0) <= 100;

  -- These describe something that has just happened in the database, so check that it did.
  if new.event_name in ('meeting_created', 'join_requested', 'join_cancelled', 'chat_message_sent') then
    begin
      v_meeting := (new.properties ->> 'meetingId')::uuid;
    exception when invalid_text_representation then
      return null;
    end;
    v_true := case new.event_name
      when 'meeting_created' then exists (
        select 1 from public.meetings where id = v_meeting and host_id = v_user)
      when 'chat_message_sent' then exists (
        select 1 from public.messages where meeting_id = v_meeting and sender_id = v_user and created_at > now() - interval '5 minutes')
      else exists (
        select 1 from public.meeting_participants where meeting_id = v_meeting and user_id = v_user)
    end;
    if not v_true then
      return null;
    end if;
  end if;

  -- Per visit, per person, and for all visitors together. Someone can invent new visit IDs, but not get past the last one.
  if (select count(*) from public.analytics_events
        where session_id = new.session_id and created_at > now() - interval '1 minute') >= 60
    or (v_user is not null and (select count(*) from public.analytics_events
        where user_id = v_user and created_at > now() - interval '1 minute') >= 120)
    or (v_user is null and (select count(*) from public.analytics_events
        where user_id is null and created_at > now() - interval '1 minute') >= 600)
  then
    return null;
  end if;
  return new;
end;
$$;
create trigger analytics_guard
  before insert on public.analytics_events
  for each row execute function private.analytics_guard();

-- For a scheduled job or by hand. Nothing calls it yet, because deleting old events lowers the totals on Insights.
create or replace function private.purge_events(p_days integer default 180)
returns bigint
language sql security definer set search_path = ''
as $$
  with gone as (delete from public.analytics_events where created_at < now() - make_interval(days => greatest(p_days, 30)) returning 1)
  select count(*) from gone;
$$;

revoke all on public.analytics_events from anon, authenticated;
grant insert (user_id, session_id, event_name, properties) on public.analytics_events to anon, authenticated;
revoke all on function private.analytics_guard(), private.purge_events(integer) from public, anon, authenticated;

commit;
