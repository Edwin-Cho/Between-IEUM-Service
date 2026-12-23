# Database proposals

SQL for the 12 findings of the Supabase audit. **Nothing here is applied automatically.** The files are deliberately not in `supabase/migrations/`, and none has been run on a Supabase project. They extend the team's `001` and `002`, which stay unchanged.

| Proposal | Audit findings | What it does | Effect on the team's app |
|---|---|---|---|
| `01_integrity` | 2, 3, 4, 5, 6, 9 | One decision at a time per meeting, allowed status changes only, seat limit as a constraint, cancelling instead of deleting, request history, times set by the database | None |
| `02_privacy` | 7, 8 | Own profile only, nicknames for people you have a reason to know, participants visible only to those involved, no nickname from an email address | **Needs `team/2-adapter.patch` first** |
| `03_activity` | none (new features) | Notices, bookmarks, unread chat, one combined request | None |
| `04_analytics` | 10 | Checks, trims and limits usage events | Search places and referrers are no longer stored |
| `05_safety` | none (new features) | Block, report, and limits against flooding. Needs 02 | None |
| `06_leaving` | none (new feature) | Deleting an account: guests of coming meals are told, past meals stay for the others without the person. Needs all others | None. Meant to apply as well when an account is deleted in the Supabase dashboard, which nobody has tried yet |
| `07_terms` | none (new feature) | Remembers who confirmed the minimum age and agreed to which version of the terms. Takes questions to the people who run IEUM and shows their answers in the app. Every night it deletes closed reports and answered questions after 90 days, and request history and usage events after 180 days. Needs all others | None. Visits on Insights older than 180 days are no longer counted |

Finding 1 is `team/1-previews.patch`: pull request previews always use sample data. Both patches fit all current branches: `git apply --ignore-whitespace ieum-review/database/team/1-previews.patch`. Findings 11 and 12 are in `../supabase.ts`, `../server.ts` and `team/2-adapter.patch`.

## How the rules hold

- Every rule sits in a trigger, constraint, column right or access rule, so a direct API call meets it too. The team's three functions are replaced, not stacked.
- A change to a request locks its meeting row first, then reads the seats. Changing seats and cancelling lock the same row.
- Notices are written by triggers in the same transaction as the change. A failed change leaves none, and a repeated one adds none.
- The rules for reading look up the caller's own meals once per statement. Asking per row took 4 seconds for the once-a-minute check in a database with 40,000 messages. Now it takes 10 ms (local measurement).
- Seat counts are public in `meetings.confirmed_count`. Visitors can still read bare `(meeting, CONFIRMED)` rows, which the current adapter counts. They never see who it is.
- Realtime stays on `messages` only.

## Known limits

- Limits on usage events stop one browser or script. A large attack from many addresses needs limits in front of the database or a CAPTCHA. Such an attack can also use up the visitors' shared limit, so real visits go uncounted for that time.
- A block does not keep two people out of a third person's meal. They see each other's names once both are confirmed.
- One account can send 30 messages a minute, have 20 open meals and apply 60 times an hour. The numbers are in `05_safety`.
- Before `06`, deleting the account of a host removes their meals without telling the guests. With `06` they are cancelled with a reason.
- Someone who deletes their account in the same moment as another person blocks them could still meet a deadlock error (`40P01`). Nothing is half done, and trying again works. Applying and approving at the same moment were tested on real Supabase and never fail this way.
- After `06`, a profile without a login belongs to someone who left. It is called 탈퇴한 이웃. The dashboard's "soft delete" is only a mark on the login and removes nothing.
- `07` uses `pg_cron`. [Supabase supports it](https://supabase.com/docs/guides/cron/install), but no page was found that promises it for the free plan, and [one free user reported](https://github.com/orgs/supabase/discussions/37405) that jobs stopped. So look at the runs after the first nights. Without it the file still applies, with a warning, and somebody has to run `private.purge_old_records()` every day. A free project that is paused deletes nothing until it runs again. The dashboard shows the runs under Integrations → Cron.
- The database does not refuse people who have not agreed to the terms. The app asks them before anything else.

## A weakness in the live schema today

Any signed-in person can save a meal dated `infinity` or in the year 290000 with one direct API call. The team's date functions throw on such a date, and their app has no error boundary, so the list would go blank for everyone. Found on a local copy of `001`, not tried on the shared project. `01` closes it. To close only this one now, after checking that no such meal exists:

```sql
alter table public.meetings add constraint meetings_meet_at_check check (meet_at < '2100-01-01') not valid;
```

## Applying them (team decision, with a backup)

1. Export the database. The free plan has no automatic backups.
2. Check that the live schema matches `001` and `002`. Nobody has compared them yet. Then run these. The first must return no rows:
   ```sql
   select m.id from meetings m join meeting_participants p on p.meeting_id = m.id and p.status = 'CONFIRMED'
     group by m.id having count(*) + 1 > m.max_participants;
   select count(*) from messages where btrim(content) = '';
   select nspname from pg_namespace where nspname = 'private';
   ```
3. `team/1-previews.patch`, then `01`, `03`, `04`.
4. Publish `team/2-adapter.patch`. It also works before `02`. Tabs left open on the old version show 0 guests after `02` until they are reloaded.
5. `02`, then `05`, `06` and `07`. Offer reporting only when `MODERATION.md` is met.

Each file is one transaction, so it applies completely or not at all.

## Going back

Run the file with the same name in `rollback/`, newest first: `07`, `06`, `05`, `04`, `02`, `03`, `01`. A wrong order stops without changing anything. The tests compare the result with the original schema.

| Undoing | Loses | Stays changed |
|---|---|---|
| `07` | Who agreed to which terms, and all questions with their answers. Old records are no longer deleted | `pg_cron` stays installed |
| `06` | What people who left still shared: past meals they hosted, their seats in past meals | |
| `05` | Blocks and reports | |
| `04` | | |
| `03` | Notices, bookmarks, read positions | |
| `02` | | Nicknames that came from an email address stay `이음러` |
| `01` | Cancellation reasons, request history | Cancelled meetings stay closed. Projects with open default rights keep only the rights `001` names |

## Tests

PGlite lives outside the repository. Set `IEUM_PGLITE` to the folder that contains it if that is not `../.dbtest`.

```
node --test ieum-review/tests/database-rules.test.mjs      rules and access, as visitor and as members
node --test ieum-review/tests/database-upgrade.test.mjs    existing data, rollback, and the original problems
node --test ieum-review/tests/database-api.test.mjs        the team's adapter and this app's data layer on top
node --test ieum-review/tests/live.test.mjs                the live build in two browsers, from sign-up to a cancelled meal
```

They use one connection and a copied login function, so they say nothing about simultaneous actions, real login or live chat. `tests/integration/` checks those on a separate test project that `build-test-project.mjs` prepares, and refuses every other project:

```
supabase.test.mjs   people acting at the same moment, access through the real API, sessions, live chat
emails.test.mjs     sign-up codes, resend, password reset (Supabase on this computer only, it reads the test inbox)
journey.test.mjs    the live build in two and three browsers with real login, emails and live chat (the same)
leaving.test.mjs    deleting an account while others apply or approve (the same)
```

All of them pass on Supabase running in Docker (PostgreSQL 17). Supabase's online service and delivery to a real mailbox are not tested.

The screens themselves run on the test project with `node node_modules/vite/bin/vite.js build --config ieum-review/live.config.mjs --outDir <folder outside the repository>`. That page refuses every project without the test mark.

The restaurant map appears only when `test-project.env` also has `IEUM_KAKAO_KEY`, the JavaScript key of a Kakao app with 카카오맵 switched on and this page's address registered. Without it the map page says that it is being prepared, and the page cannot reach Kakao at all. Never use a REST or admin key there. The key works only on the registered address, so serve the page there (`http://localhost:43191` for the test app). The tests use a stand-in (`tests/map.test.mjs`). With the real key the map was checked once in Chromium on a computer on 23 December 2026, not yet on phones or on a public address.

Run the suites on a new, empty test database. Each run makes many applications, and IEUM allows 60 an hour for one person.

## Settings a real project needs

- Email templates for sign-up and password reset: the two files in `emails/`. Codes are typed in, so both need `{{ .Token }}`. Since June 2026, new free projects can only edit templates with their own mail service.
- "Confirm email" on, and automatic confirmation of phone numbers off. Otherwise signing up tells anyone whether an address has an account.

## Live chat says "connected" too early

After a quiet time Supabase reports `SUBSCRIBED` at once, but passes messages on only 1 to 2.6 seconds later (measured on Supabase in Docker). A message sent in between never appears in a chat that is already open. The team's adapter treats `SUBSCRIBED` as live, so its chat has the same gap. The fix is in `supabase.ts`, `subscribe`: wait for the `system` message with `extension: 'postgres_changes'` and `status: 'ok'`, then read the messages again.
