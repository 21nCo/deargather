# DearGather legal copy for owner review

This draft is for the release that ships and verifies the product behavior below. The app pages and links are off by default and the draft pages are marked noindex. The owner sets the effective date, approves the wording and publishes the app and landing changes. Set the official production app's Wrangler variable `PUBLIC_LEGAL_PUBLISHED` to `"1"` in the release after verifying all publication conditions. Deploy the app before the landing footer. For a local preview, build first and run `pnpm preview --var PUBLIC_LEGAL_PUBLISHED:1`. Self-hosters should supply their own privacy notice and terms.

| Draft section | Evidence and publication condition |
| --- | --- |
| Operator and contact | The tron [21n company profile](https://app.notion.com/p/21n-company-profile-Phinative-Soft-Private-Limited-41ec4524d52e8123a30ed025fab67e9d) gives the legal name, CIN, registered office and privacy/legal email. Confirm someone monitors both email and postal requests and can verify account or RSVP control before answering. |
| Host account and sign-in | `src/lib/server/auth.ts` and `src/lib/server/mail.ts` cover emailed codes. `src/lib/server/publish-requests.ts` covers agent-request mail. The warning for scheduled deletion depends on [DGR-11](https://linear.app/21n/issue/DGR-11). |
| Invitation, invitee and guest data | `src/lib/invitation/schema.ts`, `src/lib/server/db/app-schema.ts`, `src/routes/[slug]/rsvp/+server.ts` and `src/routes/media/[...key]/+server.ts` define what we store and who can read it. The dashboard shows replies and exports CSV. |
| Security, cookies and processors | `wrangler.jsonc` and `src/lib/server/auth-app.ts` identify Cloudflare, sign-in, the RSVP browser token and agent authorization. `src/lib/server/limits.ts` covers network rate limits. Confirm how long diagnostic records persist. |
| Campaign measurement | [DGR-21](https://linear.app/21n/issue/DGR-21) covers PostHog and URL attribution. Verify both deployed workers and the exact event properties. Confirm the configured PostHog event retention, the scope of network metadata, and the process for rights requests about analytics IDs. Recheck that the site ships without ad tags before using the no-sale/no-sharing statement. |
| Host-connected agents | `src/lib/server/mcp/tools.ts` defines the tools. Check that connected agents cannot access guest phone numbers. |
| Scheduled deletion | [DGR-11](https://linear.app/21n/issue/DGR-11) and the owner’s Dec 8 decision set the five periods in the notice and the 30-day warning for invitation removal. Verify the full deletion drill before publishing. Confirm treatment of music, invitee lists, invitations with no dated event, and the start of the 30-day clock for code and session records. |
| Recovery copies | [DGR-13](https://linear.app/21n/issue/DGR-13) documents the deployed D1 recovery window in `docs/backup-retention.md`. Confirm the disposition of any copy from the production move. [Cloudflare D1 recovery docs](https://developers.cloudflare.com/d1/reference/time-travel/). |
| Access, deletion and export | [DGR-10](https://linear.app/21n/issue/DGR-10) and [DGR-12](https://linear.app/21n/issue/DGR-12) back same-browser RSVP removal and signed-in exports. [DGR-9](https://linear.app/21n/issue/DGR-9) and [DGR-51](https://linear.app/21n/issue/DGR-51) must ship before claiming account closure and verified 90-day post-closure export. |
| Rights, grievances and children | Confirm the operational request process and privacy contact. Have counsel review the notice and the host/guest roles. [MeitY DPDP Act](https://www.meity.gov.in/static/uploads/2024/02/Digital-Personal-Data-Protection-Act-2023.pdf), [California Privacy Protection Agency notice guidance](https://cppa.ca.gov/pdf/general_notices). |
| Terms | The current product is free and the repository publishes its software under AGPL-3.0. Confirm the 90-day shutdown notice and export procedure and the final acceptability, suspension and content-permission language. |
| Links and collection | Verify the homepage footer, manual and email-link sign-in, and the RSVP form on a real invitation. The live landing footer lives in `21nCo/21n/deargather-landing`. Confirm that no existing production invitation uses `privacy` or `terms` before deploying the app routes. |

## Questions for the owner

- What effective date should the notice and terms display? Who should be named for privacy grievances, and is the registered office staffed to handle postal privacy requests?
- What diagnostic and PostHog retention and data locations should the notice specify? How will requests about analytics IDs be verified and handled?
- What terms should govern host minimum age, advance notice for pricing or terms changes, liability, governing law and dispute venue? The draft leaves those clauses for approval.
- What is the final privacy language for minors, consent withdrawal and escalation under applicable law, and who owns the response workflow?
- Are the retention exceptions and backup copy from the production move resolved? Confirm them before publishing the notice.
