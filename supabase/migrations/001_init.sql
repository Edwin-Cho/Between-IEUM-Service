-- =====================================================================
-- IEUM MVP 초기 스키마 (001_init)
-- 실행: Supabase 콘솔 > SQL Editor 에 전체 붙여 넣고 Run (또는 supabase db push)
-- 대상: profiles, meetings, meeting_participants, messages, analytics_events
-- 원칙: 전 테이블 RLS, 비밀 키 없이 anon 키로만 접근, 집계는 익명 RPC
-- 프론트엔드 타입: src/types/domain.ts / 어댑터: src/services/supabase/supabaseRepositories.ts
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. 테이블
-- ---------------------------------------------------------------------

create table public.profiles (
  id                   uuid primary key references auth.users (id) on delete cascade,
  nickname             text not null check (char_length(nickname) between 1 and 30),
  bio                  text not null default '' check (char_length(bio) <= 300),
  preferred_categories text[] not null default '{}',
  preferred_area       text not null default '' check (char_length(preferred_area) <= 60),
  trust_score          integer not null default 50 check (trust_score between 0 and 100),
  created_at           timestamptz not null default now()
);

create table public.meetings (
  id               uuid primary key default gen_random_uuid(),
  host_id          uuid not null references public.profiles (id) on delete cascade,
  title            text not null check (char_length(title) between 1 and 80),
  menu_category    text not null check (menu_category in ('삼겹살', '닭갈비', '전골', '보쌈', '일식', '중식', '양식', '기타')),
  location         text not null check (char_length(location) between 1 and 120),
  meet_at          timestamptz not null,
  max_participants integer not null check (max_participants between 2 and 10), -- 호스트 포함
  status           text not null default 'OPEN' check (status in ('OPEN', 'FULL', 'CLOSED')),
  description      text not null default '' check (char_length(description) <= 1000),
  estimated_cost   integer check (estimated_cost is null or estimated_cost >= 0), -- 1인 예상 비용(원), null = 미정
  created_at       timestamptz not null default now()
);

create table public.meeting_participants (
  id         uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  status     text not null default 'PENDING' check (status in ('PENDING', 'CONFIRMED', 'CANCELLED')),
  joined_at  timestamptz not null default now(),
  unique (meeting_id, user_id) -- 중복 신청 차단
);

create table public.messages (
  id         uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  sender_id  uuid not null references public.profiles (id) on delete cascade,
  content    text not null check (char_length(content) between 1 and 1000),
  created_at timestamptz not null default now()
);

create table public.analytics_events (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references public.profiles (id) on delete set null, -- 비로그인 허용
  session_id text not null check (char_length(session_id) between 1 and 100),
  event_name text not null check (event_name in (
    'page_view', 'filter_applied', 'meeting_viewed', 'meeting_created',
    'join_requested', 'join_cancelled', 'chat_message_sent'
  )),
  properties jsonb not null default '{}'::jsonb
    check (jsonb_typeof(properties) = 'object' and pg_column_size(properties) <= 4096),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. 인덱스
-- ---------------------------------------------------------------------

create index meetings_meet_at_idx           on public.meetings (meet_at);
create index meetings_status_meet_at_idx    on public.meetings (status, meet_at);
create index meetings_menu_category_idx     on public.meetings (menu_category);
create index meetings_host_id_idx           on public.meetings (host_id);
create index participants_user_id_idx       on public.meeting_participants (user_id);
create index participants_meeting_status_idx on public.meeting_participants (meeting_id, status);
create index messages_meeting_created_idx   on public.messages (meeting_id, created_at);
create index events_name_created_idx        on public.analytics_events (event_name, created_at);
create index events_session_id_idx          on public.analytics_events (session_id);

-- ---------------------------------------------------------------------
-- 3. 권한 확인 함수 (RLS 정책 안에서 재귀 없이 쓰기 위해 security definer)
-- ---------------------------------------------------------------------

create or replace function public.is_meeting_host(p_meeting_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.meetings m
    where m.id = p_meeting_id and m.host_id = (select auth.uid())
  );
$$;

-- 호스트 또는 CONFIRMED 참여자
create or replace function public.is_meeting_member(p_meeting_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select public.is_meeting_host(p_meeting_id) or exists (
    select 1 from public.meeting_participants p
    where p.meeting_id = p_meeting_id
      and p.user_id = (select auth.uid())
      and p.status = 'CONFIRMED'
  );
$$;

-- ---------------------------------------------------------------------
-- 4. 트리거
-- ---------------------------------------------------------------------

-- 4-1. 회원가입 시 profiles 자동 생성 (signUp options.data.nickname 사용)
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, nickname)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'nickname'), ''), split_part(new.email, '@', 1), '이음러'), 30)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4-2. 모임 상태 계산: 확정 인원 + 호스트 1명이 정원에 닿으면 FULL (CLOSED 는 유지)
create or replace function public.meetings_compute_status()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_confirmed integer;
begin
  if tg_op = 'UPDATE' and new.host_id <> old.host_id then
    raise exception '모임 호스트는 바꿀 수 없어요.';
  end if;
  if new.status <> 'CLOSED' then
    select count(*) into v_confirmed
    from public.meeting_participants
    where meeting_id = new.id and status = 'CONFIRMED';
    new.status := case when v_confirmed + 1 >= new.max_participants then 'FULL' else 'OPEN' end;
  end if;
  return new;
end;
$$;

create trigger meetings_compute_status
  before insert or update on public.meetings
  for each row execute function public.meetings_compute_status();

-- 4-3. 참여 신청 규칙 (사용자 요청일 때만 — SQL Editor/관리 작업은 auth.uid() 가 없어 통과)
create or replace function public.participants_enforce_rules()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_meeting   public.meetings%rowtype;
  v_confirmed integer;
begin
  if tg_op = 'UPDATE' and (new.meeting_id <> old.meeting_id or new.user_id <> old.user_id) then
    raise exception '신청 대상은 바꿀 수 없어요.';
  end if;
  if (select auth.uid()) is null then
    return new;
  end if;

  select * into v_meeting from public.meetings where id = new.meeting_id;

  -- 새로 신청(또는 재신청)할 때
  if new.status = 'PENDING' and (tg_op = 'INSERT' or old.status <> 'PENDING') then
    if v_meeting.host_id = new.user_id then
      raise exception '내가 만든 모임에는 신청할 수 없어요.';
    end if;
    if v_meeting.meet_at <= now() then
      raise exception '이미 지난 모임에는 신청할 수 없어요.';
    end if;
    if v_meeting.status <> 'OPEN' then
      raise exception '모집이 마감된 모임이에요.';
    end if;
  end if;

  -- 취소할 때: 이미 지난 모임은 취소 불가
  if tg_op = 'UPDATE' and new.status = 'CANCELLED' and old.status <> 'CANCELLED' then
    if v_meeting.meet_at <= now() then
      raise exception '이미 지난 모임은 참여를 취소할 수 없어요.';
    end if;
  end if;

  -- 확정할 때: 호스트만, 정원 이내
  if new.status = 'CONFIRMED' and (tg_op = 'INSERT' or old.status <> 'CONFIRMED') then
    if v_meeting.host_id <> (select auth.uid()) then
      raise exception '모임 호스트만 신청을 승인할 수 있어요.';
    end if;
    select count(*) into v_confirmed
    from public.meeting_participants
    where meeting_id = new.meeting_id and status = 'CONFIRMED';
    if v_confirmed + 1 >= v_meeting.max_participants then
      raise exception '정원이 가득 찼어요.';
    end if;
  end if;

  return new;
end;
$$;

create trigger participants_enforce_rules
  before insert or update on public.meeting_participants
  for each row execute function public.participants_enforce_rules();

-- 4-4. 신청 상태가 바뀌면 모임 상태 다시 계산 (4-2 트리거가 실제 계산)
create or replace function public.participants_sync_meeting()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.meetings
  set status = status
  where id = coalesce(new.meeting_id, old.meeting_id) and status <> 'CLOSED';
  return null;
end;
$$;

create trigger participants_sync_meeting
  after insert or update or delete on public.meeting_participants
  for each row execute function public.participants_sync_meeting();

-- ---------------------------------------------------------------------
-- 5. RLS (Row Level Security) — 전 테이블 활성화
-- ---------------------------------------------------------------------

alter table public.profiles             enable row level security;
alter table public.meetings             enable row level security;
alter table public.meeting_participants enable row level security;
alter table public.messages             enable row level security;
alter table public.analytics_events     enable row level security;

-- profiles: 누구나 조회, 본인만 수정 (trust_score 는 수정 불가 — 아래 컬럼 권한)
create policy "profiles_select_all" on public.profiles
  for select to anon, authenticated using (true);
create policy "profiles_update_own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- 최소 권한 GRANT (신규 Supabase 프로젝트는 테이블 권한이 자동 부여되지 않음)
grant usage on schema public to anon, authenticated;
grant select on public.profiles to anon, authenticated;
revoke update on public.profiles from anon, authenticated;
grant update (nickname, bio, preferred_categories, preferred_area) on public.profiles to authenticated;

grant select on public.meetings to anon, authenticated;
grant insert, update, delete on public.meetings to authenticated;

-- meeting_participants: 비로그인(anon)은 인원 집계용 (meeting_id, status)만 조회 가능 (user_id 비공개)
revoke all on public.meeting_participants from anon;
grant select (meeting_id, status) on public.meeting_participants to anon;
grant select, insert, update on public.meeting_participants to authenticated;

grant select, insert on public.messages to authenticated;
grant insert on public.analytics_events to anon, authenticated;

-- meetings: 누구나 조회, 로그인 사용자 생성, 호스트만 수정·삭제
create policy "meetings_select_all" on public.meetings
  for select to anon, authenticated using (true);
create policy "meetings_insert_own" on public.meetings
  for insert to authenticated with check ((select auth.uid()) = host_id);
create policy "meetings_update_host" on public.meetings
  for update to authenticated
  using ((select auth.uid()) = host_id) with check ((select auth.uid()) = host_id);
create policy "meetings_delete_host" on public.meetings
  for delete to authenticated using ((select auth.uid()) = host_id);

-- meeting_participants: 비로그인은 확정 인원 집계만(컬럼 GRANT로 user_id 차단), 로그인은 본인·호스트·확정 인원 조회
create policy "participants_select_all" on public.meeting_participants
  for select to anon, authenticated
  using (
    status = 'CONFIRMED'
    or (select auth.uid()) = user_id
    or public.is_meeting_host(meeting_id)
  );
create policy "participants_insert_own" on public.meeting_participants
  for insert to authenticated
  with check ((select auth.uid()) = user_id and status = 'PENDING');
create policy "participants_update_own_or_host" on public.meeting_participants
  for update to authenticated
  using ((select auth.uid()) = user_id or public.is_meeting_host(meeting_id))
  with check (
    ((select auth.uid()) = user_id and status in ('PENDING', 'CANCELLED'))
    or public.is_meeting_host(meeting_id)
  );

-- messages: 호스트 또는 CONFIRMED 참여자만 조회·작성
create policy "messages_select_members" on public.messages
  for select to authenticated using (public.is_meeting_member(meeting_id));
create policy "messages_insert_members" on public.messages
  for insert to authenticated
  with check ((select auth.uid()) = sender_id and public.is_meeting_member(meeting_id));

-- analytics_events: 기록만 허용(이벤트명은 CHECK 화이트리스트), 원본 조회 불가 — 집계는 RPC
create policy "events_insert_any" on public.analytics_events
  for insert to anon, authenticated
  with check (user_id is null or user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- 6. Realtime — 채팅 메시지 실시간 구독 (RLS 가 그대로 적용됨)
-- ---------------------------------------------------------------------

alter publication supabase_realtime add table public.messages;

-- ---------------------------------------------------------------------
-- 7. 익명 집계 RPC — /insights 대시보드용 (개인 식별 정보 없이 숫자만 반환)
--    반환 형태 = src/types/domain.ts AnalyticsSummary
-- ---------------------------------------------------------------------

create or replace function public.get_analytics_summary()
returns json
language sql stable security definer set search_path = ''
as $$
  select json_build_object(
    'eventCounts', (
      select json_object_agg(n.name, coalesce(e.cnt, 0))
      from unnest(array[
        'page_view', 'filter_applied', 'meeting_viewed', 'meeting_created',
        'join_requested', 'join_cancelled', 'chat_message_sent'
      ]) as n(name)
      left join (
        select event_name, count(*) as cnt from public.analytics_events group by event_name
      ) e on e.event_name = n.name
    ),
    'totalMeetings', (select count(*) from public.meetings),
    'activeJoinRequests', (select count(*) from public.meeting_participants where status <> 'CANCELLED'),
    'categoryStats', coalesce((
      select json_agg(
        json_build_object('menuCategory', m.menu_category, 'meetingCount', m.cnt, 'joinCount', coalesce(j.cnt, 0))
        order by m.cnt desc
      )
      from (select menu_category, count(*) as cnt from public.meetings group by menu_category) m
      left join (
        select mt.menu_category, count(*) as cnt
        from public.meeting_participants p
        join public.meetings mt on mt.id = p.meeting_id
        where p.status <> 'CANCELLED'
        group by mt.menu_category
      ) j on j.menu_category = m.menu_category
    ), '[]'::json),
    -- CONFIRMED 참여가 1건 이상인 고유 모임 수와, 그중 채팅이 발생한 고유 모임 수
    'confirmedMatches', (
      select count(distinct meeting_id) from public.meeting_participants where status = 'CONFIRMED'
    ),
    'chattedConfirmedMatches', (
      select count(distinct p.meeting_id)
      from public.meeting_participants p
      where p.status = 'CONFIRMED'
        and exists (
          select 1 from public.analytics_events e
          where e.event_name = 'chat_message_sent'
            and e.properties ->> 'meetingId' = p.meeting_id::text
        )
    )
  );
$$;

revoke execute on function public.get_analytics_summary() from public;
grant execute on function public.get_analytics_summary() to anon, authenticated;
