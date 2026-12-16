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

A Cron Trigger runs retention once a day at 03:17 UTC on the `dev` and
`production` environments (`triggers` in `wrangler.jsonc`). Their Worker entry,
`worker/entry.js`, is SvelteKit's built handler plus `scheduled()`
(`src/lib/server/scheduled.ts`).

A run calls `runRetention` with the current time, pass after pass, following
`next` while `hasMore`. A Worker invocation may make 1,000 D1 queries; a run
counts its queries and allows itself 950. It starts no new pass after 10
passes, after 5 minutes, or once another pass might not fit (it keeps 500
queries, or the heaviest pass so far if that is more, in hand). Past 950 it
refuses further queries. `runRetention` counts work stopped that way as left
for later (`leftForLater`, `hasMore`), not as failed, and the next run does
that pass's page of invitations again (every step is safe to repeat).
Whatever is left waits for the next day: the invitation id to continue after
is kept in the `CACHE` KV namespace under `retention:next-invitation`. A run
that fails, in which any step or warning fails, or that can't read or record
that id logs an error and fails the invocation. The run's summary line carries
counts and timings only. Nothing runs while `READ_ONLY` is on. The run needs
the Workers Paid plan: Workers Free allows 50 D1 queries per invocation.

This timer is temporary (DGR-59). FlowFn's bounded Worker job drain on D1
(FLOW-10, FLOW-14) will run this work once it is released, and DGR-60 then
replaces the timer.

To run it once against dev's data, build, start `wrangler dev --remote --env dev
--test-scheduled` and request `/__scheduled`. The drill in
`src/lib/server/retention.test.ts` runs every boundary on synthetic data.
