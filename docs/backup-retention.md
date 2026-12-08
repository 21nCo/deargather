# Database backup retention

DearGather keeps the existing [Cloudflare D1 Time Travel recovery window](https://developers.cloudflare.com/d1/reference/time-travel/). Time Travel is always enabled and keeps recovery points for 30 days on Workers Paid. The window is set by Cloudflare's plan. This decision keeps production's current configuration.

## Privacy notice wording

> Our database provider keeps a rolling 30-day history so we can recover from service failures. That history may include information deleted from the live database. If a recovery restores deleted information, any new recovery points that include it may stay in the history for up to 30 days from when they were created.

This window applies to database records such as account details, invitation content, RSVP replies and media references. Uploaded photos and music are stored separately in R2. D1 Time Travel cannot restore the underlying R2 files.

## Recovering from a failure

D1 Time Travel overwrites the production database in place. Restoring to a point before a deletion can bring that record back.

1. Before starting the restore, put production behind a maintenance response that blocks guest and host reads and writes. Verify the public and host endpoints no longer serve database records. `READ_ONLY=1` still serves reads. Identify a reliable source for the records created, changed or deleted after the chosen restore point.
2. Record the pre-restore bookmark returned by the restore. Reconcile all later changes in order, including creations, updates and deletions. Verify the resulting records against the source, then check the restored media references in R2 and repair broken references.
3. Restore traffic once you have verified those checks. If you cannot verify them, keep the maintenance response active and use the pre-restore bookmark to undo the restore.
