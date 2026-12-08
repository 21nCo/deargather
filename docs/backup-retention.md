# Database backup retention

DearGather keeps the existing [Cloudflare D1 Time Travel recovery window](https://developers.cloudflare.com/d1/reference/time-travel/). Time Travel is always enabled and keeps recovery points for 30 days on Workers Paid. The window is set by Cloudflare's plan. This decision keeps production's current configuration.

## Privacy notice wording

> When we delete your information from our live database, a copy may remain in our database recovery history for up to 30 days. We use that history to recover from service failures.

This window applies to database records such as account details, invitation content, RSVP replies and media references. Uploaded photos and music are stored separately in R2. D1 Time Travel cannot restore the underlying R2 files.

## Recovering from a failure

A restore to a point before a deletion can bring deleted records back. Keep the restored data out of live use until deletions after the restore point have been identified and reapplied. If the team cannot verify them, resolve that gap before reopening the restored database for guest or host traffic.
