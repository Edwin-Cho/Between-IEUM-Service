-- Undo proposal 01. Undo 02 to 06 first. Deletes cancellation reasons and the request history. Export them first.
-- Cancelled meetings stay CLOSED. The team's original functions and access rules come back exactly as they were.
begin;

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
  if new.status <> 'CLOSED' then
    select count(*) into v_confirmed
    from public.meeting_participants
    where meeting_id = new.id and status = 'CONFIRMED';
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
begin
  if tg_op = 'UPDATE' and (new.meeting_id <> old.meeting_id or new.user_id <> old.user_id) then
    raise exception '신청 대상은 바꿀 수 없어요.';
  end if;
  if (select auth.uid()) is null then
    return new;
  end if;

  select * into v_meeting from public.meetings where id = new.meeting_id;

  -- 새로 신청(또는 재신청)할 때
  if new.status = 'PENDING' and (tg_op = 'INSERT' or old.status <> 'PENDING') then
    if v_meeting.host_id = new.user_id then
      raise exception '내가 만든 모임에는 신청할 수 없어요.';
    end if;
    if v_meeting.meet_at <= now() then
      raise exception '이미 지난 모임에는 신청할 수 없어요.';
    end if;
    if v_meeting.status <> 'OPEN' then
      raise exception '모집이 마감된 모임이에요.';
    end if;
  end if;

  -- 취소할 때: 이미 지난 모임은 취소 불가
  if tg_op = 'UPDATE' and new.status = 'CANCELLED' and old.status <> 'CANCELLED' then
    if v_meeting.meet_at <= now() then
      raise exception '이미 지난 모임은 참여를 취소할 수 없어요.';
    end if;
  end if;

  -- 확정할 때: 호스트만, 정원 이내
  if new.status = 'CONFIRMED' and (tg_op = 'INSERT' or old.status <> 'CONFIRMED') then
    if v_meeting.host_id <> (select auth.uid()) then
      raise exception '모임 호스트만 신청을 승인할 수 있어요.';
    end if;
    select count(*) into v_confirmed
    from public.meeting_participants
    where meeting_id = new.meeting_id and status = 'CONFIRMED';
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
  where id = coalesce(new.meeting_id, old.meeting_id) and status <> 'CLOSED';
  return null;
end;
$$;

drop function public.cancel_meeting(uuid, text);

drop policy "messages_select_members" on public.messages;
create policy "messages_select_members" on public.messages
  for select to authenticated using (public.is_meeting_member(meeting_id));
drop policy "messages_insert_members" on public.messages;
create policy "messages_insert_members" on public.messages
  for insert to authenticated
  with check ((select auth.uid()) = sender_id and public.is_meeting_member(meeting_id));
create policy "meetings_delete_host" on public.meetings
  for delete to authenticated using ((select auth.uid()) = host_id);

drop table public.meeting_cancellations;
drop table private.participation_log;
drop function private.can_meet(uuid, uuid);
drop function private.my_meetings(boolean);
drop function private.has_left(uuid);
drop schema private; -- fails if anything else was added to it, on purpose

alter table public.messages drop constraint messages_not_blank;
alter table public.meeting_participants drop column ended, drop column updated_at;
alter table public.meetings drop column cancelled_at, drop column confirmed_count;

revoke all on public.meetings, public.meeting_participants, public.messages from anon, authenticated;
grant select on public.meetings to anon, authenticated;
grant insert, update, delete on public.meetings to authenticated;
revoke all on public.meeting_participants from anon;
grant select (meeting_id, status) on public.meeting_participants to anon;
grant select, insert, update on public.meeting_participants to authenticated;
grant select, insert on public.messages to authenticated;

grant execute on function public.is_meeting_host(uuid), public.is_meeting_member(uuid), public.meetings_compute_status(),
  public.participants_enforce_rules(), public.participants_sync_meeting() to public;

commit;
