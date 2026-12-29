# IEUM.

### 혼자보다 함께, 자연스럽게.
### Connected by Purpose.

**친구 대행 플랫폼 서비스, 이음(IEUM)**

혼자 하기 아까운 순간, 함께할 사람을 연결합니다.

---

## 01. Project Overview

| Category | Description |
| --- | --- |
| Project Name | IEUM (이음) |
| Team | Between |
| Service | 친구 대행 플랫폼 서비스 |
| Domain | Social Matching / Lifestyle Tech |
| Application | Frontend Web Application |
| Development | AI-Assisted Development |
| Status | In Development |

---

## 02. Background

### 친구가 많아도, 함께할 사람이 없는 순간은 존재합니다.

혼자 식사하는 문화가 자연스러워지고 있음에도 일부 식당에서는
여전히 최소 2인분 이상의 주문을 요구하거나 여러 사람이 함께
먹는 것을 전제로 메뉴를 구성하고 있습니다.

삼겹살, 닭갈비, 전골, 보쌈 등의 메뉴는 혼자 식사하는 소비자에게
음식의 양과 비용 측면에서 부담으로 작용할 수 있습니다.

먹고 싶은 음식이 명확하더라도 혼자라는 이유로 원하는 메뉴를
포기하거나 다른 식당을 선택해야 하는 상황이 발생하기도 합니다.

특히 직장인과 학생은 제한된 식사 시간, 개인별 일정,
음식 취향 등의 차이로 인해 함께 식사할 사람을 찾는 과정에서
어려움을 겪을 수 있습니다.

주변에 친구나 지인이 있더라도 원하는 시간과 장소에서
같은 활동을 함께할 사람이 항상 있는 것은 아닙니다.

IEUM은 이러한 일상적인 불편에서 시작했습니다.

> 먹고 싶은 음식이 있지만 함께할 사람이 없다면,
> 같은 시간과 장소에서 동일한 메뉴를 원하는 사람을
> 연결하는 것만으로도 문제를 해결할 수 있지 않을까요?

이러한 질문을 시작으로 필요한 순간에 함께할 사람을
자연스럽게 연결하는 서비스, 이음을 기획했습니다.

---

## 03. About IEUM

### 필요한 순간, 함께할 사람을 찾다.

IEUM은 사용자의 위치, 시간, 취향 및 활동 목적을 기반으로
함께할 사람을 연결하는 목적 기반 매칭 플랫폼입니다.

식사라는 일상적인 활동을 시작으로 카페, 운동, 취미,
문화생활 등 다양한 활동에서 발생하는 동행 수요를
해결하는 것을 목표로 합니다.

사용자는 자신이 원하는 활동과 참여 조건을 설정하고,
같은 목적을 가진 사람을 탐색하여 자율적으로 참여할 수 있도록
서비스를 설계합니다.

지속적인 인간관계 형성에 대한 부담을 줄이고,
필요한 순간에 함께할 수 있는 선택지를 제공하고자 합니다.

### Brand Philosophy

> 혼자 하기 아까운 순간, 함께할 사람을 연결하다.
>
> 목적은 같게. 관계는 자유롭게.
>
> 식사는 시작이고, 연결은 가치다.

---

## 04. Target Users

IEUM은 함께할 사람이 없어 원하는 활동에 제약을 겪는
사용자를 핵심 고객으로 설정합니다.

### Primary Target

- 혼자 식사하는 직장인
- 함께 식사할 사람을 찾는 대학생
- 최소 주문 수량과 음식의 양에 부담을 느끼는 사용자
- 일정과 취향의 차이로 동행을 구하기 어려운 사용자

### Extended Target

- 혼자 참여하기 어려운 활동을 경험하고 싶은 사용자
- 새로운 취미 및 문화생활을 함께할 사람을 찾는 사용자
- 특정 목적을 중심으로 부담 없는 만남을 원하는 사용자
- 새로운 지역이나 환경에서 동행이 필요한 사용자

---

## 05. Core Values

| Value | Meaning | Description |
| --- | --- | --- |
| Connection | 연결 | 같은 목적을 가진 사람과의 자연스러운 연결 |
| Convenience | 편의성 | 간편하고 직관적인 동행 탐색 |
| Autonomy | 자율성 | 참여와 관계 형성에 대한 자유로운 선택 |
| Trust | 신뢰 | 신뢰할 수 있는 만남 환경 지향 |

---

## 06. Service Experience

### User Flow

```mermaid
flowchart LR
    A[활동 선택] --> B[조건 설정]
    B --> C[동행 탐색]
    C --> D[참여 신청]
    D --> E[매칭 확정]
    E --> F[활동 참여]
```

### Matching Criteria

| Criteria | Description |
| --- | --- |
| Location | 활동 지역 및 장소 |
| Time | 희망 날짜 및 시간 |
| Preference | 개인 취향 및 선호 조건 |
| Purpose | 함께하고자 하는 활동 |
| Participants | 희망 참여 인원 |

### 현재 MVP 제공 기능

- 활동 및 모집 게시글 탐색
- 위치 및 시간 기반 필터링
- 동행 모집 게시글 작성
- 활동 상세 정보 확인
- 동행 참여 신청 및 취소
- 사용자 프로필 관리
- 참여 내역 관리
- 매칭 이후 채팅 UI

Mock 모드는 브라우저에 데이터를 저장합니다. 실제 계정·실시간 구독은 Supabase 연결이 필요합니다.

---

## 07. Service Roadmap

### Phase 1. Meal Matching

식사 메이트 매칭을 중심으로 초기 서비스의 활용 가능성을 검증합니다.

- 식사 동행 모집
- 메뉴 및 식사 조건 설정
- 위치 및 시간 기반 탐색
- 동행 참여 및 모집 관리

### Phase 2. Trust & Safety

사용자가 보다 안심하고 참여할 수 있는 환경을 구축하고자 합니다.

- 사용자 인증
- 프로필 및 참여 이력
- 신고 및 차단
- 약속 불이행 관리
- 사용자 피드백 시스템

### Phase 3. Community

사용자 간 반복적인 연결과 지역 기반 커뮤니티의
형성 가능성을 검토합니다.

- 관심 활동 저장
- 반복 매칭
- 지역 기반 커뮤니티
- 소규모 활동 모집

### Phase 4. Lifestyle Expansion

다양한 일상 활동으로 서비스 범위를 확장하고자 합니다.

| Category | Activity |
| --- | --- |
| Dining | 식사 |
| Cafe | 카페 |
| Sports | 운동 |
| Hobby | 취미 |
| Culture | 문화생활 |
| Travel | 여행 |

---

## 08. Brand Identity

### Brand Name

**IEUM. (이음)**

사람과 사람, 일상과 일상, 목적과 기회를 연결한다는 의미를
담고 있습니다.

### Slogan

**혼자보다 함께, 자연스럽게.**

*Connected by Purpose.*

### Design Concept

**Soft Minimalism × Human Connection**

따뜻한 크림색 배경과 간결한 타이포그래피,
부드러운 3D 그래픽을 활용하여 사람과 사람의 연결을 표현합니다.

### Signature Colors

| Color | HEX | Usage |
| --- | --- | --- |
| Coral Red | `#F04B37` | 연결선, 마침표, 주요 강조 요소 |
| Cream Ivory | `#FAF7F1` | 배경 및 캐릭터 |
| Soft Black | `#1D1B19` | 워드마크 및 텍스트 |

### Signature Graphic

**The Connecting Thread.**

코랄 레드 연결선을 통해 사람과 사람, 취향과 일상,
활동과 기회를 잇는 이음의 브랜드 철학을 표현합니다.

### Brand Character

둥글고 부드러운 형태와 단순한 표정을 가진
크림색 3D 마스코트를 활용합니다.

특정 음식이나 활동에 한정되지 않는 추상적인 디자인을 통해
다양한 서비스로 확장할 수 있는 브랜드 이미지를 지향합니다.

### Design Keywords

- Minimal
- Warm
- Soft 3D
- Playful
- Human Connection
- Lifestyle Tech

---

## 09. Technology Stack

| Category | Technology |
| --- | --- |
| Runtime | Node.js 24.x |
| UI Library | React |
| Language | TypeScript |
| Build Tool | Vite |
| Package Manager | npm |
| Code Quality | ESLint |
| Version Control | Git & GitHub |
| Routing | React Router (`react-router-dom`) |
| Icons | `lucide-react` |
| Styling | CSS Modules + `src/styles/tokens.css` |
| Backend | Supabase (PostgreSQL · Auth · RLS · Realtime) |
| CI/CD | GitHub Actions |
| Hosting | Azure Static Web Apps |

### Development Scope

현재 프로젝트는 **MVP 풀스택 웹 서비스**를 목표로 진행합니다.

- 사용자 인터페이스 및 반응형 웹 디자인 (6개 핵심 화면)
- 페이지 간 이동 및 사용자 흐름 구현
- 컴포넌트 기반 UI 설계 (CSS Modules + 디자인 토큰)
- Supabase 기반 데이터베이스, 이메일 인증, RLS 보안 정책, 실시간 채팅
- 고객 행동 이벤트 수집 및 `/insights` 데이터 분석 대시보드
- GitHub Actions CI (lint · test · build) 및 Azure Static Web Apps 배포

### Mock-First 듀얼 데이터 소스

Supabase 연결 전에도 개발과 시연이 가능하도록
Repository 패턴과 환경변수 스위치를 사용합니다.

| `VITE_DATA_SOURCE` | 동작 |
| --- | --- |
| `mock` (기본값) | 브라우저 `localStorage`와 시드 데이터로 전체 기능 시연 |
| `supabase` | 실제 Supabase DB · Auth · Realtime 사용 (URL·키가 없으면 Mock으로 자동 전환하지 않고 오류 안내로 차단 · fail-closed) |

`.env.example`을 복사해 `.env.local`을 만들고 값을 채웁니다.
`.env.local`과 비밀 키(`service_role` 등)는 절대 커밋하지 않습니다.

---

## 10. Getting Started

### Prerequisites

- Node.js 24.x
- npm
- Git

### Clone Repository

```bash
git clone https://github.com/Edwin-Cho/Between-IEUM-Service.git
cd Between-IEUM-Service
```

### Install Dependencies

```bash
npm ci
```

### Run Development Server

```bash
npm run dev
```

### Build

```bash
npm run build
```

### Lint

```bash
npm run lint
```

### Regression tests

```bash
npm test
```

### Preview

```bash
npm run preview
```

---

## 11. Project Structure

```text
.github/workflows/   # PR 검사 및 Azure 배포
public/              # 정적 파일, Azure 라우팅 설정
src/app/             # 라우터 및 공통 레이아웃
src/pages/           # 페이지 진입점
src/features/        # 기능별 UI와 상태 처리
src/components/ui/   # 공용 UI
src/services/        # 저장소 인터페이스 및 Supabase 구현
src/mocks/           # 로컬 저장소 및 시드
src/styles/          # 디자인 토큰과 공통 스타일
src/types/           # 도메인 타입
supabase/            # 순서대로 적용하는 SQL 마이그레이션과 시드
tests/               # Node.js 회귀 테스트
```

---

이전 팀별 패치 문서는 [레거시 작업 가이드](docs/archive/member-d/README_팀원D_작업가이드.md)에 보관합니다. 현재 트리에서 과거 패치를 다시 적용하지 마세요.

## 12. Git Collaboration

### Branch Strategy

GitHub Flow 기반의 기능별 브랜치 전략을 사용합니다.

| Branch | Description |
| --- | --- |
| main | 통합 및 배포 기준 브랜치 |
| dev | 리뷰 수정의 통합 검증 브랜치. `main`으로 PR 생성 |
| feat/* | 신규 기능 개발 |
| fix/* | 버그 및 오류 수정 |
| refactor/* | 코드 구조 개선 |
| style/* | UI 및 스타일 수정 |
| docs/* | 문서 작성 및 수정 |
| chore/* | 개발 환경 및 설정 변경 |

### Commit Convention

```text
<type>: <description>
```

| Type | Description |
| --- | --- |
| feat | 새로운 기능 추가 |
| fix | 오류 수정 |
| docs | 문서 작성 및 수정 |
| style | 스타일 및 코드 형식 변경 |
| refactor | 코드 구조 개선 |
| test | 테스트 추가 및 수정 |
| chore | 환경 설정 및 기타 작업 |

### Examples

```bash
git commit -m "feat: implement meeting detail page"
git commit -m "fix: resolve navigation issue"
git commit -m "refactor: separate shared components"
git commit -m "docs: update project documentation"
git commit -m "chore: configure development environment"
```

### Pull Request Workflow

1. 최신 main 브랜치 동기화
2. 담당 기능 브랜치 생성 또는 이동
3. 기능 구현 및 수정
4. 로컬 실행 및 빌드 검증
5. Commit & Push
6. Pull Request 생성
7. Code Review
8. Merge

### Collaboration Rules

- 초기 환경 구성 이후 main 브랜치에 직접 Push하지 않습니다.
- 기능별 독립 브랜치를 사용합니다.
- Pull Request를 통해 변경 사항을 통합합니다.
- 공통 컴포넌트 및 설정 변경 시 팀원과 사전에 공유합니다.
- 새로운 라이브러리 도입 시 팀원과 협의합니다.
- package-lock.json을 버전 관리에 포함합니다.
- node_modules, dist 및 환경 변수 파일은 커밋하지 않습니다.
- Merge 전 빌드와 주요 기능의 정상 작동 여부를 확인합니다.

---

## 13. AI-Assisted Development

본 프로젝트는 생성형 AI를 활용하여 서비스 기획,
브랜드 디자인 및 소프트웨어 개발을 진행합니다.

### Planning

- 사업 아이디어 구체화
- 고객 문제 정의
- 서비스 요구사항 정리
- 사용자 이용 흐름 설계

### Design

- 브랜드 아이덴티티 기획
- 시그니처 컬러 및 디자인 방향 설정
- 홍보 이미지 생성
- UI/UX 프로토타이핑

### Development

- 프론트엔드 코드 생성
- 컴포넌트 구조 설계
- 코드 분석 및 리팩토링
- 디버깅 및 테스트 지원
- 기술 문서 작성

### Human Review

AI가 생성한 결과물은 팀의 검토와 테스트를 거쳐 반영하는 것을
원칙으로 합니다.

최종 사업 방향, 기능 구성, 디자인 선정 및 코드 통합은
팀의 판단과 책임을 기반으로 진행합니다.

---

## 14. Development Status

[CI와 Azure 미리보기 교차검증 기록](docs/ci-review.md)

Mock/Supabase 데이터 소스, 모임 탐색·상세·작성, 인증·프로필, 내 모임·채팅, 인사이트 화면이 구현되어 있습니다. 원격 검증 상태는 [GitHub Actions](https://github.com/Edwin-Cho/Between-IEUM-Service/actions)에서 **CI**와 **Azure Static Web Apps**를 각각 확인하세요.

- `main`·`dev` push 및 해당 브랜치를 대상으로 한 PR: 의존성 설치 → lint → 테스트 → 빌드.
- 독립된 PostgreSQL 16 CI 작업은 임시 DB에서 마이그레이션·시드·권한·정원 경합을 검사합니다. 테스트용 인증 스키마를 사용하므로 실제 Supabase 로그인이나 Realtime 연결을 검증한 것은 아닙니다. [DB 테스트 안내](supabase/tests/README.md)
- `dev` push는 배포하지 않습니다. Azure 배포 토큰이 있으면 동일 저장소의 일반 PR(대상 `main`)에서만 미리보기를 시도하고, `main` push에서 운영 배포를 시도합니다. 외부 포크와 Dependabot PR은 배포하지 않습니다.
- 빌드 성공만으로 로그인, RLS, 동시 승인, 브라우저 간 채팅 또는 실제 배포가 검증되지는 않습니다. 운영과 분리된 Supabase 환경에서 계정 두 개 이상으로 확인하세요.

---

생성 이미지의 화면별 사용처와 실제 데이터 보호 기준은 [이음 이미지 사용 기준](docs/generated-demo-media.md)을 확인하세요.

## 15. Team

### Team Between

| Name | GitHub | Responsibility |
| --- | --- | --- |
| 14 | [@Edwin-Cho](https://github.com/Edwin-Cho) | Project Lead / Frontend |
| TBD | TBD | TBD |
| TBD | TBD | TBD |
| TBD | TBD | TBD |
| TBD | TBD | TBD |

---

# IEUM.

**혼자보다 함께, 자연스럽게.**

*Connected by Purpose.*

> 목적은 같게. 관계는 자유롭게.

© 2026 Team Between.
