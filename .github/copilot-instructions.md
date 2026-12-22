# IEUM — GitHub Copilot 공통 지침

이 저장소는 식사 메이트 매칭 서비스 **IEUM. (이음)** 의 MVP 웹앱입니다.
React 19 + TypeScript + Vite, 라우팅은 `react-router-dom`, 아이콘은 `lucide-react`,
스타일은 **CSS Modules + `src/styles/tokens.css`** 를 사용합니다. Tailwind·styled-components 등은 쓰지 않습니다.

## 1. 폴더 소유권 (다른 팀원 폴더는 수정하지 않기)

| 담당 | 브랜치 | 소유 경로 |
| --- | --- | --- |
| 팀장 | `main` 기초 세팅 | `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig*.json`, `eslint.config.js`, `src/types/`, `src/services/`, `src/mocks/`, `src/app/AppRouter.tsx`, `supabase/`, `.github/`, `public/staticwebapp.config.json` |
| 팀원 A | `feat/design-system-layout` | `src/styles/`, `src/components/ui/`, `src/app/Layout.tsx` (+ `Layout.module.css`) |
| 팀원 B | `feat/meeting-discovery` | `src/features/discovery/`, `src/pages/HomePage.tsx`, `src/pages/MeetingDetailPage.tsx` |
| 팀원 C | `feat/meeting-manage-profile` | `src/features/meetings/`, `src/features/auth/`, `src/pages/CreateMeetingPage.tsx`, `src/pages/ProfilePage.tsx` |
| 팀원 D | `feat/chat-and-analytics` | `src/features/chat/`, `src/features/analytics/`, `src/pages/MatchesPage.tsx`, `src/pages/InsightsPage.tsx` |

- 공통 타입(`src/types/domain.ts`)이나 Repository 인터페이스(`src/services/types.ts`)를 바꿔야 하면 코드를 고치지 말고 팀장에게 요청합니다.
- 새 패키지 설치는 팀 사전 협의 후에만 합니다.

## 2. 데이터 접근 규칙

- 페이지·컴포넌트는 Supabase를 직접 import 하지 않습니다. 반드시 `src/services/index.ts`의 `repositories`를 사용합니다.
  ```ts
  import { repositories } from '../services'
  const meetings = await repositories.meetings.list({ status: 'OPEN' })
  ```
- `VITE_DATA_SOURCE=mock`(기본)이면 `localStorage` Mock, `supabase`면 실제 DB입니다. 두 모드 모두에서 동작해야 합니다.
- 도메인 타입은 `src/types/domain.ts`에서 가져옵니다. `any` 사용 금지, 필요하면 `unknown` + 타입 가드.

## 3. TypeScript / React 규칙

- 함수형 컴포넌트 + Hooks. 파일 이름: 컴포넌트 `PascalCase.tsx`, 훅 `useSomething.ts`.
- 타입 전용 import는 `import type { ... }` (`verbatimModuleSyntax` 사용 중).
- 로딩·빈 상태·오류 상태를 항상 함께 구현합니다.
- 접근성: 버튼은 `<button>`, 이동은 `<Link>`/`<NavLink>`, 입력에는 `<label>` 연결, `:focus-visible` 스타일 유지.

## 4. 스타일 규칙 (CSS Modules + 토큰)

- 컴포넌트마다 `Component.module.css`를 두고 `import styles from './Component.module.css'`.
- 색·간격·반경·글꼴은 하드코딩하지 말고 `tokens.css` 변수를 씁니다.
  - 색: `--color-primary #F04B37`, `--color-primary-hover #D93E2B`, `--color-bg #FAF7F1`, `--color-surface #FFFFFF`,
    `--color-surface-muted #F2EDE4`, `--color-text #1D1B19`, `--color-text-muted #6B655E`, `--color-border #E6DFD3`,
    `--color-success #2F7D5B`, `--color-warning #C47B1B`, `--color-error #C9362B`
  - 간격 `--space-1`(4px) ~ `--space-12`(48px), 반경 `--radius-pill/-md/-lg/-xl`
- 반응형 기준: 모바일 360px+, 태블릿 768px+, 데스크톱 1280px+ (모바일 우선 `min-width` 미디어 쿼리).

## 5. 문구 톤

- 친절하고 담백한 해요체. "함께 식사해요", "조건이 맞는 모임", "1회성 목적 동행" 같은 표현을 씁니다.
- 브랜드 표기는 `IEUM.` 이며 마지막 마침표는 코랄 레드로 강조합니다.

## 6. 보안 원칙

- `.env.local`, Supabase `service_role` 키, Azure 토큰 등 비밀 값을 코드나 커밋에 넣지 않습니다.
- 프론트엔드에는 `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`(공개용)만 사용합니다. 권한 제어는 Supabase RLS가 담당합니다.
- `analytics_events.properties`에 이메일·실명·채팅 원문을 넣지 않습니다.

## 7. 제출 전 확인

- `npm run lint`, `npm run build`가 오류 없이 통과해야 합니다.
- 커밋 메시지: `<type>: <description>` (`feat`, `fix`, `docs`, `style`, `refactor`, `test`, `chore`).
- PR 본문의 **AI / GitHub Copilot 활용 로그**를 반드시 채웁니다.
