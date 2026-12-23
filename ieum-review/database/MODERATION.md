# Reports and questions

## Answering questions

People write under 문의하기, with or without a login. IEUM has no public email address, so this is the only way to reach you. Look once every working day:

1. Supabase dashboard → Table Editor → `inquiries`, filter `state` = `open`.
2. Write the reply into `answer` and save. Nothing else needs to be filled in.
3. The person sees it on the same page. Someone with an account also sees "새 답변" in their profile. A correction counts as new.

- Nobody is told by email that a question arrived or was answered.
- `privacy` questions have a legal limit of ten days. `appeal` questions go to the person who did **not** decide about the report.
- Never ask for a password. A visitor cannot prove who they are, so change nothing about an account because a visitor asks for it.
- One person can send five questions a day, all visitors together thirty an hour. Someone could use up the visitors' limit on purpose. People with a login can still write then.
- Questions are deleted 90 days after the answer. An open one stays, so answer every one.

# Before reporting is offered to real people

`05_safety.sql` stores reports. It does not handle them. Offering a report button that nobody reads is worse than none, so these come first.

| Needed | Why |
|---|---|
| Two named people who read reports, and a stand-in | One person cannot judge a report about themselves |
| A promised answer time, for example one working day | People meet strangers here |
| A text beside the button: danger now means calling 112 | A report is not an emergency call |
| The privacy notice in force. Its draft (`../Legal.tsx`) names reports, the copied message and how long they are kept | A report is personal data about someone else |
| A list of measures: note, warning, removal from a meal, account closed | The same behaviour should have the same result |
| A way to object, answered by the other person | Reports can be wrong or malicious |
| A minimum age. **Built:** 19, confirmed at sign-up and saved by `07_terms` | The app arranges meetings between strangers |

## Who sees what

| | Reporter | Reported person | Other members | Moderators |
|---|---|---|---|---|
| That a report exists | Own ones | Never | Never | All |
| Meal, reason, status, date | Own ones | Never | Never | All |
| Who is reported, details, copied message, note | No | Never | Never | All |
| That someone blocked someone | Own blocks | Never | Never | All |

- A blocked person sees a declined request or "you cannot apply now". Neither says why. They could still guess.
- A block prevents new meals together. It does not end a confirmed seat, so the screen must offer leaving or removing separately.
- Only administrators of the project can read reports today, in the Supabase dashboard. There is no moderator role or screen. Access there is access to everything, so keep it to the two people.
- Reports outlive a deleted account, without its name. The copied message stays. Several reports about the same person stay together under the number of 탈퇴한 이웃, but a new account of that person is not recognised. Closed reports are deleted after 90 days (`07_terms`). That period starts when the status becomes `resolved` or `dismissed`, so close every report.
- One person can send ten reports a day. The same open report is stored once.
