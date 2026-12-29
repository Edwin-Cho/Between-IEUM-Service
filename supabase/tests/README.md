# Supabase migration 003 regression

Run **only against a disposable local Supabase database**. Never run these
fixtures or the concurrency setup in a production project. Apply migrations
001 and 002, then the new append-only 003 in sequence. The ordinary regression
script runs in a transaction and rolls back.

    psql "$LOCAL_TEST_DSN" -v ON_ERROR_STOP=1 -f supabase/tests/003_analytics_capacity.sql

For GitHub CI or a completely fresh local PostgreSQL 16 service, set
LOCAL_TEST_DSN to the disposable database named ieum_test, then run:

    bash supabase/tests/run-postgres-regression.sh

This automatically uses a deliberately minimal auth.users/auth.uid fixture,
applies all migrations in order, loads the seed twice, asserts the seed
aggregate, runs the rollback regression, and runs all three lock contention
scenarios on two actual PostgreSQL sessions. It validates the migration and
RLS behavior under database roles, not Supabase JWT verification, GoTrue,
PostgREST or Realtime delivery on a production project. The test database is
not automatically deleted; CI discards its service container after the job.

The test covers an authenticated host's approval/rejection path and a
non-host's attempted approval under RLS, FULL → OPEN → FULL, reducing capacity
on both open and explicitly closed meetings, seed idempotence, preservation of
explicit CLOSED, time-derived closure, stale cancelled requests, elapsed and CLOSED approvals,
server-issued reapplication timestamp and optimistic concurrency, anonymous
aggregate access, and the
difference between stored messages and client-supplied analytics events.

After applying 001–003 to a clean disposable database and loading
supabase/seed.sql twice, the seed should not duplicate rows. The SQL sample
includes 3 distinct CONFIRMED meeting IDs; only meeting ...0003 has actual
messages, so confirmedMatches = 3 and chattedConfirmedMatches = 1. The
synthetic 13 chat events remain part of eventCounts and funnelSessions.

The KPI counts distinct rooms that have a currently CONFIRMED participant and
at least one persisted message (not an assertion of who authored it or when).
The independent mock fixtures contain one extra chat room, so their seed
ratio may differ even when both repositories implement the same metric.

## Actual concurrency test (two psql sessions)

The sequential regression alone cannot prove absence of a concurrent
overbooking race. On a fresh local seeded instance (001–003 and seed.sql), run
the following setup **once** with a privileged local SQL login. It creates a
fresh two-seat meeting (including the host) and two pending guests.

~~~sql
insert into public.meetings (id,host_id,title,menu_category,location,meet_at,max_participants)
values ('d0031000-0000-4000-8000-000000000010','11111111-1111-4111-8111-000000000001',
        'DB003 concurrent local test','삼겹살','local fixture',now()+interval '1 day',2);
insert into public.meeting_participants (id,meeting_id,user_id,status)
values
('d0032000-0000-4000-8000-000000000010','d0031000-0000-4000-8000-000000000010','11111111-1111-4111-8111-000000000002','PENDING'),
('d0032000-0000-4000-8000-000000000011','d0031000-0000-4000-8000-000000000010','11111111-1111-4111-8111-000000000003','PENDING');
~~~

In session A, start a transaction and confirm the first participant; leave
the transaction open.

~~~sql
begin isolation level read committed;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000001',true);
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-000000000001","role":"authenticated"}',true);
update public.meeting_participants set status='CONFIRMED'
where id='d0032000-0000-4000-8000-000000000010';
~~~

In session B, use the same host identity and attempt to approve the second
participant.

~~~sql
begin isolation level read committed;
set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-000000000001',true);
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-000000000001","role":"authenticated"}',true);
update public.meeting_participants set status='CONFIRMED'
where id='d0032000-0000-4000-8000-000000000011';
~~~

B must wait until A commits. Then commit A. B must report that capacity is
full rather than successfully confirming; roll back B. Verify from a
privileged local session:

~~~sql
select m.status, m.max_participants,
       count(*) filter (where p.status='CONFIRMED') as confirmed_guests
from public.meetings m
join public.meeting_participants p on p.meeting_id=m.id
where m.id='d0031000-0000-4000-8000-000000000010'
group by m.id, m.status, m.max_participants;
~~~

Expected: FULL | 2 | 1. To test capacity reduction racing with approval,
increase the local fixture capacity to 3, leave its first guest confirmed,
and repeat the two-session sequence with A updating max_participants to 2
and B approving the second pending guest. B must wait and fail after A
commits. In the opposite order (B first), A must reject the shrink.
For REPEATABLE READ, a serialization failure that requires retry is also
acceptable; oversubscription is not. Drop/reset the disposable database
through its local test workflow when finished.

## Existing databases

Before applying 003 to an existing database, check for inconsistent rows:

~~~sql
select m.id, m.max_participants, count(p.id)+1 as occupied
from public.meetings m
left join public.meeting_participants p
  on p.meeting_id=m.id and p.status='CONFIRMED'
group by m.id, m.max_participants
having count(p.id)+1 > m.max_participants;
~~~

If any rows exist, investigate and resolve with the service owner (no automatic
deletion or cancellation). Migration 003 prevents new invalid approvals and
capacity edits; it does not silently change existing participants or meetings.
Existing explicit CLOSED values remain CLOSED, while an OPEN/FULL meeting whose
past date was merely presented as CLOSED can be moved to the future.

The app's default transaction isolation, READ COMMITTED, is explicitly
covered by the two-session procedure above. Actual concurrent execution,
migration apply and reset must be verified in the target runtime before
production rollout.

## Phase 2 integrity (005)

Migration 005 tightens only the already-established inquiry and promotion
contracts. Existing API payloads work without sending UUIDs or server-created
audit columns. Authenticated members cannot overwrite those columns or grant
themselves ADMIN; administrators can review and reply but cannot rewrite
someone else's report. A reply is mandatory for ANSWERED. Existing
answerless/whitespace-only completed tickets are changed to IN_REVIEW; actual
ticket content and nonblank historical replies are preserved. Unknown historical
reply actors/timestamps are not fabricated. Check the number of affected rows
in the target database and use the normal backup/migration procedure before
production deployment.

    select count(*) from public.inquiries
    where status='ANSWERED'
      and (admin_reply is null or admin_reply !~ '[^[:space:]]');

Current ACTIVE promotions are public through the Korean calendar expiration
date, including their published contact number. Closed/expired offers can be
read only by their owner and administrators. Explicit ACTIVE creation/reopening
is rejected for an already expired promotion; updating the validity date of
an existing offer to expire it remains supported. Publicly advertised numbers on
current offers are still public data; this does not verify a business's identity
or make already-published contact information private retroactively.

The same disposable PostgreSQL CI harness now creates an intentional legacy
fixture immediately after 004, verifies migration 005 safely repairs it, removes
the fixture, then runs the complete 005 role/RLS suite in a rolled-back
transaction, alongside the earlier 003 concurrency regression. The legacy
fixture deliberately grants broad table/column access, so **never run it on
an application or production database**. The local fixture exercises actual
PostgreSQL roles (anon, authenticated owner/peer/admin), not a real Supabase
Auth JWT, PostgREST gateway or production database.

## Meeting location pin (006)

Apply 006 before releasing the map UI. Legacy meetings retain their original
text and NULL location_pin; no automatic geocoding/migration is attempted.
The public meeting read policy remains unchanged; a host must select a public
meeting venue, not publish a personal/home location.

The stored column allows exactly one of two shapes:

    {"provider":"kakao","kind":"manual-pin","lat":37.5,"lng":127}
    {"provider":"kakao","kind":"place-link","placeId":"123456789"}

Manual pins must come from independent user-selected map points, not from
re-clicking or adjusting a Kakao place/road-address search result. A place-link
keeps only a digit ID (1–64) for linking to Kakao; no response coordinates,
address, label, or arbitrary URL. The location text remains user-authored.
The DB validates shape/bounds but cannot attest the source of a client event.
Official guidance:
[direct-map selection](https://devtalk.kakao.com/t/api/153697) and
[place search data retention](https://devtalk.kakao.com/t/api/152312/2).

The disposable CI harness tests an existing pre-006 meeting against migration
006 and then checks valid writes, invalid metadata/ranges, host-only mutation,
legacy text-only reads, public venue reads and stale-pin clearing. Changing
location text without a new distinct reference clears the old reference.
Explicit SQL NULL clears it; ordinary unrelated edits keep it.
## 007 profile avatar metadata/RLS

The disposable bootstrap also creates a minimal Storage metadata fixture. Migration 007 requires existing Storage metadata RLS and intentionally refuses a pre-existing avatars bucket. The runner tests owner-scoped profile paths, bucket limits, anonymous and cross-user metadata access, upload/delete rules, immutable uploads, active-reference deletion, and restrictive protection against permissive existing Storage policies. Legacy profiles retain null avatars.

The fixture does not verify public object delivery, image encoding, MIME/size enforcement in Storage's transport layer or CDN behavior. Verify those separately on a non-production Storage project using synthetic images. See [profile avatar release checks](../../docs/profile-avatar-release.md).

### 008 공개 메뉴 사진 · 009 지역

008은 검증 완료 레지스트리와 호스트/모임 범위, 익명·타회원·직접 Storage 쓰기/삭제 거부, 변경 전 연결·은퇴 후 재연결 방지를 검사합니다. 두 개의 독립적인 PostgreSQL 연결이 실제로 잠금을 기다렸는지 확인하여 연결과 파일 은퇴가 서로 다른 순서로 겹친 경우도 검사합니다. PGlite 단일 연결은 이 동시성 검사를 대신하지 않습니다. 009는 공식 지역 선택 및 기존 텍스트 위치의 단계적 보존을 검증합니다. 실제 Supabase HTTP 인증/Storage 및 CDN 상태 검증은 별도의 스테이징 시험입니다.
