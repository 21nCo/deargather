<img src="https://cdn.21n.org/deargather/social/v1/github/banner.png" alt="DearGather: Invitations your family will open twice" width="100%">

# DearGather

Beautiful, interactive invitation websites for weddings, engagements and other family celebrations, starting with Indian weddings. A host (or an AI agent through MCP) picks a template, fills in names, functions, venues, photos and music, previews it live, publishes one link for WhatsApp, and collects RSVPs per function.

Live at **[deargather.co](https://deargather.co)**. See a [sample invitation](https://deargather.co/sample-meera-weds-karthik) (a fictional couple).

- Four templates (Cinematic, Floral, Traditional, Minimal) on one content schema, with palettes, custom colours and fonts, and animation that respects reduced motion
- Invitation text (names, functions, venues, story, welcome and closing) in English, Spanish and nine Indian languages. Guests see their preferred browser language when the host offers it and can switch with a tap.
- Per-function RSVPs with plus-ones and meal choices, a host dashboard and CSV export
- Link-preview images, QR codes and a WhatsApp share message
- An MCP server, so an AI agent can build an invitation; publishing always needs the host

## Stack

- SvelteKit 3 (Svelte 5 runes) + Tailwind 4, `@sveltejs/adapter-cloudflare`, running as a Cloudflare Worker
- D1 (data), R2 (photos and music), KV (published-page cache)
- zod schema for invitation content, shared by templates, the editor and the MCP server
- Drizzle ORM on D1 (`src/lib/server/db/`); migrations in `migrations/`
- Host sign-in with `authfn` + `@authfn/email-otp` (6-digit code or one-tap link by email), sessions in D1, emails via Cloudflare Email Service
- MCP server on `@mcpfn/core`; OAuth sign-in for MCP clients served by AuthFn's OAuth provider (`@authfn/oauth-provider`), its tokens checked at `/mcp` with `@mcpfn/auth`; personal agent tokens as authfn API keys (`@authfn/api-keys`)

## Layout

```
src/lib/invitation/   content schema, i18n, time zones, calendar (.ics/Google), countdown, shared UI
src/lib/templates/    one folder per template + registry; shared/ holds the data view, music and opening-gate helpers every template uses
src/lib/server/       auth, database, invitations, mail, sample invitations, slug rules
src/routes/[slug]/    public invitation page (?lang=te, ?gate=0 to skip the opening gate); samples at /sample-meera-weds-karthik(-floral|-traditional|-minimal) and /sample-avery-and-jordan
src/routes/login/     email sign-in (code entry + one-tap link at /login/verify)
src/routes/dashboard/ host dashboard: create, publish/unpublish, delete; /dashboard/[id]/edit is the editor
src/routes/api/       JSON endpoints (PUT /api/invitations/[id] autosaves the draft, version-checked; POST …/media uploads a photo or music file to R2)
src/routes/media/     serves uploaded files from R2 (immutable, byte ranges)
src/lib/editor/       editor form components (localized fields, sections)
src/routes/preview/   owner-only preview of the working draft (?embed=1 receives live edits from the editor)
src/routes/auth/      authfn routes (/auth/otp/send, /auth/otp/verify, /auth/sign-out, …)
static/seed/          sample media (credits in static/seed/CREDITS.md)
```

## Develop

Needs Node.js 22 (22.17 or later; CI uses 22) and pnpm 12 (`npm install -g pnpm@12.18.0`, the version in `package.json`; Corepack works only from version 0.34.5). Local development needs no Cloudflare account: Wrangler simulates D1, R2, KV and the Worker.

```sh
pnpm install
pnpm db:migrate:local   # apply D1 migrations to the local database
pnpm dev            # vite dev server
pnpm check          # wrangler types --check + svelte-check
pnpm test           # vitest
pnpm build && pnpm preview   # production build on local workerd at :4173
```

Sample invitations include the fictional Hyderabad wedding at `/sample-meera-weds-karthik` and Chicago wedding weekend at `/sample-avery-and-jordan`.

Locally, sign-in codes are printed to the terminal (`[dev mail] … code=…`) instead of being emailed (`EMAIL_DELIVERY=log`), and the RSVP form uses Cloudflare's always-pass Turnstile test key.

### Brand files

The logo, favicons, the home page's link-preview card and the host pages' colours come from a pinned version of the DearGather brand kit ([deargather/brand](https://cdn.21n.org/deargather/brand/)), not from files in this repository. `scripts/brand.mjs` (run by `pnpm dev`, `pnpm check`, `pnpm test` and `pnpm build`, or alone as `pnpm brand`) downloads them, checks each against the SHA-256 the pinned `files.json` lists, and writes `static/brand/`, `static/favicon.ico`, `src/lib/brand/host.css` (the host pages' colours) and `src/lib/brand/colors.ts` (the same colours as values, for HTML email), all git-ignored. Downloads are cached in `node_modules/.cache`, so it needs the network once per version. `DEARGATHER_BRAND_DIR=<folder>` reads the files from a local folder instead; the checksums still have to match. To move to a new version, change `VERSION` and `FILES_JSON_SHA256` in `scripts/brand.mjs`.

`pnpm check:brand` (also in CI) fails if a brand file is committed or host-facing code (host pages, `src/lib/ui/`, `src/app.html`, host emails) hard-codes a brand colour; use the `--color-*` names from `src/routes/layout.css`, or `HOST_COLOURS` in email. Guest-facing code (invitation templates and pages, preview cards, the editor's design controls) chooses its own palettes and isn't checked.

### UI components

Host-facing pages (`src/routes/`, except the guest pages under `[slug]/` and `preview/`) and the editor (`src/lib/editor/`) build their controls from `src/lib/ui/`. `pnpm check:ui-kit` (also run first by `pnpm check`, and as the `ui-kit-components` job of the UI kit components workflow) fails when a change adds a raw `<button>`, `<input>`, `<select>` or `<textarea>`, a native `title=` tooltip, an arbitrary `text-[..]` size or `z-[..]` value (outside text content and prose attributes such as `title`, `alt`, `placeholder`, `label` and `aria-*`), or a hand-rolled portal or `fixed inset-0` overlay there. Existing ones don't fail it; `pnpm report:ui-kit` lists them. When the kit lacks a control, add it to `src/lib/ui/`; for a genuine exception, add a `ui-kit-exempt: <reason>` comment on the line, on the line above, or inside the tag; it covers that line, the next line and the whole tag.

### Database changes

- App tables: edit `src/lib/server/db/app-schema.ts`, then `pnpm db:generate` and commit the new file in `migrations/`.
- Auth tables come from `src/lib/server/auth-app.ts`; after adding an authfn plugin run `pnpm auth:schema`, then `pnpm db:generate`.
- `drizzle-orm` and `drizzle-kit` are pinned to exact versions that work together; upgrade them together.

## Publishing and sharing

- A published invitation lives at `/<slug>`. Hosts can change the slug on the invitation's dashboard page; the old link stops working at once (no redirect) and becomes free.
- `/<slug>/og.png` is the link-preview image (1200×630 PNG): names, date and city in the template's colours and fonts, drawn with satori and resvg (WebAssembly) in the Worker. It needs the Workers Paid plan's CPU time. The page links it with `?v=<fingerprint>`, a request for the current fingerprint is kept in the edge cache, and a changed invitation gets a new URL so chat apps fetch the new card. Satori can't shape Indic scripts, so the card uses English names and leaves out text that exists only in another script.
- The dashboard's "Send to guests" panel lets hosts open a text, email or WhatsApp draft with the editable share message, use the system share sheet, or copy the link. It also has a QR code (PNG/SVG download) and the preview card.

## RSVPs

- Guests reply on the invitation page (every template has the form when RSVP is on): coming or not per function, how many people (up to 1 + the host's plus-one limit), meal and a message. `POST /<slug>/rsvp` checks a Turnstile token, a per-network rate limit (60/hour per invitation, generous because guests share mobile-carrier IPs), the published invitation's functions and meal options, and the deadline (end of that day in the invitation's time zone). Sample invitations show the form but don't save.
- Replies are keyed by phone number (normalised to E.164 using the invitation's region for local numbers): answering again with the same number replaces that household's reply. The answering device gets an httpOnly cookie (`dg_rsvp_<invitation id>`, only a hash is stored) so it can see and change its reply; `GET /<slug>/rsvp` returns nothing else, so the page itself stays cacheable.
- Hosts see headcounts per function, meal totals and the guest list at `/dashboard/<id>/rsvps`, can remove a reply, and download a CSV (formula-safe, UTF-8 with BOM). Replies are deleted with the invitation (foreign key cascade). An invitation takes at most 3,000 replies.
- Guests can use **Manage your RSVP** on the invitation to remove their reply from the browser that submitted it, even when the RSVP deadline has passed or replies are switched off. Guests on another device can ask the invitation sender to remove it, using the contact details provided on the invitation when available.
- Turnstile: `TURNSTILE_SITE_KEY` var and the `TURNSTILE_SECRET` Worker secret in deployed environments. Locally and on the hosted dev environment the site key is Cloudflare's always-pass test key (dev's secret is the matching test secret), so automated browsers can reply to invitations; production uses a real widget.

## AI agents (MCP)

- The server is `@mcpfn/core` at `/mcp` (MCP Streamable HTTP, stateless JSON responses), behind `@mcpfn/auth`'s resource-server check. Requests from other sites' pages are refused (Origin check); 600 calls per token (or connected app) per hour, each message of a batch counted.
- **Sign-in (OAuth 2.1, recommended):** `@authfn/oauth-provider`, mounted in DearGather's AuthFn server, serves the protocol under `/auth/oauth/*` (`register`, `authorize`, `token`, `revoke`) and the metadata at `/.well-known/oauth-authorization-server`. Clients find `/.well-known/oauth-protected-resource/mcp`, register themselves (public clients with PKCE), and send the host to the authorize endpoint, which forwards a signed-in host to DearGather's consent page `/oauth/consent` (checked again with the provider, can't be framed). A request without `resource` (older clients) is taken as one for `/mcp`, and an invalid request gets an error page, never a redirect to the app (apps register their redirect URIs without signing in). Allowing issues a one-minute single-use code; the token endpoint exchanges it for a one-hour access token bound to `/mcp` and a 30-day refresh token that rotates (reusing a rotated one, or replaying a code, revokes the grant). Each approval is its own grant; connected apps are listed on `/dashboard/agents` (one entry per app), where disconnecting an app revokes all of its grants. Registered redirect URIs: `https`, `http://127.0.0.1[:port]`, and by DearGather's opt-in policy `http://localhost[:port]` and the native schemes `cursor`, `vscode`, `vscode-insiders` and `windsurf` (`src/lib/server/oauth.ts`). The older `/oauth/register`, `/oauth/authorize`, `/oauth/token` and `/oauth/revoke` paths are still answered by the provider. Per-IP limits on registration (20/hour) and token and revocation requests (300/hour) apply in front of both paths.
- **Personal tokens:** for clients that can't sign in, hosts create tokens on `/dashboard/agents` (shown once; up to 20 per host; revocable) and send `Authorization: Bearer dg_…`.
- Personal tokens are authfn API keys (`authfn_api_keys`: hashed, revocable; scope `deargather:mcp`, `metadata.kind` `token`; `src/lib/server/agent-tokens.ts`). OAuth tokens are the provider's (`authfn_oauth_provider_*` tables), checked on every request, so a disconnected app stops working at once. Refresh tokens don't work at `/mcp`. OAuth connections made before the provider (API keys of kind `access`/`refresh`) were revoked by migration 0011; an app's old access token gets 401 at `/mcp` (with a `WWW-Authenticate` challenge) and its old refresh token gets `invalid_grant` (or `invalid_client` with its old client ID, which no longer exists), so the app registers again and the host approves it again.
- SvelteKit's built-in cross-site form check can't exempt single routes, so it's off and `src/hooks.server.ts` applies the same rule (`src/lib/server/csrf.ts`), exempting only the token and revocation endpoints (`/auth/oauth/token`, `/auth/oauth/revoke` and the older `/oauth/token`, `/oauth/revoke`), which apps post to from their own servers.
- Tools (`src/lib/server/mcp/tools.ts`): `list_templates`, `get_content_schema`, `list_invitations`, `get_invitation`, `create_invitation`, `update_invitation` (JSON Merge Patch on content/design, checked against the schema, version-checked against the editor), `list_theme_options` / `set_theme` (custom colours and fonts, contrast-checked; corners, decorations and opening), `upsert_event` / `remove_event`, `upload_asset` (https URL or base64, same checks and quota as the editor; a URL on DearGather itself, such as a sample photo or an earlier upload, is read from the static assets or, for the account's own uploads, the media bucket, since a Worker cannot fetch its own domain), `get_preview` (summary plus the link-preview card as an image), `get_rsvp_summary` (never includes phone numbers), `list_guests` (the guest list with names, party sizes, groups and who has replied, up to 500 per call with a cursor for the next page; never phone numbers or email addresses, and any typed into a name or group are hidden), `request_publish`.
- Agents can't publish, unpublish or delete. `request_publish` emails the host and shows a banner on the invitation (and a badge in the list); publishing or dismissing clears it.

## Self-hosting

DearGather runs on one Cloudflare Worker. To run your own copy (under your own name and logo; see [Name and logo](#name-and-logo)):

1. Create a D1 database, an R2 bucket and a KV namespace in your Cloudflare account, a Turnstile widget for your hostname, and an Email Service sending domain for sign-in mail.
2. In `wrangler.jsonc`, copy the `env.production` block (it and `env.dev` describe the hosted deargather.co) to a new environment, keep every binding and var, and replace the values with yours: `name`, `account_id`, `routes`, the D1 `database_name` and `database_id`, the R2 `bucket_name`, the KV `id`, the `send_email` sender, and the vars (`PUBLIC_ORIGIN`, `MAIL_FROM`, `ALIAS_HOSTS`, `TURNSTILE_SITE_KEY`; keep `EMAIL_DELIVERY` as `email` and `READ_ONLY` empty). Set the top-level `account_id`, which only stops a bare `wrangler` command from reaching another account, to yours. `src/lib/server/environments.test.ts` checks the hosted deployment's layout, so change it to match yours.
3. Run `pnpm gen` to refresh `worker-configuration.d.ts`, then apply the migrations and deploy:

   ```sh
   npx wrangler d1 migrations apply DB --remote --env <env>
   pnpm build && npx wrangler deploy --env <env>
   npx wrangler secret put TURNSTILE_SECRET --env <env>   # after the first deploy creates the Worker
   ```

The link-preview image (`/<slug>/og.png`) needs the Workers Paid plan's CPU time. So does scheduled retention (the `main` and `triggers` you copy from `env.production`): a pass may make about 500 D1 queries, and Workers Free allows 50 per invocation, so on Workers Free leave `triggers` out (see [Retention enforcement](docs/retention.md)). Apply every migration, including FlowFn's job table (`0015_flowfn_jobs.sql`), before the triggers run. Sign-in codes go out through Cloudflare Email Service: check its current [plan limits](https://developers.cloudflare.com/email-service/), since on the free plan it may deliver only to verified addresses, which is enough for private testing but not for other hosts. `TURNSTILE_SECRET` is the only secret.

`/security` and `/.well-known/security.txt` name security@21n.co, the DearGather maintainers, and the page's scope names deargather.co. If your copy needs its own policy, change the contact and commitments in `src/lib/security.ts`, the scope in `src/routes/security/+page.svelte`, and the expectations in `src/lib/security.test.ts`, which pin the hosted policy. Top-level routes can't be invitation links (`RESERVED_SLUGS` in `src/lib/server/slugs.ts`), so when an upgrade adds one, check first that none of your invitations already uses it, since the new route would take over that link. For the `/security` route: `npx wrangler d1 execute DB --remote --env <env> --command "SELECT slug FROM invitations WHERE slug = 'security'"` lists any invitation that already uses the link. If it returns a row, stop: change that invitation's link in the dashboard and run the query again. Upgrade only once it returns no rows. Account closure added `/closed-account` the same way: run the query with `slug = 'closed-account'` before upgrading past it.

## Deploying deargather.co

The maintainers deploy deargather.co by hand from the `dev` and `production` environments in `wrangler.jsonc`; each environment's `routes` say which hostnames it serves. CI only runs the checks.

See [Database backup retention](docs/backup-retention.md) for the recovery window and proposed privacy-notice wording, [Account closure](docs/account-closure.md) for how closing an account removes its data and keeps a private 90-day export, and [Retention enforcement](docs/retention.md) for scheduled deletion.

```sh
pnpm db:migrate:dev # apply migrations to the dev D1 database
pnpm deploy:dev     # check env.dev can't serve a production host, then build + smoke:worker + wrangler deploy --env dev
pnpm db:migrate:prod # migrations first, except for 0012 on an environment still running a Worker from before 0011 (below)
pnpm deploy:prod    # build + smoke:worker + wrangler deploy --env production
```

Before deploying a change that adds a top-level route (one that joins `RESERVED_SLUGS`), run the existing-link check from [Self-hosting](#self-hosting) against that environment's D1 (`deargather-dev` with `--env dev`, `deargather` with `--env production`) and change any invitation it lists first.

Migrations normally go first. Migration 0012 is the exception on any environment that still runs a Worker from before 0011 (production after the December 2026 rollback, or dev if it was rolled back the same way): there, deploy the new Worker first and apply 0012 after it, because the older Worker reads the tables 0012 drops.

`pnpm smoke:worker` (also run in CI after the build) starts the built Worker locally in workerd with a throwaway D1 and fails if a page doesn't answer 200 or hangs, which unit tests, running the source in Node, can’t see.

Dev runs at deargather.21n.dev. Until December 2026 that host redirected to deargather.co with a permanent (308) redirect, which browsers cache: if a browser that visited it before still lands on deargather.co, clear its cached data for deargather.21n.dev or use a fresh profile.

`READ_ONLY=1` (`wrangler deploy --env <env> --var READ_ONLY:1`) turns away every request that could change data, with a 503, for example while the database is being moved.

Uploaded photos and music live in the `MEDIA` R2 bucket under `inv/<invitation id>/<random>.<ext>`. Photos are resized in the browser (max 2000px, JPEG) before upload; the server accepts only JPEG, PNG, WebP, MP3 and M4A, identified by their bytes. Each invitation may hold up to 300 files / 250 MB: every stored file has a row in `media_files`, and a file is recorded within the quota (one atomic statement) before it is stored. When an upload would go over, files uploaded over a week ago that neither the draft nor the published version uses are deleted first. Deleting an invitation deletes its files.

Extra hosts listed in the `ALIAS_HOSTS` var redirect (308, same path) to `PUBLIC_ORIGIN`.

Sign-in emails are sent from the `MAIL_FROM` address through the `EMAIL` (`send_email`) binding; the sending domain must be onboarded in Email Service on the account.

### App analytics

The Worker sends `signup_completed` when AuthFn creates a host and `invitation_published` after a successful host publish. It records the checked `?from=<placement>-<variant>` label on the new account, so later publishes use the original sign-up attribution. PostHog receives the event name, internal IDs and the optional label. These events create no browser storage, cookies or PostHog person profiles. Guest invitation routes send no analytics.

Analytics is disabled without the `POSTHOG_PROJECT_KEY` binding. Set the public key for DearGather dev (776655) with `pnpm exec wrangler secret put POSTHOG_PROJECT_KEY --env dev` so it stays configured across dev deploys and previews. For a local check, build first, then pass the dev key as a runtime `--var POSTHOG_PROJECT_KEY:<dev project key>` argument to `pnpm preview`. Once the privacy notice is published and the 90-day deletion schedule below is in place, configure the public key for DearGather (776654) with the same `wrangler secret put` command using `--env production`. The production key is only used on the production origin. The privacy notice says analytics events are kept for up to 90 days. Nothing in this repository enforces that: PostHog keeps events for its plan's retention period and deletes in batches. Keep both production keys unset (this Worker's `POSTHOG_PROJECT_KEY` and the landing's `POSTHOG_PRODUCTION_PROJECT_KEY` in `21nCo/21n`) until a PostHog deletion schedule is in place that removes every event, including landing pageviews, within 90 days, deletion delays included.

The sign-up flow accepts the registered OpenAI Ads and DearGather landing labels. Add any new campaign to the allowlist in `src/lib/attribution.ts` and its counterpart in `21nCo/21n/deargather-landing` before distributing campaign links. The companion landing owns pageviews and sign-in link forwarding.

### Privacy notice and terms pages

The `/privacy` and `/terms` pages and their links are off by default. The hosted deployment turns them on with the `PUBLIC_LEGAL_PUBLISHED` variable set to `"1"`. `wrangler.jsonc` does not set it, so pass it on the production deploy (`pnpm deploy:prod --var PUBLIC_LEGAL_PUBLISHED:1`) and on every later production deploy, because a deploy without the flag turns the pages off again. The routes take precedence over invitations, even while the flag is off, so before the first production deploy of a build that contains them, run the existing-link check from [Self-hosting](#self-hosting) against production and change any invitation that uses the `privacy` or `terms` slug. Deploy the app and check that `/privacy` and `/terms` load before publishing the landing footer that links to them. For a local preview, build first and run `pnpm preview --var PUBLIC_LEGAL_PUBLISHED:1`. Both pages show `LEGAL_EFFECTIVE_DATE` from `src/lib/legal.ts`. Before the first publication, and whenever the text changes, set it to the day of the production deploy that makes that text live. To take the pages down, deploy production again without the flag. Self-hosters should supply their own privacy notice and terms.

After changing `wrangler.jsonc`, run `pnpm gen` to refresh `worker-configuration.d.ts`.

## Contributing and security

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Please report security problems privately as [SECURITY.md](SECURITY.md) describes, not in a public issue.

## License

DearGather is free software under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0-only). If you run a modified version as a network service, you must offer its users the source of your version.

Sample photos are from Unsplash and the sample music is CC0; see [static/seed/CREDITS.md](static/seed/CREDITS.md).

### Name and logo

The DearGather name, the arch logo and the brand assets on cdn.21n.org identify the official DearGather project of Phinative Soft Private Limited. The AGPL-3.0 licence covers the code in this repository, not the name, the logo or the brand assets. Forks should use a different name and their own branding: the build downloads the DearGather brand assets by default, so change `scripts/brand.mjs` to download your own, and replace the DearGather name where the code shows it.
