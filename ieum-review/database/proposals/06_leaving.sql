-- Proposal 06 · Leaving IEUM. Run after 01 to 05.
-- Deleting a login used to remove the person's meals without a word to the guests, and their past meals from everyone's history.
-- A trigger does the work, so it does not matter who deletes the login. The team's app is unaffected.
begin;

-- What other people still need stays under a new number without a login. It leads back to nobody.
alter table public.profiles drop constraint profiles_id_fkey;

-- Used by the rules in proposal 01, which otherwise let nobody hand over a meal or a request.
create or replace function private.has_left(p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select not exists (select 1 from auth.users where id = p_user) $$;

-- Runs before the login is removed, in the same transaction. If anything fails, the account is still there.
-- Everything that is not moved on purpose is deleted with the profile: messages, bookmarks, notices, blocks, read positions.
create or replace function private.forget_person()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_past uuid := gen_random_uuid();
  v_now  timestamptz := clock_timestamp();
begin
  if not exists (select 1 from public.profiles where id = old.id) then
    return old;
  end if;
  -- One at a time with applying, approving and cancelling. A change of a request also holds its own row first and the meal second.
  -- The other way round, the two would wait for each other.
  perform 1 from public.meeting_participants
  where user_id = old.id or meeting_id in (select id from public.meetings where host_id = old.id)
  order by id for update;
  perform 1 from public.meetings
  where host_id = old.id or id in (select meeting_id from public.meeting_participants where user_id = old.id)
  order by id for update;

  -- Meals to come: guests hear that theirs is cancelled, and hosts that a seat is free again.
  insert into public.meeting_cancellations (meeting_id, reason)
  select m.id, '호스트가 이음을 떠났어요.' from public.meetings m
  where m.host_id = old.id and m.status <> 'CLOSED' and m.meet_at > v_now
    and exists (select 1 from public.meeting_participants p where p.meeting_id = m.id and p.status <> 'CANCELLED');
  update public.meetings m set status = 'CLOSED', cancelled_at = now()
  where m.host_id = old.id and m.status <> 'CLOSED' and exists (select 1 from public.meeting_cancellations c where c.meeting_id = m.id);
  delete from public.meeting_participants where user_id = old.id and status = 'PENDING';
  update public.meeting_participants p set status = 'CANCELLED', ended = 'withdrawn'
  from public.meetings m
  where m.id = p.meeting_id and p.user_id = old.id and p.status = 'CONFIRMED' and m.status <> 'CLOSED' and m.meet_at > v_now;

  -- Shared history. A meal that nobody else joined goes too.
  insert into public.profiles (id, nickname) values (v_past, '탈퇴한 이웃');
  update public.meetings m set host_id = v_past, description = ''
  where m.host_id = old.id and exists (select 1 from public.meeting_participants p where p.meeting_id = m.id and p.status <> 'CANCELLED');
  update public.meeting_participants set user_id = v_past where user_id = old.id;
  update public.notices set actor_id = v_past where actor_id = old.id;
  update public.reports set subject_id = v_past where subject_id = old.id;

  delete from public.profiles where id = old.id;
  -- Nothing was shared, so nothing has to stay.
  delete from public.profiles where id = v_past
    and not exists (select 1 from public.meetings where host_id = v_past)
    and not exists (select 1 from public.meeting_participants where user_id = v_past)
    and not exists (select 1 from public.notices where actor_id = v_past)
    and not exists (select 1 from public.reports where subject_id = v_past);
  return old;
end;
$$;
create trigger on_auth_user_deleted
  before delete on auth.users
  for each row execute function private.forget_person();

-- An open phone on a table is not enough: the person must have logged in within the last five minutes.
create or replace function public.delete_my_account()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]')) a
    where a ->> 'method' <> 'token_refresh' and to_timestamp((a ->> 'timestamp')::bigint) > now() - interval '5 minutes'
  ) then
    raise exception '비밀번호를 다시 입력해 주세요.';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function private.has_left(uuid), private.forget_person(), public.delete_my_account() from public, anon, authenticated;
grant execute on function public.delete_my_account() to authenticated;

commit;
