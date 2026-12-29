-- =====================================================================
-- IEUM Phase 2 확장 스키마 (004_phase2_expansion)
-- 대상: profiles.role, public.is_admin(), public.inquiries, public.restaurant_promotions
-- 원칙: 전 테이블 RLS 활성화 + 신규 Supabase 프로젝트용 최소 권한 GRANT (42501 방지)
-- 주의: profiles 의 role 컬럼은 authenticated UPDATE 권한에 절대 포함하지 않음
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 관리자 판별 기반 (profiles.role + public.is_admin)
-- ---------------------------------------------------------------------

alter table public.profiles
  add column if not exists role text not null default 'USER'
  check (role in ('USER', 'ADMIN'));

-- 기존 최소 권한 유지 재확인 (trust_score · role 임의 승격 차단)
revoke update on public.profiles from anon, authenticated;
grant update (nickname, bio, preferred_categories, preferred_area) on public.profiles to authenticated;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'ADMIN'
  );
$$;

revoke execute on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. 고객 소통 창구 — public.inquiries (작성자 본인 + 관리자 전용 비공개 게시판)
-- ---------------------------------------------------------------------

create table if not exists public.inquiries (
  id          uuid primary key default gen_random_uuid(),
  author_id   uuid not null references public.profiles (id) on delete cascade,
  category    text not null check (category in ('SUGGESTION', 'BUG', 'SAFETY', 'PARTNER', 'ETC')),
  title       text not null check (char_length(btrim(title)) between 2 and 80),
  content     text not null check (char_length(btrim(content)) between 10 and 2000),
  status      text not null default 'RECEIVED' check (status in ('RECEIVED', 'IN_REVIEW', 'ANSWERED')),
  admin_reply text check (admin_reply is null or char_length(btrim(admin_reply)) between 1 and 2000),
  replied_by  uuid references public.profiles (id) on delete set null,
  replied_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists inquiries_author_created_idx on public.inquiries (author_id, created_at desc);
create index if not exists inquiries_status_created_idx on public.inquiries (status, created_at desc);

create or replace function public.inquiries_before_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.author_id <> old.author_id then
    raise exception '작성자 정보는 변경할 수 없어요.';
  end if;
  new.updated_at := now();
  if new.admin_reply is distinct from old.admin_reply then
    if new.admin_reply is not null and btrim(new.admin_reply) <> '' then
      new.replied_by := (select auth.uid());
      new.replied_at := now();
    else
      new.admin_reply := null;
      new.replied_by := null;
      new.replied_at := null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists inquiries_before_update on public.inquiries;
create trigger inquiries_before_update
  before update on public.inquiries
  for each row execute function public.inquiries_before_update();

alter table public.inquiries enable row level security;

revoke all on public.inquiries from anon;
grant select, insert, update on public.inquiries to authenticated;

drop policy if exists "inquiries_select_own_or_admin" on public.inquiries;
create policy "inquiries_select_own_or_admin" on public.inquiries
  for select to authenticated
  using ((select auth.uid()) = author_id or public.is_admin());

drop policy if exists "inquiries_insert_own" on public.inquiries;
create policy "inquiries_insert_own" on public.inquiries
  for insert to authenticated
  with check (
    (select auth.uid()) = author_id
    and status = 'RECEIVED'
    and admin_reply is null
    and replied_by is null
    and replied_at is null
  );

drop policy if exists "inquiries_update_own_or_admin" on public.inquiries;
create policy "inquiries_update_own_or_admin" on public.inquiries
  for update to authenticated
  using (
    public.is_admin()
    or ((select auth.uid()) = author_id and status = 'RECEIVED' and admin_reply is null)
  )
  with check (
    public.is_admin()
    or (
      (select auth.uid()) = author_id
      and status = 'RECEIVED'
      and admin_reply is null
      and replied_by is null
      and replied_at is null
    )
  );

-- ---------------------------------------------------------------------
-- 3. 식당 홍보 — public.restaurant_promotions (점주 쿠폰 · 단체 할인)
-- ---------------------------------------------------------------------

create table if not exists public.restaurant_promotions (
  id               uuid primary key default gen_random_uuid(),
  owner_id         uuid not null references public.profiles (id) on delete cascade,
  restaurant_name  text not null check (char_length(btrim(restaurant_name)) between 1 and 60),
  menu_category    text not null check (menu_category in ('삼겹살', '닭갈비', '전골', '보쌈', '일식', '중식', '양식', '기타')),
  region           text not null check (char_length(btrim(region)) between 1 and 40),
  address          text not null check (char_length(btrim(address)) between 1 and 120),
  benefit_type     text not null check (benefit_type in ('DISCOUNT', 'FREEBIE', 'GROUP_SET')),
  benefit_title    text not null check (char_length(btrim(benefit_title)) between 2 and 80),
  benefit_detail   text not null default '' check (char_length(benefit_detail) <= 500),
  min_participants integer not null default 2 check (min_participants between 2 and 10),
  valid_until      date not null,
  usage_guide      text not null default '결제 시 IEUM 모임 채팅방 화면을 제시해 주세요.' check (char_length(usage_guide) <= 300),
  contact_phone    text check (contact_phone is null or char_length(contact_phone) <= 30),
  status           text not null default 'ACTIVE' check (status in ('ACTIVE', 'CLOSED')),
  created_at       timestamptz not null default now()
);

create index if not exists promotions_status_valid_idx on public.restaurant_promotions (status, valid_until);
create index if not exists promotions_category_idx     on public.restaurant_promotions (menu_category);
create index if not exists promotions_owner_idx        on public.restaurant_promotions (owner_id);

alter table public.restaurant_promotions enable row level security;

grant select on public.restaurant_promotions to anon, authenticated;
grant insert, update, delete on public.restaurant_promotions to authenticated;

drop policy if exists "promotions_select_all" on public.restaurant_promotions;
create policy "promotions_select_all" on public.restaurant_promotions
  for select to anon, authenticated
  using (true);

drop policy if exists "promotions_insert_own" on public.restaurant_promotions;
create policy "promotions_insert_own" on public.restaurant_promotions
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);

drop policy if exists "promotions_update_own_or_admin" on public.restaurant_promotions;
create policy "promotions_update_own_or_admin" on public.restaurant_promotions
  for update to authenticated
  using ((select auth.uid()) = owner_id or public.is_admin())
  with check ((select auth.uid()) = owner_id or public.is_admin());

drop policy if exists "promotions_delete_own_or_admin" on public.restaurant_promotions;
create policy "promotions_delete_own_or_admin" on public.restaurant_promotions
  for delete to authenticated
  using ((select auth.uid()) = owner_id or public.is_admin());
