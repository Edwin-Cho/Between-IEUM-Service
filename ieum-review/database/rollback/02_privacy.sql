-- Undo proposal 02. Profiles and confirmed participants become visible to everyone again.
-- Undo proposal 05 first. Nicknames that were taken from an email address are not restored.
begin;

drop policy "participants_select_count" on public.meeting_participants;
drop policy "participants_select_involved" on public.meeting_participants;
create policy "participants_select_all" on public.meeting_participants
  for select to anon, authenticated
  using (
    status = 'CONFIRMED'
    or (select auth.uid()) = user_id
    or public.is_meeting_host(meeting_id)
  );

drop policy "profiles_select_own" on public.profiles;
create policy "profiles_select_all" on public.profiles
  for select to anon, authenticated using (true);

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to anon, authenticated;
revoke update on public.profiles from anon, authenticated;
grant update (nickname, bio, preferred_categories, preferred_area) on public.profiles to authenticated;

drop function public.get_public_profiles(uuid[]);
drop index public.messages_sender_idx;
alter table public.profiles drop constraint profiles_nickname_not_blank, drop constraint profiles_categories_check;
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, nickname)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'nickname'), ''), split_part(new.email, '@', 1), '이음러'), 30)
  );
  return new;
end;
$$;
grant execute on function public.handle_new_user() to public;

commit;
