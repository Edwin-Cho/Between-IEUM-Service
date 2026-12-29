\set ON_ERROR_STOP on
-- Disposable CI upgrade fixture. Run after 004 and before 005, never in a live DB.
-- Simulate historical broad default ACLs and explicitly granted columns.
grant all on public.inquiries, public.restaurant_promotions to anon, authenticated;
grant insert (id, created_at), update (id, created_at, replied_by, replied_at)
  on public.inquiries to authenticated;
grant insert (id, created_at), update (id, created_at, owner_id)
  on public.restaurant_promotions to authenticated;
grant update (role) on public.profiles to authenticated;

insert into auth.users (id, aud, role, email, raw_user_meta_data)
values ('d0050000-0000-4000-8000-000000000010', 'authenticated', 'authenticated',
        'db005-upgrade@example.test', '{"nickname":"DB005 legacy"}');

insert into public.inquiries (id, author_id, category, title, content, status,
  admin_reply, replied_by, replied_at)
values
  ('d0051000-0000-4000-8000-000000000010', 'd0050000-0000-4000-8000-000000000010',
   'BUG', 'Legacy invalid', 'Preserve this ticket.', 'ANSWERED', null,
   'd0050000-0000-4000-8000-000000000010', now()),
  ('d0051000-0000-4000-8000-000000000011', 'd0050000-0000-4000-8000-000000000010',
   'BUG', 'Legacy blank', 'Preserve this ticket too.', 'ANSWERED', chr(9),
   null, null),
  ('d0051000-0000-4000-8000-000000000012', 'd0050000-0000-4000-8000-000000000010',
   'BUG', 'Legacy good', 'A valid historical ticket.', 'ANSWERED', 'Existing reply.',
   null, null);
