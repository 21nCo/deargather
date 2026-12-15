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

## After account closure

Closing the account keeps a private copy of this export for 90 days, retrievable without a
session through an emailed link. See [Account closure and the 90-day export](account-closure.md).
