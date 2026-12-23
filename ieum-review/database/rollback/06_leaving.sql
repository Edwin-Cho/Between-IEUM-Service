-- Undo proposal 06. Removes what people who left still shared: past meals they hosted, and their seats in past meals.
-- That is what deleting a login did before. Export those meals first if they matter.
begin;

drop function public.delete_my_account();
drop function private.forget_person() cascade; -- with its trigger on auth.users, which only Supabase's own role may drop directly
delete from public.profiles p where not exists (select 1 from auth.users u where u.id = p.id);
alter table public.profiles add constraint profiles_id_fkey foreign key (id) references auth.users (id) on delete cascade;
create or replace function private.has_left(p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$ select false $$;

commit;
