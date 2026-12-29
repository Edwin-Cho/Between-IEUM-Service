\set ON_ERROR_STOP on
-- Disposable upgrade fixture: insert a pre-map meeting before migration 006.
insert into auth.users (id, aud, role, email, raw_user_meta_data)
values ('d0060000-0000-4000-8000-000000000001','authenticated','authenticated',
  'db006-legacy@example.test','{"nickname":"DB006 legacy"}');
insert into public.meetings(id,host_id,title,menu_category,location,meet_at,max_participants)
values ('d0061000-0000-4000-8000-000000000010','d0060000-0000-4000-8000-000000000001',
  'Legacy meeting','기타','Original user-authored location',now()+interval '1 day',3);
