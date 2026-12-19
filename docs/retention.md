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
`next` to continue from. A dependency can throw a `LeftForLaterError`
(`src/lib/server/left-for-later.ts`) to stop a step without failing it; the
pass counts it in `leftForLater` and sets `hasMore`.

## Idle accounts

The notice says host accounts are removed after two years of inactivity. Sign-ins
are recorded in `host_activity` (AuthFn `afterSessionIssue`). Migration 0014
backfills existing hosts from their latest session or sign-up time. No account
can be idle for two years before December 2028. Removing idle accounts is not
built yet.

## Running it

[FlowFn](https://www.npmjs.com/package/@flowfn/core) runs retention as queued
jobs on the `dev` and `production` environments. Each pass is a job in the
FlowFn queue `retention`, stored in D1 (the `flowfn_jobs` table, migration
0015). The Worker entry, `worker/entry.js`, is SvelteKit's built handler plus
`scheduled()` (`src/lib/server/retention-jobs.ts`), and two Cron Triggers
call it (`triggers` in `wrangler.jsonc`):

- At 03:17 UTC a run starts: its first pass is queued with the id
  `<date>:1`. If the last run still has a pass queued or running, that run
  continues instead and no new one starts; nor does a second run on the same
  UTC date.
- Every invocation, at 03:17 and every 10 minutes, drains one pass with
  FlowFn's `drainOnce`. FlowFn claims it under a lease (one conditional
  `UPDATE`, so two invocations never run the same pass), renews the lease
  while it runs and records the result. A pass claimed but not started within
  the invocation's first minute goes back to the queue.

A pass calls `runRetention` with the current time and its place in the
invitation scan. If it stops at a limit (`hasMore`) it queues the next pass,
`<date>:<n + 1>`, which continues after `next`. A later invocation runs it,
and the run ends with the first pass that leaves nothing to do. A run has at
most 144 passes (a day of invocations, or 7,200 invitations); past that it
ends, logs a warning, and the next day's run starts over from the first
invitation. One pass per invocation keeps an invocation well inside the
Workers limits: a pass makes up to about 500 of the 1,000 D1 queries an
invocation may make.

A pass in which any step or warning failed still queues the next pass if it
moved the invitation scan on, then fails, and so does the invocation. FlowFn
tries a failed pass twice more: it becomes ready at least 15 minutes after the
first failure and 30 after the second, and runs on a later invocation (each
invocation runs one ready pass, oldest queued first, so it may wait for
others). Every step is safe to repeat, and queueing the next pass again keeps
the one already queued. A
failed pass that didn't move the scan on (its page couldn't be read, or the
scan had ended and a failing step still reported more) queues no next pass:
its retries do that work, and if they fail too the run ends and the next day's
run starts over. A pass whose invocation stopped while running it, or that lost
its lease, is run again once its lease runs out, and fails for good (failing
that invocation) if that happens twice. Finished passes are kept at least a
week, and removed when a new run starts. A pass's log line and stored result
carry counts only. Nothing runs, and nothing is queued, while `READ_ONLY` is on. The
run needs the Workers Paid plan: Workers Free allows 50 D1 queries per
invocation.

To run it against dev's data, build, start `wrangler dev --remote --env dev
--test-scheduled` and request `/__scheduled?cron=17+3+*+*+*` to start a run and
drain its first pass, then `/__scheduled` for each further pass. Once that
day's run has started (dev's own trigger starts it at 03:17 UTC), the start
does nothing until the next UTC day, and `/__scheduled` only drains what is
queued. The drill in
`src/lib/server/retention.test.ts` runs every boundary on synthetic data, and
`src/lib/server/retention-jobs.test.ts` covers the queue.
