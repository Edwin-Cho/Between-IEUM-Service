# IEUM app: start here

For people and their AI assistants. IEUM is finished in this folder: every screen, the database rules and the tests. **Do not build it again and do not read all of it. This page is enough to run and publish it.** Answer people in their own language, usually Korean.

## 1. See it

Needs Node 24 and this whole repository.

```
npm ci
npx vite ieum-review --config vite.config.ts
```

Open the address it prints. This is the demo: invented people and meals, no account, no server. Tap the name at the top right to become someone else and see the other side. `localhost` works only on the computer that runs it.

## 2. Open it on phones, without changing the live site

The team's hosting makes a preview website for every pull request. That gives an https address that phones can open and install. Anyone with the address can open it, and Azure's free plan allows three previews at once.

1. Make a branch from this one, and apply both patches:
   ```
   git apply --ignore-whitespace ieum-review/database/team/1-previews.patch
   git apply --ignore-whitespace ieum-review/database/team/3-site.patch
   ```
   The first makes previews use sample data only, so never leave it out. The second publishes this app instead of the old screens.
2. Open a pull request to `main`. **Do not merge it.** The hosting posts the address of the preview there.
3. Android: open it in Chrome, menu, 홈 화면에 추가. iPhone: open it in Safari, share, 홈 화면에 추가.

## 3. Make it the real site

Only with the team lead, in this order. It replaces the old screens. Accounts and meals stay.

1. **Texts and people.** Fill the gaps in `terms.ts`. Agree who reads reports and questions, see `database/MODERATION.md`. Have both legal texts checked.
2. **Backup.** Export the database and run the checks in `database/README.md`, "Applying them", steps 1 and 2.
3. **Database.** In the SQL Editor of the team's Supabase project, run `database/proposals/01` to `07`, one file after the other. Do step 6 right after, because the old screens show 0 guests from `02` on.
4. **Emails.** In Supabase, connect a mail service, use both templates in `database/emails/`, and keep "Confirm email" on. Without it, nobody outside the team gets a code.
5. **Map (optional).** Add the JavaScript key of a Kakao app as the GitHub secret `VITE_KAKAO_KEY`, and register the site's address in that app. Without it, the map page says that it is being prepared.
6. **Publish.** Merge the pull request from part 2. The site then uses the settings the team already has (`VITE_DATA_SOURCE=supabase`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`).
7. **Check** with two people: sign up, apply, approve, chat, cancel.

To go back, revert the merge, then run the files in `database/rollback/`, newest first. That also removes what they stored.

To try the real app first, use a new, empty Supabase project: run both files in `supabase/migrations/`, then `01` to `07`, put its address and public key in `.env.local` with `VITE_DATA_SOURCE=supabase`, and run `npx vite --config ieum-review/release.config.mjs`.

## 4. Rules

- Never put a `service_role` or secret key into the code, GitHub or a chat. The app needs only the public key.
- Never run the tests or sample data on the live database.
- This repository is public. Do not write about open weaknesses of the live site here, in issues or in pull requests.
- Do not edit the team's `src/`. This app imports its design, types and Supabase adapter from there.

## 5. To change something, open only this

| What | File |
|---|---|
| Menu, addresses | `main.tsx`, `navigation.ts` |
| Home, search, details · Map, saved | `Discover.tsx` · `Places.tsx`, `Restaurants.tsx` |
| Create · My meals, chat · Profile, insights | `Create.tsx` · `Gatherings.tsx` · `Profile.tsx` |
| Login · Report and block · Contact · Terms | `Account.tsx` · `Safety.tsx` · `Help.tsx` · `Legal.tsx`, `terms.ts` |
| Looks | `Review.module.css`, `Shared.tsx` |
| Demo data | `fixtures.ts`, `mock.ts` |
| Real data | `server.ts`, `supabase.ts`, `contracts.ts` |
| Building for the website | `release.config.mjs`, `live.ts` |
| Database | `database/README.md` |

Tests are in `tests/`. How to start them is at the top of `tests/helpers.mjs` and in `database/README.md`.
