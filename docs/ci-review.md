# CI와 Azure 미리보기: 2026-12-28 확인 기록

| 대상 | 실제 결과 |
| --- | --- |
| [main `bbd0382`, CI #12](https://github.com/Edwin-Cho/Between-IEUM-Service/actions/runs/52251934480) | lint 및 빌드 성공 |
| [같은 main, Azure #15](https://github.com/Edwin-Cho/Between-IEUM-Service/actions/runs/52251934325) | Build & Deploy 성공 |
| [PR #5, Azure #14](https://github.com/Edwin-Cho/Between-IEUM-Service/actions/runs/52251901929/job/161584896677) | checkout, Node 설정, 설치, 빌드 성공. Azure 업로드 단계에서만 실패 |
| [PR #5 종료, Azure #16](https://github.com/Edwin-Cho/Between-IEUM-Service/actions/runs/52251934506) | 미리보기 정리 성공 |

#14에서 `dist`는 빌드되고 업로드되었다. Azure가 상태를 확인하는 도중 반환한 메시지는 `No matching static site build found.`였다. [PR #5](https://github.com/Edwin-Cho/Between-IEUM-Service/pull/5)는 열린 지 16초 뒤 병합됐고, 업로드 단계(07:55:59–07:56:22 UTC)에 정리 단계(07:56:13–07:56:16 UTC)가 겹쳤다. 시간 중첩은 확인했으나, 이것이 Azure 내부 오류의 유일한 원인인지는 확인되지 않았다.

이번 변경은 PR별 Azure 작업을 직렬화하고, 업로드 직전에 아직 열린 PR인지 다시 확인한다. 운영 배포는 별도 그룹으로 유지한다. 개발 브랜치 푸시·외부 포크 PR은 운영 배포를 일으키지 않는다. 같은 저장소의 열린 PR은 기존처럼 미리보기를 요청한다.

Git 객체 형식을 강제하는 환경변수를 없애고 [checkout v6.0.3 이상](https://github.com/actions/checkout/releases/tag/v6.0.3)의 SHA-256 지원을 사용한다. [Node 20 런타임 전환](https://github.blog/changelog/2025-09-19-deprecation-of-node-20-on-github-actions-runners/)에 맞춰 액션을 갱신하되, #14의 실제 실패 원인을 체크아웃·Node 경고로 분류하지 않는다. Azure 액션의 [`repo_token`은 선택적 PR 댓글 토큰](https://github.com/Azure/static-web-apps-deploy/blob/v1/action.yml)이며, 종료 작업에 별도로 주지 않는다.

검증은 두 단계를 구분한다. (1) CI에서 lint·회귀 테스트·프로덕션 빌드를 실행한다. (2) Azure 미리보기 업로드/정리는 토큰이 설정된 저장소의 PR과 실제 Azure 응답으로 확인한다. 로컬에서 (1)이 성공해도 (2)의 성공을 뜻하지 않는다.

두 워크플로는 로컬에서 공식 `actionlint 1.7.12`로 검사해 오류 0건이었다. 이는 GitHub 이벤트 실행이나 Azure 서비스 검증을 대신하지 않는다. CI와 미리보기 정리 작업에는 PR 쓰기 권한이 없다. 빌드·배포 작업만 기존 PR 댓글 기능을 위해 PR 쓰기 권한을 유지한다. 포크와 Dependabot PR에서는 이 작업을 실행하지 않는다.

PostgreSQL 회귀 작업은 애플리케이션 테스트와 병렬로 실행한다. 러너 안에서만 접근하는 일회용 PostgreSQL 16 서비스에 마이그레이션과 시드를 적용하고 DB 권한 및 동시 정원 제한을 확인한다. 저장소 비밀값이나 운영 DB 연결을 사용하지 않는다. 인증 스키마는 테스트용 대역이므로 실제 GoTrue 로그인, Realtime 연결, Azure 배포 결과와 구분한다.
