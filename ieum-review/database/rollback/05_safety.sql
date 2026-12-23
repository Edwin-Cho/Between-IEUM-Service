-- Undo proposal 05. Deletes every block and report. Export them first.
begin;

drop trigger limit_use on public.messages;
drop trigger limit_use on public.meetings;
drop trigger limit_use on public.meeting_participants;
drop function private.limit_use();
drop index private.participation_log_user_idx;
drop function public.report_problem(uuid, text, text, uuid, uuid);
drop function public.block_person(uuid);
drop table public.reports;
create or replace function private.can_meet(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select true $$;
drop function private.pair_key(uuid, uuid);
drop table public.blocks;

commit;
