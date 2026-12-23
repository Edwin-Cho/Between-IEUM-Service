-- Undo proposal 03. Deletes notices, bookmarks and read positions. Export bookmarks first.
begin;

drop trigger participants_notify on public.meeting_participants;
drop trigger meetings_notify on public.meetings;
drop function private.participants_notify();
drop function private.meetings_notify();
drop function private.notify(uuid, uuid, text, uuid, jsonb);
drop function public.get_my_activity();
drop function public.get_activity_version();
drop function public.mark_notices_read(uuid[]);
drop function public.mark_chat_read(uuid, uuid);
drop table public.notices;
drop table public.bookmarks;
drop table public.chat_reads;

commit;
