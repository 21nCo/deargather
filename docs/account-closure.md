# Account closure and the 90-day export

A signed-in host closes their account at **Your account** (`/dashboard/account`) by typing
their email address. The page sends `DELETE /auth/account` with the AuthFn CSRF header and
`{"confirm": "<email>"}`. DearGather's route accepts only a browser session (not an agent
token) and a matching email, then hands the request to AuthFn.

## What happens

AuthFn (`authfn` 0.12) owns the account deletion. Before it deletes anything, it runs
DearGather's `beforeAccountDelete` hook (`src/lib/server/auth.ts`), which calls
`prepareClosure` in `src/lib/server/account-closure.ts`:

1. Record the closure in `account_closures` (state `exporting`), or reuse the row a failed
   attempt left.
2. Copy the export into the `MEDIA` bucket under `closure/<closure id>/`, through
   `@superfunctions/storage-r2` on the Workers R2 binding. Each file is indexed in
   `account_closure_files`:
   - `account.json`: the account record (the same fields as the live export), the closure
     time and the deadline;
   - `invitations/<id>/invitation.json`: draft and published settings with full RSVP data;
   - `invitations/<id>/rsvps.csv`: the RSVP CSV;
   - `invitations/<id>/media/<file>`: every original photo and music file.
3. Set the closure time and the deadline, 90 days later (state `exported`). A retried
   closure keeps both.
4. Remove each invitation's stored files and the invitation. RSVPs, guests and publish
   requests cascade.

Then AuthFn deletes the API keys (agent tokens), sign-in code challenges, sessions and the
user. `@authfn/oauth-provider` 0.5 erases the user's OAuth grants, tokens, codes, consents
and disconnect records (connected AI apps). The `afterAccountDelete` hook marks the closure
`closed` and emails a retrieval link through Cloudflare Email Service.

If any step before the AuthFn deletion fails, the request fails and the account stays.
The host is still signed in and can try again. Each attempt copies every invitation it
is about to remove. An invitation is removed only if nothing changed since it was
copied: no edit, publish, or reply added, changed or removed. One statement checks and
deletes, and a changed invitation is copied again first. A copied file is indexed before
its upload and marked complete after it, so cleanup always knows its key. An
invitation's `invitation.json` is written last, so it shows the whole invitation was copied.
One attempt at a time holds a closure (a lease in `account_closures`); a second attempt,
from another tab, is refused until the first finishes.

AuthFn's OAuth provider erases provider data after the user is deleted, but it only
reports a failure. DearGather runs the same erasure again before marking the closure
`closed`. If that fails, the closure stays `exported` and `finishClosures` retries it.

## Retrieval

The emailed link is `/closed-account/open#<secret>`. The secret is in the fragment, so it
never reaches server logs. The page posts it once. The server checks it against a SHA-256
hash in `account_closure_links` and sets an HttpOnly cookie scoped to `/closed-account`.
Links work for 24 hours and never past the export deadline. The former host can request a
new link at `/closed-account` with the account's email address. The answer is the same
whether or not the address has a closed account, and requests are rate limited per IP
and per address.

A link authorizes only the closures recorded for its verified email address. Downloads
(`/closed-account/files/<closure>/<path>`) are refused at and after the deadline, even if
cleanup has not run yet.

## Cleanup

`purgeClosures` removes, in bounded batches:

- exports at or after their deadline;
- copies that never completed and have had no retry for 7 days;
- expired retrieval links.

`runRetention` ([retention](retention.md)) calls it. Until that job runs on a schedule, expired copies stay in
storage, but nobody can download them.

## What is not in the copy

Guest address books, agent records, sessions and credentials, RSVP edit-token hashes and
the user row's internal metadata are left out, as in the live export
([host export](host-export.md)). Cloudflare's 30-day D1 history can still hold deleted
database rows ([backup retention](backup-retention.md)).
