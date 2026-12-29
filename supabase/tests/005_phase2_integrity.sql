\set ON_ERROR_STOP on
-- DB005: actual role/RLS contracts; use ONLY disposable local database.
-- All fixtures and JWT claim changes in this script are rolled back.
begin;

create function pg_temp.assert_true(ok boolean, description text)
returns void language plpgsql as $$
begin
  if ok is distinct from true then
    raise exception 'DB005 FAIL: %', description;
  end if;
  raise notice 'DB005 PASS: %', description;
end;
$$;

create function pg_temp.assert_sqlstate(statement text, wanted text, description text)
returns void language plpgsql as $$
declare actual text;
begin
  begin
    execute statement;
  exception when others then
    get stacked diagnostics actual = returned_sqlstate;
    if actual <> wanted then
      raise exception 'DB005 FAIL: %; expected %, got % (%)', description, wanted, actual, sqlerrm;
    end if;
    raise notice 'DB005 PASS: % (SQLSTATE %)', description, actual;
    return;
  end;
  raise exception 'DB005 FAIL: %; statement unexpectedly succeeded', description;
end;
$$;

insert into auth.users (id, aud, role, email, raw_user_meta_data)
values
  ('d0050000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'db005-owner@example.test', '{"nickname":"DB005 owner"}'),
  ('d0050000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'db005-peer@example.test', '{"nickname":"DB005 peer"}'),
  ('d0050000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'db005-admin@example.test', '{"nickname":"DB005 admin"}');
update public.profiles set role='ADMIN' where id='d0050000-0000-4000-8000-000000000003';

-- Anonymous users, including sessions with a non-Korean session timezone.
set local timezone = 'Pacific/Honolulu';
set local role anon;
select set_config('request.jwt.claim.sub','',true), set_config('request.jwt.claims','',true);
select pg_temp.assert_true(not public.is_admin(), 'anonymous is not admin');
select pg_temp.assert_sqlstate('select id from public.inquiries', '42501', 'anonymous cannot read inquiries');
select pg_temp.assert_sqlstate(
  $$insert into public.inquiries(author_id,category,title,content,status)
    values ('d0050000-0000-4000-8000-000000000001','BUG','No access','Anonymous ticket','RECEIVED')$$,
  '42501', 'anonymous cannot create inquiries');
select pg_temp.assert_sqlstate(
  'truncate public.restaurant_promotions', '42501', 'anonymous cannot truncate promotion table');

-- Owner's ordinary API payload still succeeds, including default audit fields.
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','d0050000-0000-4000-8000-000000000001',true);
select pg_temp.assert_true(not public.is_admin(), 'owner is not admin');
select pg_temp.assert_sqlstate(
  $$update public.profiles set role='ADMIN' where id='d0050000-0000-4000-8000-000000000001'$$,
  '42501', 'member cannot grant themselves admin');
select pg_temp.assert_sqlstate(
  $$insert into public.inquiries(author_id,category,title,content,status)
    values ('d0050000-0000-4000-8000-000000000002','BUG','Wrong user','Forged author','RECEIVED')$$,
  '42501', 'member cannot create inquiry as other member');
select pg_temp.assert_sqlstate(
  $$insert into public.inquiries(id,author_id,category,title,content,status)
    values ('d0051000-0000-4000-8000-000000000001','d0050000-0000-4000-8000-000000000001','BUG','Custom ID','Forged ID fixture','RECEIVED')$$,
  '42501', 'client cannot specify inquiry UUID');
select pg_temp.assert_sqlstate(
  $$insert into public.inquiries(author_id,category,title,content,status,created_at)
    values ('d0050000-0000-4000-8000-000000000001','BUG','Custom time','Forged time fixture','RECEIVED','2000-01-01')$$,
  '42501', 'client cannot backdate inquiry');
with t as (
  insert into public.inquiries(author_id,category,title,content,status)
  values ('d0050000-0000-4000-8000-000000000001','BUG','New ticket','Private inquiry fixture','RECEIVED')
  returning *
)
select set_config('ieum_test.ticket_id',id::text,true),
  pg_temp.assert_true(id is not null and created_at=now() and updated_at=now(), 'server generates inquiry ID and timestamps')
from t;
with t as (
  update public.inquiries set title='Corrected title'
  where id=current_setting('ieum_test.ticket_id')::uuid returning *
)
select pg_temp.assert_true(count(*)=1 and bool_and(title='Corrected title'), 'owner can edit received ticket') from t;
select pg_temp.assert_sqlstate(
  $$update public.inquiries set status='ANSWERED',admin_reply='Forged staff reply'
    where id=current_setting('ieum_test.ticket_id')::uuid$$,
  '42501', 'owner cannot self-reply');
select pg_temp.assert_sqlstate(
  $$update public.inquiries set created_at='2000-01-01'
    where id=current_setting('ieum_test.ticket_id')::uuid$$,
  '42501', 'owner cannot change inquiry audit time');
select pg_temp.assert_sqlstate(
  $$update public.inquiries set id=gen_random_uuid()
    where id=current_setting('ieum_test.ticket_id')::uuid$$,
  '42501', 'owner cannot change inquiry ID');
select pg_temp.assert_sqlstate(
  $$update public.inquiries set replied_at=now()
    where id=current_setting('ieum_test.ticket_id')::uuid$$,
  '42501', 'owner cannot change reply audit timestamp');

-- Promotion writes retain existing owner contract; server-generated ID/time.
select pg_temp.assert_sqlstate(
  $$insert into public.restaurant_promotions(id,owner_id,restaurant_name,menu_category,region,address,benefit_type,benefit_title,valid_until)
    values ('d0052000-0000-4000-8000-000000000001','d0050000-0000-4000-8000-000000000001','Forged','기타','Test','Test road','DISCOUNT','Test benefit',(now() at time zone 'Asia/Seoul')::date)$$,
  '42501', 'client cannot specify promotion UUID');
select pg_temp.assert_sqlstate(
  $$insert into public.restaurant_promotions(owner_id,restaurant_name,menu_category,region,address,benefit_type,benefit_title,valid_until,status)
    values ('d0050000-0000-4000-8000-000000000001','Expired create','기타','Test','Test road','DISCOUNT','Expired fixture',
      (now() at time zone 'Asia/Seoul')::date-1,'ACTIVE')$$,
  '23514', 'new ACTIVE promotion cannot start expired');
with inserted as (
  insert into public.restaurant_promotions(owner_id,restaurant_name,menu_category,region,address,benefit_type,
    benefit_title,benefit_detail,min_participants,valid_until,usage_guide,contact_phone,status)
  values ('d0050000-0000-4000-8000-000000000001','DB005 active','기타','Test','Test road','DISCOUNT',
    'Active benefit','Test details',2,(now() at time zone 'Asia/Seoul')::date,'Test guide','010-0000-0000','ACTIVE')
  returning *
)
select set_config('ieum_test.promo_id',id::text,true),
  pg_temp.assert_true(id is not null and created_at=now(), 'server generates promotion UUID and creation time')
from inserted;
insert into public.restaurant_promotions(owner_id,restaurant_name,menu_category,region,address,benefit_type,
  benefit_title,valid_until,contact_phone,status)
values
  ('d0050000-0000-4000-8000-000000000001','DB005 expired','기타','Test','Test road','DISCOUNT','Expired benefit',
   (now() at time zone 'Asia/Seoul')::date+1,'010-0000-0001','ACTIVE'),
  ('d0050000-0000-4000-8000-000000000001','DB005 closed','기타','Test','Test road','DISCOUNT','Closed benefit',
   (now() at time zone 'Asia/Seoul')::date+1,'010-0000-0002','CLOSED');
-- Expiring an already-valid offer by editing the date is supported.
with t as (
  update public.restaurant_promotions
  set valid_until=(now() at time zone 'Asia/Seoul')::date-1
  where restaurant_name='DB005 expired' returning *
)
select pg_temp.assert_true(count(*)=1 and bool_and(status='ACTIVE'
  and valid_until < (now() at time zone 'Asia/Seoul')::date),
  'owner can expire a current promotion by adjusting validity date') from t;
select pg_temp.assert_sqlstate(
  $$update public.restaurant_promotions set status='ACTIVE'
    where restaurant_name='DB005 expired'$$,
  '23514', 'explicit ACTIVE update cannot reactivate expired stored ACTIVE offer');
savepoint expired_reopen;
update public.restaurant_promotions set status='CLOSED' where restaurant_name='DB005 expired';
select pg_temp.assert_sqlstate(
  $$update public.restaurant_promotions set status='ACTIVE'
    where restaurant_name='DB005 expired'$$,
  '23514', 'owner cannot reopen expired CLOSED offer');
rollback to savepoint expired_reopen;
release savepoint expired_reopen;
select pg_temp.assert_true((select count(*)=3 from public.restaurant_promotions
  where owner_id='d0050000-0000-4000-8000-000000000001'), 'owner sees current and past promotion history');
select pg_temp.assert_sqlstate(
  $$update public.restaurant_promotions set owner_id='d0050000-0000-4000-8000-000000000002'
    where id=current_setting('ieum_test.promo_id')::uuid$$,
  '42501', 'owner cannot transfer ownership via direct update');
select pg_temp.assert_sqlstate(
  $$update public.restaurant_promotions set id=gen_random_uuid()
    where id=current_setting('ieum_test.promo_id')::uuid$$,
  '42501', 'owner cannot change promotion ID');
select pg_temp.assert_sqlstate(
  $$update public.restaurant_promotions set created_at='2000-01-01'
    where id=current_setting('ieum_test.promo_id')::uuid$$,
  '42501', 'owner cannot backdate promotion');
with t as (
  update public.restaurant_promotions set benefit_detail='Edited details'
  where id=current_setting('ieum_test.promo_id')::uuid returning *
)
select pg_temp.assert_true(count(*)=1 and bool_and(benefit_detail='Edited details'), 'owner can edit offer') from t;

-- An unrelated member cannot see or mutate the private ticket or past offers.
select set_config('request.jwt.claim.sub','d0050000-0000-4000-8000-000000000002',true);
select pg_temp.assert_true((select count(*)=0 from public.inquiries
  where id=current_setting('ieum_test.ticket_id')::uuid), 'unrelated member cannot read ticket');
with t as (
  update public.inquiries set title='Peer edit'
  where id=current_setting('ieum_test.ticket_id')::uuid returning id
)
select pg_temp.assert_true(count(*)=0,'unrelated member cannot update ticket') from t;
select pg_temp.assert_true((select count(*)=1 and bool_and(restaurant_name='DB005 active')
  from public.restaurant_promotions where owner_id='d0050000-0000-4000-8000-000000000001'),
  'peer sees current public offer only');
with t as (
  update public.restaurant_promotions set benefit_title='Peer edit'
  where id=current_setting('ieum_test.promo_id')::uuid returning id
)
select pg_temp.assert_true(count(*)=0,'unrelated member cannot update promotion') from t;
with t as (
  delete from public.restaurant_promotions where id=current_setting('ieum_test.promo_id')::uuid returning id
)
select pg_temp.assert_true(count(*)=0,'unrelated member cannot delete promotion') from t;

-- Administrative read/reply still works but does not waive audit constraints.
select set_config('request.jwt.claim.sub','d0050000-0000-4000-8000-000000000003',true);
select pg_temp.assert_true(public.is_admin(), 'fixture admin is recognized');
select pg_temp.assert_sqlstate(
  $$update public.inquiries set content='Moderator altered report'
    where id=current_setting('ieum_test.ticket_id')::uuid$$,
  '42501', 'administrator cannot rewrite another member''s report');
select pg_temp.assert_true((select count(*)=1 from public.inquiries
  where id=current_setting('ieum_test.ticket_id')::uuid), 'admin sees private ticket for review');
select pg_temp.assert_sqlstate(
  $$update public.inquiries set status='ANSWERED',admin_reply=null
    where id=current_setting('ieum_test.ticket_id')::uuid$$,
  '23514', 'admin cannot mark complete without reply');
select pg_temp.assert_sqlstate(
  $$update public.inquiries set status='ANSWERED',admin_reply=chr(9)||chr(10)
    where id=current_setting('ieum_test.ticket_id')::uuid$$,
  '23514', 'administrator whitespace-only answer is rejected');
with t as (
  update public.inquiries set status='ANSWERED',admin_reply='Reviewed by staff.'
  where id=current_setting('ieum_test.ticket_id')::uuid returning *
)
select pg_temp.assert_true(count(*)=1 and bool_and(status='ANSWERED'
  and admin_reply='Reviewed by staff.'
  and replied_by='d0050000-0000-4000-8000-000000000003'
  and replied_at=now() and updated_at=now()), 'administrator answers with server-stamped audit fields') from t;
select pg_temp.assert_sqlstate(
  $$update public.inquiries set replied_by='d0050000-0000-4000-8000-000000000002'
    where id=current_setting('ieum_test.ticket_id')::uuid$$,
  '42501', 'administrator cannot spoof reply author');
select pg_temp.assert_true((select count(*)=3 from public.restaurant_promotions
  where owner_id='d0050000-0000-4000-8000-000000000001'), 'admin sees closed and expired history');
with t as (
  update public.restaurant_promotions set status='CLOSED'
  where id=current_setting('ieum_test.promo_id')::uuid returning *
)
select pg_temp.assert_true(count(*)=1 and bool_and(status='CLOSED'), 'administrator can close an offer') from t;

-- The author sees the answer but cannot alter the now-complete ticket.
select set_config('request.jwt.claim.sub','d0050000-0000-4000-8000-000000000001',true);
select pg_temp.assert_true((select count(*)=1 from public.inquiries
  where id=current_setting('ieum_test.ticket_id')::uuid and admin_reply='Reviewed by staff.'), 'owner sees reply');
with t as (
  update public.inquiries set content='Edited completed ticket'
  where id=current_setting('ieum_test.ticket_id')::uuid returning id
)
select pg_temp.assert_true(count(*)=0, 'owner cannot edit completed ticket') from t;
with t as (
  update public.restaurant_promotions set status='ACTIVE'
  where id=current_setting('ieum_test.promo_id')::uuid returning id
)
select pg_temp.assert_true(count(*)=1, 'owner can reopen current offer') from t;

-- By Korean-calendar date, today's offer is public; past/closed PII is not.
reset role;
set local role anon;
select set_config('request.jwt.claim.sub','',true), set_config('request.jwt.claims','',true);
select pg_temp.assert_true((select count(*)=1 and bool_and(contact_phone='010-0000-0000')
  from public.restaurant_promotions where owner_id='d0050000-0000-4000-8000-000000000001'),
  'guest sees only current offer and its published business contact, not past contacts');

reset role;
-- Foreign key deletion of a reply administrator is allowed; the existing
-- reply and timestamp survive, the actor becomes null rather than fabricated.
delete from auth.users where id='d0050000-0000-4000-8000-000000000003';
select pg_temp.assert_true((select count(*)=1 from public.inquiries
  where id=current_setting('ieum_test.ticket_id')::uuid and status='ANSWERED'
    and admin_reply='Reviewed by staff.' and replied_by is null and replied_at=now()),
  'deleting a past administrator preserves reply with null FK');

rollback;
