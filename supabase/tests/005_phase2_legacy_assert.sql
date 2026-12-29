\set ON_ERROR_STOP on
-- Run after 005. Correct contradictions without deleting ticket content or
-- attributing historical replies to an invented administrator/time.
do $$
begin
  if not exists (select 1 from public.inquiries where
      id='d0051000-0000-4000-8000-000000000010'
      and status='IN_REVIEW' and admin_reply is null
      and replied_by is null and replied_at is null
      and content='Preserve this ticket.') then
    raise exception 'DB005 legacy: replyless completed ticket not repaired safely';
  end if;
  if not exists (select 1 from public.inquiries where
      id='d0051000-0000-4000-8000-000000000011'
      and status='IN_REVIEW' and admin_reply is null
      and content='Preserve this ticket too.') then
    raise exception 'DB005 legacy: whitespace-only reply not repaired safely';
  end if;
  if not exists (select 1 from public.inquiries where
      id='d0051000-0000-4000-8000-000000000012'
      and status='ANSWERED' and admin_reply='Existing reply.'
      and replied_by is null and replied_at is null) then
    raise exception 'DB005 legacy: existing reply or unknown audit history changed';
  end if;
  raise notice 'DB005 legacy: 3 repair/preservation checks passed';
end $$;
-- Cleanup only the exact disposable fixture; no production data.
delete from auth.users where id='d0050000-0000-4000-8000-000000000010';
