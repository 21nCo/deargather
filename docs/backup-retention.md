# Database backup retention

DearGather keeps the existing [Cloudflare D1 Time Travel recovery window](https://developers.cloudflare.com/d1/reference/time-travel/). Time Travel is always enabled and keeps recovery points for 30 days on Workers Paid. The window is set by Cloudflare's plan. This decision keeps production's current configuration.

## Privacy notice wording

> Our database provider keeps a rolling 30-day history so we can recover from service failures. That history may include information deleted from the live database. If a recovery restores deleted information, any new recovery points that include it may stay in the history for up to 30 days from when they were created.

This window applies to database records such as account details, invitation content, RSVP replies and media references. Uploaded photos and music are stored separately in R2. D1 Time Travel cannot restore the underlying R2 files.

D1 Time Travel restores the database in place. A restore can bring back rows that were deleted after the chosen recovery point. Keep production reads and writes blocked until the recovery has been verified, including reapplying those deletions.
