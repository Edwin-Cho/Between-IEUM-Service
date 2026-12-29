# IEUM interaction and usability QA

## Design rules

- Motion must communicate a real state change: navigation selection, action press, entry of a newly received message, a confirmed request, an actual draw result, or loading. Never fabricate typing, receipts, popularity, live availability, success, or progress.
- Short motion with stable layout; keyboard-visible focus, semantic controls and announcements; honor `prefers-reduced-motion` including programmatic scrolling. Avoid infinite decorative animation and forced scroll while reading.
- Preserve user input and expose recovery on appropriate failures. Keep account and room scopes isolated. Do not re-send an ambiguous chat request automatically.
- Validate on narrow mobile and desktop, including actual browser actions instead of screenshots alone. Synthetic fixture, mock data and real external provider results are distinct; do not claim production verification from mocks.

## Review areas

| Flow | Defect class / acceptance evidence |
|---|---|
| Home and navigation | Selection moves with real filter/route, first meeting visible on mobile and desktop, no false empty state during reload, reduced motion. |
| Menu draw | Real selected menu determined once, controlled reel/deceleration/reveal, selected item matches result; reduced-motion and navigation cancellation. |
| Meeting create/detail | Explicit venue text and manual coordinate or ID-only link; location reload/detail marker; clear validation, request/response feedback. See meeting-location-kakao.md. |
| Profile | Preview, explicit upload/change/remove and account isolation; Chrome's canvas color-profile chunk removed before strict static WebP validation. See profile-avatar-release.md. |
| Chat and matches | Animate new messages only; preserve history and reading position, truthful sending/failure, keyboard input and reduced motion; participant action status follows the actual operation. |
| Restaurants, promotions, support | Accessible state changes, selected/filter summaries, confirmation for consequential actions, responsive and honest loading/error/fallbacks. |
| Insights | Snapshot versus live semantics and actual refresh status. |
| Common UI | Consistent buttons/chips, modal focus and inert background, alerts, layout stability, reduced motion. |

## Follow-up release checks

- Live Kakao SDK key/domain and actual search results; no provider result storage. Actual Supabase migration and isolated Storage authorization, MIME/size, public file behavior and cleanup tests; never run against production just to test. See dedicated release docs.
- Real Supabase Realtime with two authenticated accounts: reconnection, delayed receipt, failed send and session switch. Current mock simulation does not prove production transport or delivery receipts.
- Large message history requires a separately designed cursor/pagination contract; default backend row limits are not a complete message-history strategy. Ambiguous sends need a future idempotency contract rather than blind auto-retry.
- Screen reader, touch hardware, low-performance devices, and real user usability feedback are additional release checks; no professional design or accessibility certification claimed.

## Local verification (2026-12-29)

- Lint, type check, production build: pass; bundle-size warning remains (main bundle ~643 kB minified).
- Node regression: 84/84. Browser Chrome mock: 32/32; separate deterministic mocked Kakao SDK: 5/5, external provider requests blocked.
- Isolated PGlite SQL: location-pin 32/32; avatar metadata/RLS 40/40 plus 2 fail-closed cases. This is not a live Supabase project.
- npm audit: 0 advisories at verification time; not a guarantee of security.
