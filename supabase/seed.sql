-- =====================================================================
-- IEUM 데모 시드 데이터 — 001_init.sql 실행 후 SQL Editor 에서 실행
-- 여러 번 실행해도 중복되지 않습니다 (on conflict do nothing).
--
-- * 호스트 4명은 로그인할 수 없는 시연용 계정입니다 (비밀번호 없음).
-- * 직접 체험할 계정은 Supabase 콘솔 > Authentication > Users > Add user 로 만드세요.
--   (회원가입 트리거가 profiles 를 자동으로 만듭니다)
-- * 모임 일시는 실행 시점 기준 한국 시간으로 계산됩니다.
-- =====================================================================

-- 1. 시연용 호스트 (auth.users → handle_new_user 트리거가 profiles 생성)
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change
)
values
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-4111-8111-000000000001', 'authenticated', 'authenticated',
   'jiwoo@seed.ieum.app', '', now(), '{"provider":"email","providers":["email"]}', '{"nickname":"지우"}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-4111-8111-000000000002', 'authenticated', 'authenticated',
   'minho@seed.ieum.app', '', now(), '{"provider":"email","providers":["email"]}', '{"nickname":"민호"}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-4111-8111-000000000003', 'authenticated', 'authenticated',
   'seoyeon@seed.ieum.app', '', now(), '{"provider":"email","providers":["email"]}', '{"nickname":"서연"}', now(), now(), '', '', '', ''),
  ('00000000-0000-0000-0000-000000000000', '11111111-1111-4111-8111-000000000004', 'authenticated', 'authenticated',
   'hyun@seed.ieum.app', '', now(), '{"provider":"email","providers":["email"]}', '{"nickname":"현"}', now(), now(), '', '', '', '')
on conflict (id) do nothing;

update public.profiles set bio = '강남 직장인, 퇴근 후 고기 메이트 구해요.', preferred_categories = '{삼겹살,중식}', preferred_area = '서울 강남구', trust_score = 92
  where id = '11111111-1111-4111-8111-000000000001';
update public.profiles set bio = '신촌 대학원생입니다. 점심 같이 드실 분!', preferred_categories = '{닭갈비,삼겹살}', preferred_area = '서울 서대문구', trust_score = 85
  where id = '11111111-1111-4111-8111-000000000002';
update public.profiles set bio = '전골·찌개 좋아해요. 조용히 먹고 헤어지는 모임 선호합니다.', preferred_categories = '{전골,보쌈}', preferred_area = '서울 중구', trust_score = 88
  where id = '11111111-1111-4111-8111-000000000003';
update public.profiles set bio = '판교 개발자, 점심 메뉴 고민 함께 해요.', preferred_categories = '{보쌈,일식}', preferred_area = '경기 성남시', trust_score = 76
  where id = '11111111-1111-4111-8111-000000000004';

-- 2. 모임 (상태는 트리거가 확정 인원으로 계산, CLOSED 만 그대로 유지)
with kst as (select (now() at time zone 'Asia/Seoul')::date as today)
insert into public.meetings (id, host_id, title, menu_category, location, meet_at, max_participants, status, description)
select v.id::uuid, v.host_id::uuid, v.title, v.menu_category, v.location,
       ((kst.today + v.day_offset) + v.meet_time) at time zone 'Asia/Seoul',
       v.max_participants, v.status, v.description
from kst, (values
  ('22222222-2222-4222-8222-000000000001', '11111111-1111-4111-8111-000000000001', '강남역 삼겹살 2인분 같이 드실 분', '삼겹살',
   '서울 강남구 강남역 11번 출구 인근', 1, time '19:00', 2, 'OPEN', '2인분부터 주문 가능한 집이라 한 분만 구해요. 1시간 정도 식사만 하고 헤어져요.'),
  ('22222222-2222-4222-8222-000000000002', '11111111-1111-4111-8111-000000000002', '신촌 닭갈비 점심 메이트', '닭갈비',
   '서울 서대문구 신촌역 2번 출구', 1, time '12:00', 3, 'OPEN', '철판 닭갈비 + 볶음밥까지. 점심시간 안에 끝내요.'),
  ('22222222-2222-4222-8222-000000000003', '11111111-1111-4111-8111-000000000003', '을지로 부대전골 3인 모집', '전골',
   '서울 중구 을지로3가역', 2, time '18:30', 3, 'OPEN', '전골은 3인이 딱 좋아요. 퇴근길에 편하게 오세요.'),
  ('22222222-2222-4222-8222-000000000004', '11111111-1111-4111-8111-000000000004', '판교 보쌈 정식 나눠 먹어요', '보쌈',
   '경기 성남시 분당구 판교역', 3, time '12:10', 2, 'OPEN', '보쌈 정식 2인 세트 나눠 드실 분. 판교역 도보 5분.'),
  ('22222222-2222-4222-8222-000000000005', '11111111-1111-4111-8111-000000000004', '성수 오마카세 런치 4인', '일식',
   '서울 성동구 성수동 카페거리', 4, time '12:00', 4, 'OPEN', '4인 예약 시 할인되는 런치 코스예요. 예상 비용 1인 3만 원.'),
  ('22222222-2222-4222-8222-000000000006', '11111111-1111-4111-8111-000000000001', '연남동 마라샹궈 같이 골라요', '중식',
   '서울 마포구 연남동', 2, time '19:30', 4, 'OPEN', '여럿이 담을수록 다양하게 먹을 수 있어요. 맵기는 함께 정해요.'),
  ('22222222-2222-4222-8222-000000000007', '11111111-1111-4111-8111-000000000003', '홍대 파스타 2인 세트', '양식',
   '서울 마포구 홍대입구역 9번 출구', 5, time '18:00', 2, 'OPEN', '파스타 2개 + 샐러드 세트를 나눠 먹어요.'),
  ('22222222-2222-4222-8222-000000000008', '11111111-1111-4111-8111-000000000002', '지난주 홍제동 삼겹살 번개', '삼겹살',
   '서울 서대문구 홍제역', -3, time '19:00', 2, 'CLOSED', '종료된 모임이에요.')
) as v(id, host_id, title, menu_category, location, day_offset, meet_time, max_participants, status, description)
on conflict (id) do nothing;

-- 1인 예상 비용(원) — 6번(연남동)은 미정(null) 예시
update public.meetings m set estimated_cost = c.cost
from (values
  ('22222222-2222-4222-8222-000000000001', 18000), ('22222222-2222-4222-8222-000000000002', 15000),
  ('22222222-2222-4222-8222-000000000003', 20000), ('22222222-2222-4222-8222-000000000004', 16000),
  ('22222222-2222-4222-8222-000000000005', 30000), ('22222222-2222-4222-8222-000000000007', 22000),
  ('22222222-2222-4222-8222-000000000008', 15000)
) as c(id, cost)
where m.id = c.id::uuid;

-- 3. 참여 신청 (을지로 전골은 2명 확정 → FULL)
insert into public.meeting_participants (id, meeting_id, user_id, status)
values
  ('33333333-3333-4333-8333-000000000001', '22222222-2222-4222-8222-000000000003', '11111111-1111-4111-8111-000000000001', 'CONFIRMED'),
  ('33333333-3333-4333-8333-000000000002', '22222222-2222-4222-8222-000000000003', '11111111-1111-4111-8111-000000000004', 'CONFIRMED'),
  ('33333333-3333-4333-8333-000000000003', '22222222-2222-4222-8222-000000000002', '11111111-1111-4111-8111-000000000003', 'CONFIRMED'),
  ('33333333-3333-4333-8333-000000000004', '22222222-2222-4222-8222-000000000007', '11111111-1111-4111-8111-000000000002', 'PENDING'),
  ('33333333-3333-4333-8333-000000000005', '22222222-2222-4222-8222-000000000008', '11111111-1111-4111-8111-000000000001', 'CONFIRMED')
on conflict (id) do nothing;

-- 4. 채팅 메시지
insert into public.messages (id, meeting_id, sender_id, content, created_at)
values
  ('44444444-4444-4444-8444-000000000001', '22222222-2222-4222-8222-000000000003', '11111111-1111-4111-8111-000000000003',
   '안녕하세요! 을지로3가역 4번 출구에서 만나요.', now() - interval '18 hours'),
  ('44444444-4444-4444-8444-000000000002', '22222222-2222-4222-8222-000000000003', '11111111-1111-4111-8111-000000000001',
   '좋아요, 6시 25분쯤 도착할게요.', now() - interval '17 hours'),
  ('44444444-4444-4444-8444-000000000003', '22222222-2222-4222-8222-000000000003', '11111111-1111-4111-8111-000000000004',
   '저도 확인했습니다. 그날 봬요!', now() - interval '16 hours')
on conflict (id) do nothing;

-- 5. 초기 퍼널 이벤트 (planning/07 가상 파일럿 비율: 방문 200 → 필터 124 → 상세 86 → 신청 18 → 채팅 13)
--    다시 실행하면 이벤트가 추가로 쌓이지 않도록 seed- 세션이 없을 때만 넣습니다.
insert into public.analytics_events (session_id, event_name, properties, created_at)
select 'seed-session-' || s, e.event_name, e.properties, now() - ((s * 50) % 10080 + 60) * interval '1 minute' + e.step * interval '1 minute'
from generate_series(0, 199) as s
cross join lateral (values
  ('page_view',         0, jsonb_build_object('path', '/', 'referrer', 'direct'), true),
  ('filter_applied',    1, jsonb_build_object('status', 'OPEN', 'hasQuery', s % 4 = 0), s < 124),
  ('meeting_viewed',    2, jsonb_build_object('menuCategory', '삼겹살', 'status', 'OPEN'), s < 86),
  ('join_requested',    3, jsonb_build_object('menuCategory', '삼겹살'), s < 18),
  ('join_cancelled',    4, jsonb_build_object('reason', 'schedule_conflict'), s < 3),
  ('chat_message_sent', 5, jsonb_build_object('messageLength', 18 + s), s < 13),
  ('meeting_created',   6, jsonb_build_object('maxParticipants', 2), s < 8)
) as e(event_name, step, properties, included)
where e.included
  and not exists (select 1 from public.analytics_events where session_id like 'seed-session-%');
