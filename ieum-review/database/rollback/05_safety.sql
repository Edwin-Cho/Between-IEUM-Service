-- Undo proposal 05. Deletes every block and report. Export them first.
begin;

drop function public.report_problem(uuid, text, text, uuid, uuid);
drop function public.block_person(uuid);
drop table public.reports;
create or replace function private.can_meet(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select true $$;
drop table public.blocks;

commit;
