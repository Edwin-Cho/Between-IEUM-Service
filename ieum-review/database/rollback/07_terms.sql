-- Undo proposal 07. Deletes the record of who agreed to which terms, and all questions with their answers. Export both first. Old records are kept from now on.
begin;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'ieum-old-records'; -- pg_cron itself stays
  end if;
end;
$$;
drop function private.purge_old_records();
drop trigger close_report on public.reports;
drop function private.close_report();
drop function public.get_inquiries(uuid[]);
drop function public.send_inquiry(text, text);
drop table public.inquiries;
drop function private.answer_inquiry();
drop function public.agree_to_terms(date);
drop table public.agreements;

commit;
