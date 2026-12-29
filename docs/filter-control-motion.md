# Filter control motion and consistency follow-up

The earlier filter follow-up applied selection markers and result summaries, but did not change the native popup UI of the individual selection controls. This correction targets the controls themselves, not more result summaries.

| Interaction | Acceptance |
| --- | --- |
| Home region | Open visibly animated options, select a real region, reflect selection and query, clear to all regions; date calendar and existing URL/history unchanged. |
| Restaurant search district | Same interactive control, select actual district, update district/search results, no unsolicited geolocation; current-location option retains existing behavior. |
| Promotion menu category and benefit type | Both controls use the same visible selection feedback; real results and active tokens update; clear/reset and disclosure remain keyboard operable. |
| Restaurant pills | Same coral 3px centered underline below each selected pill, same shape/easing/timing as Home, including wrap and keyboard/reduced motion behavior. |

Popup must remain visible outside scrolling/clipping card containers, fit 360px mobile and desktop, close on dismissal, preserve focus, and support keyboard with genuine selected state. Do not alter native required selects used in other forms. Browser tests must click and use the actual custom popup rather than programmatically set its state. Check reduced motion is honored. Existing data filtering and provider/privacy behavior stay unchanged.

Verified visual pass: all four dropdowns opened at 390px; restaurant underline and promotion popup checked at 390px and 1440px. The independent browser test compared Home and restaurant computed pseudo-element color, size, position, transition duration/easing and selected indicator geometry. All four filters changed actual fixture records; keyboard cancel/apply, selected value accessible description, viewport clipping, reduced motion, and manual same-district reselection canceling a pending geolocation response were tested. The actual provider service remains outside these fixtures.

Final: lint and production build successful, Node 91/91, Chrome mock 48/48, Kakao SDK fixture 11/11, known package advisories 0 at audit time. No real location or external provider credentials used.
