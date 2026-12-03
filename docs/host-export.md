# Host export engineering notes

The signed-in host export starts from an invitation the host owns at
`/dashboard/<id>/rsvps.csv?export=account`. The account JSON links to each
owned invitation's JSON, which contains its draft and published settings,
full RSVP data, and links to the existing RSVP CSV and paginated media index.
Media index pages link to the stored files as private attachments. Each link
requires a live host session and rechecks invitation ownership. The default
RSVP CSV URL keeps its existing behavior.

The invitation ID required by this route means an account with zero
invitations cannot use it. The export reads current data as each link is
followed. A file or invitation deleted during a download can disappear from
later requests. Credentials, RSVP edit-token hashes, account metadata, guest
address books and agent records are outside the payload.

## Dependency for the 90-day post-closure window

`DELETE /auth/account` currently returns 405. Invitations reference the AuthFn
user, RSVP rows cascade when an invitation is deleted, and the dashboard's
invitation delete action removes its R2 objects. The live export requires both
a current AuthFn session and an existing owned invitation. Even retaining the
bytes would leave a closed account unable to pass these checks.

[DGR-9](https://linear.app/21n/issue/DGR-9/host-account-deletion) needs a
closure record with an authoritative closure time and a reliable handoff to a
private, expiring copy of the export before destructive changes can make the
source unavailable. Retrieval must verify the former host's identity
independently of their revoked session and authorize access only to that
closure's data. [DGR-11](https://linear.app/21n/issue/DGR-11/scheduled-deletion-and-retention-enforcement)
needs to coordinate expiry with that handoff. A synthetic lifecycle test
should prove retrieval after closure, tenant isolation, denial at the
90-day boundary, and cleanup after expiry.
