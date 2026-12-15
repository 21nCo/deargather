# Retention enforcement

DearGather deletes data on the schedule the privacy notice states. The periods
are named in `RETENTION_POLICY` (`src/lib/server/retention-policy.ts`), and
`runRetention` (`src/lib/server/retention.ts`) enforces them in one bounded pass.

| Data | Removed | How |
| --- | --- | --- |
| RSVPs | 180 days after the invitation's last event ends | `pruneExpiredRsvps`, only while the invitation is unchanged since it was read |
| Invitations, with their guests, publish requests and photos | One year after the last event, and never sooner than 30 days after an emailed warning for that deadline | the warning is claimed on the row (`retention_warning_for`, `retention_warned_at`) before it is sent; removal deletes the row only if it is unchanged, then its files |
| Uploaded files no version uses | 30 days after upload | `reclaimUnusedMedia` with a 30-day minimum age |
| Files whose invitation is gone | next pass | orphan sweep over `media_files` |
| Sign-in codes and sessions | Created over 30 days ago and expired | AuthFn `pruneExpiredAuthRecords` |
| Closed-account exports | 90 days after closure | `purgeClosures` ([account closure](account-closure.md)); `finishClosures` first retries any final OAuth erasure that failed |
| Rate-limit windows | A day after they end | `sweep` |

Removing an invitation removes every file uploaded to it, even if another invitation links to one of them by address (as deleting it from the dashboard does). The unused-upload rule is different: a file a live page shows is never treated as unused.

Deadlines use the invitation's own time zone and the later of the draft and
published versions. An invitation whose content can't be read is kept.
Rescheduling moves the deadlines. A warning for an old deadline doesn't
count, so the host is warned again for the new one. A pass that first runs
after a deadline only warns. Removal follows 30 days later.

Each step is safe to repeat and to run beside another pass. A step that stops
at its limit sets `hasMore`. The invitation scan pages by id (50 invitations a pass by default, well inside a Worker's 1,000 D1 queries) and returns
`next` to continue from.

## Idle accounts

The notice says host accounts are removed after two years of inactivity. Sign-ins
are recorded in `host_activity` (AuthFn `afterSessionIssue`). Migration 0014
backfills existing hosts from their latest session or sign-up time. No account
can be idle for two years before December 2028. Removing idle accounts is not
built yet.

## Running it

Nothing calls `runRetention` on a schedule yet. The scheduled trigger is the
remaining step of DGR-11 and waits for FlowFn's bounded Worker job drain on
D1 (FLOW-14). Until then the rules above run only when called. The drill in
`src/lib/server/retention.test.ts` runs every boundary on synthetic data.
