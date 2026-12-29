\set ON_ERROR_STOP on
do $$
begin
  if not exists (select 1 from public.meetings
    where id='d0061000-0000-4000-8000-000000000010'
      and title='Legacy meeting'
      and location='Original user-authored location'
      and location_pin is null) then
    raise exception 'DB006 legacy: text or unknown coordinates changed';
  end if;
  raise notice 'DB006 PASS: legacy meeting preserved, no fabricated pin';
end $$;
delete from auth.users where id='d0060000-0000-4000-8000-000000000001';
