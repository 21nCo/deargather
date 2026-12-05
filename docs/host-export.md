# Host export engineering notes

The signed-in host selects **Export account data** from the dashboard to
download `/dashboard/account.json`. The account JSON links to each
owned invitation's JSON, which contains its draft and published settings,
full RSVP data, and links to the existing RSVP CSV and paginated media index.
Media index pages contain the public invitation media path and a separate
private export download link. Export download links include the origin so they
can be followed from saved JSON files. Each export link requires a live host
session, and invitation and media downloads recheck ownership. The default
RSVP CSV URL keeps its existing behavior.

The export reads current data as each link is followed. A file or invitation
deleted during a download can disappear from later requests. The host record
includes the account ID, email, verification time and timestamps. Credentials,
sessions, RSVP edit-token hashes, the user row's internal metadata, guest
address books and agent records are outside the payload.

## Dependency for the 90-day post-closure window

[DGR-51](https://linear.app/21n/issue/DGR-51/keep-host-exports-available-for-90-days-after-account-closure)
tracks the post-closure export and verification.

`DELETE /auth/account` currently returns 405. Invitations reference the AuthFn
user, RSVP rows cascade when an invitation is deleted, and the dashboard's
invitation delete action removes its R2 objects. The live export requires a
current AuthFn session, and invitation downloads also require an existing owned
invitation. Retention alone leaves a former host unable to use those routes.

[DGR-9](https://linear.app/21n/issue/DGR-9/host-account-deletion) needs a
closure record with an authoritative closure time and a reliable handoff to a
private, expiring copy of the export before destructive changes can make the
source unavailable. Retrieval must verify the former host's identity
independently of their revoked session and authorize access only to that
closure's data. [DGR-11](https://linear.app/21n/issue/DGR-11/scheduled-deletion-and-retention-enforcement)
needs to coordinate expiry with that handoff. A synthetic lifecycle test
should prove retrieval after closure, tenant isolation, denial at the
90-day boundary, and cleanup after expiry.
