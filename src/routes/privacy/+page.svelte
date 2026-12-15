<script lang="ts">
	import { LEGAL_EFFECTIVE_DATE } from '#lib/legal.ts';
	import LegalPage from '#lib/ui/LegalPage.svelte';
</script>

<LegalPage title="DearGather privacy notice" effective={LEGAL_EFFECTIVE_DATE}>
	<p>
		Phinative Soft Private Limited operates DearGather. We use host information to run accounts and invitations.
		When a guest replies, we handle the RSVP on behalf of the host so they can plan their event.
	</p>

	<h2>Information we use</h2>
	<ul>
		<li><strong>Host account.</strong> You give us an email address. We use it to send sign-in codes,
			notify you about your invitations and send a publish request when an agent you connected asks us to.
			We keep account and session records to let you sign in and protect your account.</li>
		<li><strong>Invitations and uploads.</strong> Hosts supply the invitation details, including any names, photos, music,
			event schedules, addresses and contact details they choose to enter. The editor may resize photos before uploading them. Anyone with a published invitation link can see that
			invitation. Anyone with a direct link to an uploaded file can open it.</li>
		<li><strong>Invitees and RSVPs.</strong> Hosts can add invitee names, contact details, group labels and party sizes.
			Guests who reply give us a name, phone number, attendance, headcount and any meal choice or message.
			The host can see and download replies. Please keep sensitive information out of free-text fields.</li>
		<li><strong>Security and delivery.</strong> Hosting and bot protection process request information such as IP addresses.
			We use network-based rate limits to prevent abuse and Cloudflare Turnstile to check RSVP submissions.</li>
	</ul>

	<h2>Cookies and analytics</h2>
	<p>
		DearGather uses cookies to keep hosts signed in, remember a guest’s own reply on their browser, and protect agent authorization.
		These support the features you use. The landing remembers your choice if you change its colour theme.
	</p>
	<p>
		When analytics is turned on, we count visits on the landing pages with PostHog and use the campaign label in a link, such as <code>from=openai-ads-a</code>,
		to learn which placements bring people to DearGather. The label passes through sign-in.
		With analytics on, it is saved when a new host signs up, and we also count account creation and successful invitation
		publishes using internal IDs and the campaign label, where present.
		Analytics uses no cookies, local storage or session storage. It excludes guest invitation visits, email addresses, names,
		guest lists, RSVP answers and invitation content. PostHog receives standard connection information when your browser
		reaches its analytics endpoint. DearGather disables IP-based location enrichment for these events.
	</p>

	<h2>Who receives information</h2>
	<p>
		Cloudflare provides hosting, database and file storage, email delivery and bot protection.
		PostHog processes the limited analytics described above. We do not sell personal information or share it for
		cross-context behavioral advertising. Guest lists are used for the host’s event and excluded from DearGather marketing.
	</p>
	<p>
		Hosts control their invitations and any data they download. An AI agent that a host connects can read and edit that host’s
		invitations and read the RSVP details its access permits. DearGather excludes guest phone numbers from the agent’s RSVP tools.
		The agent provider handles the information it receives under its own terms. We may also disclose information when law requires it.
	</p>

	<h2>How long we keep information</h2>
	<p>
		For invitations with dated events, these RSVP and invitation deadlines count from the latest dated event in either
		the published invitation or the host’s draft. A later date saved in a draft can extend both deadlines.
	</p>
	<ul>
		<li>RSVPs are removed 180 days after that event.</li>
		<li>Invitations and their photos are removed one year after that event. We email the host a warning 30 days before removal.</li>
		<li>Unused uploaded photos are removed after 30 days. They may be cleared sooner to make room when an invitation reaches its storage quota.</li>
		<li>Host accounts are removed after two years of inactivity.</li>
		<li>Sign-in code and session records are kept for 30 days.</li>
		<li>Diagnostic logs and analytics events are kept for up to 90 days.</li>
	</ul>
	<p>
		Cloudflare keeps a rolling 30-day database history for recovery. It may include records deleted from the live database.
		If a recovery restores deleted records, new recovery points that include them can remain for up to 30 days from their creation.
		This history covers database records. Uploaded files are stored separately.
		A private account export is available to a verified former host for 90 days after account closure.
		Host downloads, browser caches and copies kept by messaging apps may persist independently.
	</p>

	<h2>Access, correction and removal</h2>
	<p>
		Hosts can edit or delete invitations, remove guest replies and disconnect agents in the dashboard. You can download your
		account record, invitation settings, RSVPs and stored media while signed in. Account closure removes the live account,
		invitations, RSVPs, uploads and agent connections, subject to the export and recovery windows above.
	</p>
	<p>
		Guests do not need accounts. Use <strong>Manage your RSVP</strong> on the invitation in the browser you used to reply.
		You can remove it there even after replies close while the reply cookie is still available. If the cookie is gone or
		you are on another browser, ask the invitation sender to remove the reply.
		You can also contact us for help identifying the right request path.
	</p>
	<p>
		You can ask to know what personal information we hold and disclose, get a copy, correct it, delete it, or withdraw consent where
		processing relies on consent. Where applicable, you may also ask to limit eligible uses of sensitive personal information or
		nominate someone to exercise your rights. We do not seek sensitive information through the RSVP form.
		We may verify that you control the relevant account or RSVP before acting.
		We respond to verified US privacy rights requests within 45 days, subject to any extension allowed by law.
		You will receive the same service if you exercise your privacy rights.
	</p>

	<h2>Children</h2>
	<p>
		DearGather is not directed to children under 13, and hosts must be 18 or older. Hosts may include information about minors
		in what they supply for an event. We do not knowingly sell or share personal information of anyone under 16 for
		cross-context behavioral advertising. Requests about a minor’s information go to the contact below.
	</p>

	<h2>Contact and grievances</h2>
	<p>
		Send privacy requests and complaints, including requests about minors and withdrawals of consent, by email to
		<a href="mailto:contact@21n.org">contact@21n.org</a>. Sadhana (Marketing &amp; Operations, 21n) answers them,
		and our founder handles escalations. If you are not satisfied with a response, reply to it and ask for escalation.
	</p>
	<p>
		Phinative Soft Private Limited, Corporate Identity Number U62099TS2025PTC197740, operates DearGather.
		Report security issues through our <a href="/security">security page</a>.
	</p>
</LegalPage>
