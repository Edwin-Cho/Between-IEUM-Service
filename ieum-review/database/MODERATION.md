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
