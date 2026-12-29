# Discovery and recommendation follow-up: acceptance criteria

## User flows

1. Home: search, menu pills, recruitment status directly below menu pills, region and a calendar date filter. Avoid duplicate menu/status controls; date choice is an actual filter, not only visual. Selected state and clearing should be obvious. Preserve URL query, reload/back behavior, filter combination, loading/empty/error distinctions and a visible first meeting on mobile/desktop.
2. Calendar: month navigation, day selection, clear/all dates and keyboard navigation; invalid date parameters must not roll into another month. Retain the existing device-local date contract consistently with meeting creation, card formatting and repository date filtering (KST on a Korea-configured device). Standardizing the application to a fixed timezone for overseas devices is a separate data-contract change, not part of this UI follow-up.
3. Recommendation: separate menu-only draw from nearby restaurant recommendation. Menu-only mode must not request location. Nearby mode requires an explicit location action, explains purpose/provider transmission, and is honest about permission denial, unavailable provider, no result and retries. Keep actual distance vs walking-distance claims distinct. Existing demo fixtures are not real businesses.
4. Filter motion: selection indicators move to real selected options, not artificial progress. Preserve keyboard interaction, focus, responsive layout and reduced-motion preference. No result should be presented as fresh while an asynchronous request is still pending.

## Privacy / external provider boundary

See `meeting-location-kakao.md`. Do not persist or forward provider result names, addresses, coordinates, phone numbers, or raw response into storage, drafts, analytics, or URL. Only canonical numeric place identifiers can link to a meeting form for live results; synthetic demo references use app-defined IDs, never pretend to be real. Device coordinates remain ephemeral and transmitted for a user-initiated provider query only. Mode switches, new requests and navigation must reject stale responses. Production must not silently display demo restaurants when the provider is missing. Real key/domain/quota and staging service testing are separate release checks.

## Regression coverage

Run `npm run lint`, `npm test`, `npm run build`, `npm run test:e2e`, and `npm run test:e2e:map`. The Kakao fixture suite must intercept external requests; local browser permissions use synthetic positions/denials, not the operator's real whereabouts. Include desktop/mobile, previous PR #9 flows and motion-reduced cases.

## Verified fixes

- Date/status selection and displayed cards agree; calendar handles leap-year and month boundaries, local day, keyboard focus, shared URL and back navigation. Existing device-local date contract unchanged.
- 1440px first-card placement regressed when introducing the status row; wide desktop brand header compacted, retaining full first-card visibility at 360/390/768/1440px.
- A delayed geolocation callback after route navigation could initiate the SDK before unmount. Real router navigation state now immediately aborts and invalidates callbacks; delayed lazy route and in-flight SDK initialization cases are regression-tested. Account/mode changes also invalidate responses.
- Kakao fixture suite 11/11; Node regression 91/91; lint/build successful and npm audit showed zero known vulnerabilities. Actual Kakao key and production device geolocation are not verified.
- Final full Chrome mock suite 41/41, separate Kakao SDK fixtures 11/11 (52 total browser tests). No live provider calls or actual user coordinates.
