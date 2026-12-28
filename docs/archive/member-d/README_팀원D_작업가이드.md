# 팀원 D 작업 가이드 (`feat/chat-and-analytics` · PR #4)

> **보관 자료입니다.** 아래 절차는 과거 팀 D 패치 인수용입니다. 현재 저장소에 재적용하지 마세요. 최신 개발 절차는 [프로젝트 README](../../../README.md)를 확인하세요.

> **담당 브랜치**: `feat/chat-and-analytics` (**PR #4 — 팀원 A PR #1 Merge 이후 분기**)
> **담당 파일**: `src/features/chat/*`, `src/pages/MatchesPage.tsx`, `src/features/analytics/*`, `src/pages/InsightsPage.tsx` (23개 파일)
> **담당 기획문서 (`docs/`)**: `07-customer-data-analytics.md`, `08-kpi-performance-management.md`

## 1. 작업 절차

**팀원 A의 PR #1이 `main`에 병합된 뒤** 실행하세요.

```bash
# 1. 최신 main 동기화 및 독립 브랜치 생성
git checkout main
git pull origin main
git checkout -b feat/chat-and-analytics

# 2. 패치 적용 (또는 files/ 폴더 내용을 저장소 루트에 복사)
git apply --check /경로/04-member-D-chat-analytics/04-member-D.patch
git apply /경로/04-member-D-chat-analytics/04-member-D.patch

# 3. 로컬 검증
npm run lint
npm run build
npm run dev   # /matches (탭·승인/거절·채팅·한글 Enter), /insights (KPI·퍼널·LIVE/DEMO) 확인

# 4. 커밋 및 Push
git add -A
git commit -m "feat: implement matches chat and analytics insights dashboard"
git push -u origin feat/chat-and-analytics
```

## 2. GitHub Pull Request (PR #4) 작성 초안

- **Title**: `feat: implement matches chat and analytics insights dashboard`
- **Base**: `main` ← **Compare**: `feat/chat-and-analytics`
- **변경 요약**:
  - 내 모임·채팅(`/matches`): 참여한/내가 만든 모임 탭(방향키·Home/End), 호스트 신청 승인/거절·정원 마감 반영, 신청 취소 모달, 확정 모임 실시간 채팅(`onStatus` 콜백 기반 연결 배지, 메시지 `id` 중복 제거, 한글 IME 조합 중 Enter 전송 방지, `chat_message_sent` 이벤트에 원문 미저장)
  - 고객 데이터·KPI(`/insights`): `LIVE`/`DEMO`/`LIVE 오류` 배지 + 재시도, KPI 4장(확정 모임 기준 채팅 활성률 `chattedConfirmedMatches ÷ confirmedMatches` — 0건 시 `0.0%` + 분모 설명), 5단계 전환 퍼널 바 차트, 인기 메뉴/지역(` · ` 구분자 지원) 분포 및 이탈 인사이트
- **검증**: `npm run lint` (0 errors), `npm run build` (0 errors), `360/390/768/1280px` 가로 넘침 0
- **AI / GitHub Copilot 활용 로그**: *(본인이 Copilot으로 추가 검토·수정한 내용을 함께 기록하세요)*
  - 사용한 도구: GitHub Copilot / Claude / Codex
  - 요청한 작업 요지: 실시간 채팅 UI 및 고객 데이터분석·KPI 대시보드 구현
  - 직접 검토·수정한 부분: 확정 매칭 기준 채팅 활성률 산식 보정, Realtime 실제 `onStatus` 상태 반영, `LIVE 오류` 배지 분리
