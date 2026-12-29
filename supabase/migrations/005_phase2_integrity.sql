-- 005: Phase 2 least privilege, support reply consistency, promotion privacy.
-- Existing 001..004 history is unchanged. The API still supplies the same
-- application fields; UUIDs and audit timestamps are now database-owned.

-- Do not let Supabase's broad default table grants bypass RLS (e.g. TRUNCATE)
-- or let an authenticated client set generated IDs/audit columns. The
-- service_role and table owner retain their privileged maintenance access.
revoke all on table public.inquiries, public.restaurant_promotions
  from public, anon, authenticated;

-- Table-level REVOKE alone does not remove explicit column grants.
revoke all (id, author_id, category, title, content, status, admin_reply,
  replied_by, replied_at, created_at, updated_at)
  on public.inquiries from public, anon, authenticated;
revoke all (id, owner_id, restaurant_name, menu_category, region, address,
  benefit_type, benefit_title, benefit_detail, min_participants, valid_until,
  usage_guide, contact_phone, status, created_at)
  on public.restaurant_promotions from public, anon, authenticated;

grant select on public.inquiries to authenticated;
grant insert (author_id, category, title, content, status)
  on public.inquiries to authenticated;
grant update (category, title, content, status, admin_reply)
  on public.inquiries to authenticated;

grant select on public.restaurant_promotions to anon, authenticated;
grant insert (owner_id, restaurant_name, menu_category, region, address,
  benefit_type, benefit_title, benefit_detail, min_participants, valid_until,
  usage_guide, contact_phone, status)
  on public.restaurant_promotions to authenticated;
grant update (restaurant_name, menu_category, region, address,
  benefit_type, benefit_title, benefit_detail, min_participants, valid_until,
  usage_guide, contact_phone, status)
  on public.restaurant_promotions to authenticated;
grant delete on public.restaurant_promotions to authenticated;
revoke update (role) on public.profiles from public, anon, authenticated;

-- Normalize legacy contradictory rows before adding the constraints. Keep
-- authors, titles, ticket contents, and nonblank replies. A ticket marked
-- complete without a reply needs review, not an invented reply. Do not
-- fabricate historical reply authors or timestamps for nonblank replies.
update public.inquiries
set status = case when status = 'ANSWERED' then 'IN_REVIEW' else status end,
    admin_reply = null, replied_by = null, replied_at = null
where (admin_reply is null or admin_reply !~ '[^[:space:]]')
  and (status = 'ANSWERED' or admin_reply is not null
    or replied_by is not null or replied_at is not null);

alter table public.inquiries
  add constraint inquiries_nonblank_reply_check
    check (admin_reply is null or admin_reply ~ '[^[:space:]]'),
  add constraint inquiries_answered_requires_reply_check
    check (status <> 'ANSWERED' or admin_reply is not null),
  add constraint inquiries_no_orphan_reply_audit_check
    check (admin_reply is not null or (replied_by is null and replied_at is null));

-- New/changed replies are stamped by the database. Preserve unchanged
-- timestamps rather than refreshing them on every status edit. In particular,
-- do not restore replied_by when FK ON DELETE SET NULL removes a former admin.
create or replace function public.inquiries_before_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.id is distinct from old.id
      or new.author_id is distinct from old.author_id
      or new.created_at is distinct from old.created_at then
    raise exception '문의 ID, 작성자 및 접수 시각은 변경할 수 없어요.';
  end if;
  -- A moderator may manage status/replies but must not rewrite another
  -- member's report. Members may revise only an unanswered received ticket.
  -- Privileged maintenance without an end-user JWT retains its recovery path.
  if (new.category, new.title, new.content)
      is distinct from (old.category, old.title, old.content)
      and (select auth.uid()) is not null
      and ((select auth.uid()) <> old.author_id
        or old.status <> 'RECEIVED' or old.admin_reply is not null) then
    raise exception using errcode = '42501',
      message = '접수 또는 답변된 타인의 문의 본문은 변경할 수 없어요.';
  end if;
  new.updated_at := now();
  if new.admin_reply is distinct from old.admin_reply then
    if new.admin_reply is not null and new.admin_reply ~ '[^[:space:]]' then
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

revoke execute on function public.inquiries_before_update() from public, anon, authenticated;

-- Public listings expose only current offers, including their deliberately
-- published business contact. Closed/expired offers remain visible to their
-- owner and administrators for management, not to unrelated users or guests.
-- IEUM serves Korea; expiration is a Korean calendar date, not UTC midnight.
drop policy if exists "promotions_select_all" on public.restaurant_promotions;
create policy "promotions_select_current_or_manager" on public.restaurant_promotions
  for select to anon, authenticated
  using (
    (status = 'ACTIVE' and valid_until >= (now() at time zone 'Asia/Seoul')::date)
    or ((select auth.uid()) = owner_id)
    or (select public.is_admin())
  );

-- A currently active offer cannot start/restart with an already elapsed date.
-- Updating only validity to a past date remains a supported way of expiring an
-- offer, and existing expired ACTIVE rows remain in their owner's history.
create function public.promotions_require_valid_activation()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.status = 'ACTIVE'
      and new.valid_until < (now() at time zone 'Asia/Seoul')::date then
    raise exception using errcode = '23514',
      message = '유효기간이 지난 혜택을 활성화할 수 없어요.';
  end if;
  return new;
end;
$$;

revoke execute on function public.promotions_require_valid_activation() from public, anon, authenticated;
create trigger promotions_require_valid_activation
  before insert or update of status on public.restaurant_promotions
  for each row execute function public.promotions_require_valid_activation();
