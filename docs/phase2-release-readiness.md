# Phase 2 운영 배포 체크리스트

이 문서는 코드의 배포 게이트와 운영자 설정을 구분한다. 로컬/CI의 빌드나 disposable PostgreSQL 테스트 통과는 실제 운영 설정·DB 권한·이메일·지도 서비스 검증 완료를 의미하지 않는다.

## 1. 운영과 PR 미리보기 격리 (배포 전 필수)

GitHub Settings → Environments에서 두 환경을 구성한다.

| 환경 | 허용 작업 | 구성 |
| --- | --- | --- |
| production | 보호된 main push만 허용 | Environment variable VITE_DATA_SOURCE=supabase. Environment secrets AZURE_STATIC_WEB_APPS_API_TOKEN, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, 선택 VITE_KAKAO_MAP_KEY |
| preview | 내부 PR 검수용, 합성 데이터만 | 별도 Azure Static Web App의 AZURE_STATIC_WEB_APPS_PREVIEW_API_TOKEN (선택). 운영 DB와 지도 키 없음 |

- production의 Deployment branches/tags를 **Selected branches and tags → main**으로 제한한다. 가능하면 필수 리뷰어 및 main 브랜치 보호(CI·Postgres 검수·PR 승인)를 적용한다.
- 기존 Repository/Organization secrets에 생산용 값이 있다면 production 환경으로 이동한 후 기존 광역 scope 값은 제거한다. 운영 환경 이름만 YAML에 붙여도 기존 repository secrets 접근이 자동 차단되는 것은 아니다. 같은 저장소 PR의 변경된 workflow 코드가 repo-level secret을 참조할 수 있기 때문이다.
- Preview token은 **별도 Azure 앱**에서 발급받는다. 운영 deploy token 재사용 금지. 별도 토큰이 없으면 PR은 검증 및 mock 빌드만 수행하며 배포는 명시적으로 skip한다. fork/Dependabot에는 비권한 CI만 수행한다.
- 운영 빌드는 명시적인 supabase 모드, HTTPS 프로젝트 URL, publishable/anon 키 및 deploy token을 요구한다. 누락·오타·service-role/secret 키는 빌드/배포 실패 처리하며 mock으로 바꾸지 않는다. 키 유형 검사는 서명·유효성·실제 프로젝트 연결 검증을 대신하지 않는다.
- Local: .env.example을 참고해 mock 또는 개발용 Supabase를 사용한다. 일반 npm run dev/build/preview는 mock 체험을 계속 지원한다. mock은 가상 계정 및 브라우저 localStorage 기반으로 실제 문의 접수/운영자 답변/비공개 저장을 제공하지 않는다. 실명, 연락처, 민감정보 입력 금지.

## 2. DB 마이그레이션과 인증 (운영자가 먼저 수행)

1. 백업 및 복구 지점을 생성하고, 운영과 동일한 **별도** Supabase 테스트 프로젝트에서 저장소 supabase/migrations의 파일을 순서대로 적용한다. 이미 적용된 마이그레이션을 다시 실행하거나 수정하지 않는다. 004_phase2_expansion 및 이후 무결성 보완 파일 포함 여부를 실제 이력에서 검증한다.
2. 운영 데이터베이스에 테스트용 supabase/seed.sql을 실행하지 않는다. 고정 데이터/테스트 계정은 개발용이다.
3. 인증되지 않은 사용자, 서로 다른 일반 사용자 A/B, 별도 관리자를 테스트한다. 자신의 문의 등록 및 접수 단계 수정만 허용되고 다른 문의 조회/수정과 관리자 답변 조작이 금지되는지, 관리자 답변 및 상태와 작성/수정 시각이 서버 정책에 맞는지 확인한다. 일반 가입자는 USER이며 관리자 부여/회수는 서비스 운영자만 수행한다.
4. 음식점 홍보 등록·종료·소유자 권한, 개인정보 노출 정책을 검증한다. 실제 사업체 및 혜택이 검증되었는지 확인하고 신고/문의 절차를 마련한다.
5. Supabase Auth Site URL, redirect allowlist, 회원가입 이메일 인증 정책, SMTP 발송, 재설정/탈퇴 지원 범위를 검토한다. 실제 테스트 계정으로 가입→이메일 확인→로그인→로그아웃→재로그인, 다른 계정 간 데이터 격리, 실제 Realtime 채팅을 검증한다. 이메일 본문/비밀번호/비밀키는 로그 또는 보고서에 남기지 않는다.
6. 운영에서는 올바른 프로젝트 URL과 publishable/legacy anon(public) 키만 프론트엔드 설정에 사용한다. JWT service_role, sb_secret_, DB 비밀번호는 브라우저/정적 파일/로그에 절대 포함하지 않는다. 운영용 계정·DB는 이 코드 검수에서 접근하거나 변경하지 않았다.

## 3. Kakao Maps (선택)

- Kakao Developers에서 해당 애플리케이션의 **JavaScript 키**와 정확한 운영 Web 도메인, 사용량 제한, 플랫폼 설정을 확인한다. REST/Admin 키를 넣지 않는다. JavaScript 키는 공개 API 식별자이므로 domain 제한이 중요하다.
- 위치 정보 사용 설명과 사용자 동의/거부 흐름을 검증한다. 허용/거부/미지원/검색 실패/SDK 차단을 모바일·데스크톱에서 테스트한다.
- 실제 영업 정보와 샘플 데이터를 혼동시키지 않는다. 키가 없으면 명확히 표시된 샘플 모드인 것이 정상이다.
- 실제 키 및 도메인 설정은 외부 콘솔 확인이 필요하며 본 검수는 실제 Kakao 서비스에 데이터를 보내지 않았다.

## 4. 출시 승인

- 모의 데이터 모드, 실제 DB 격리 및 Auth, 보안 회귀 테스트 결과를 각각 기록한다.
- 위 체크리스트를 완료하기 전에는 운영 배포로 승인하지 않는다. main merge 뒤에도 Azure 실제 배포 결과를 확인한다. CI 성공 또는 skip은 운영 배포 성공으로 보지 않는다.
- 장애 시 운영의 마지막 검증 빌드로 롤백하고, DB 스키마 호환성 및 복구 계획을 먼저 확인한다. 진행 중 문의나 채팅을 잃는 자동 삭제/재시드는 금지한다.
