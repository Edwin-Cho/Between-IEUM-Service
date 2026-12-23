-- Proposal 02 · Profiles and participants are no longer visible to everyone. Run after 01.
-- Fixes audit findings 7 and 8.
-- Breaking for the team's current adapter: publish ../team-proposal.patch first. See ../README.md.
begin;

-- ---------------------------------------------------------------- Nicknames

-- Replaces the team's function. The email address is never used for a public name.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, nickname)
  values (new.id, left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'nickname'), ''), '이음러'), 30));
  return new;
end;
$$;

-- Names that were taken from an email address. This cannot be undone, on purpose.
update public.profiles p
set nickname = '이음러'
from auth.users u
where u.id = p.id
  and nullif(btrim(u.raw_user_meta_data ->> 'nickname'), '') is null
  and p.nickname = left(split_part(u.email, '@', 1), 30);

-- ---------------------------------------------------------------- Profiles

-- Existing profiles are left alone. New values may not be blank or endless.
alter table public.profiles
  add constraint profiles_nickname_not_blank check (nickname ~ '\S') not valid,
  add constraint profiles_categories_check check (pg_column_size(preferred_categories) <= 1000) not valid;

revoke all on public.profiles from anon, authenticated;
grant select, update (nickname, bio, preferred_categories, preferred_area) on public.profiles to authenticated;

drop policy "profiles_select_all" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);

create index messages_sender_idx on public.messages (sender_id, created_at);

-- Nicknames only, for people the caller has a reason to know: hosts, because their meals are public,
-- anyone who applied to the caller's own meal, and people in a meal or a chat the caller belongs to.
-- An unknown or unrelated ID simply returns nothing.
create or replace function public.get_public_profiles(p_ids uuid[])
returns table (id uuid, nickname text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if cardinality(p_ids) > 200 then
    raise exception '한 번에 200명까지 불러올 수 있어요.';
  end if;
  return query
    select p.id, p.nickname
    from public.profiles p
    where p.id = any (p_ids) and (
      p.id = auth.uid()
      or exists (select 1 from public.meetings m where m.host_id = p.id)
      or exists (
        select 1 from public.meeting_participants t
        where t.user_id = p.id
          and (public.is_meeting_host(t.meeting_id) or (t.status = 'CONFIRMED' and public.is_meeting_member(t.meeting_id)))
      )
      or exists (select 1 from public.messages x where x.sender_id = p.id and public.is_meeting_member(x.meeting_id))
    );
end;
$$;

-- ---------------------------------------------------------------- Participants

-- Visitors keep the bare count they have today: meeting and status, without a person.
-- Signed-in people see their own requests, requests to meals they host, and the confirmed people of meals they belong to.
drop policy "participants_select_all" on public.meeting_participants;
create policy "participants_select_count" on public.meeting_participants
  for select to anon using (status = 'CONFIRMED');
create policy "participants_select_involved" on public.meeting_participants
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or meeting_id in (select private.my_meetings(true))
    or (status = 'CONFIRMED' and meeting_id in (select private.my_meetings(false)))
  );

revoke all on function public.handle_new_user(), public.get_public_profiles(uuid[]) from public, anon, authenticated;
grant execute on function public.get_public_profiles(uuid[]) to anon, authenticated;

commit;
