<script lang="ts">
	import { LEGAL_EFFECTIVE_DATE } from '#lib/legal.ts';
	import LegalPage from '#lib/ui/LegalPage.svelte';
</script>

<LegalPage title="DearGather terms of service" effective={LEGAL_EFFECTIVE_DATE}>
	<p>
		Phinative Soft Private Limited (CIN U62099TS2025PTC197740) provides DearGather.
		These terms apply when you use DearGather to host or reply to an invitation.
		Our <a href="/privacy">privacy notice</a> explains how we handle personal information.
	</p>

	<h2>Using DearGather</h2>
	<p>
		You must be 18 or older to host invitations. Use an email address you control. Keep sign-in codes and agent tokens private, and review what a connected agent can access.
		DearGather is currently free to use.
	</p>
	<ul>
		<li>Use DearGather for invitations to real events. Respect other people’s privacy and rights.</li>
		<li>Get the permissions you need before posting people’s information or media. Use RSVP information for the event.</li>
		<li>Do not use DearGather for spam, scams, impersonation, unlawful content, malware or service disruption.</li>
		<li>Keep downloaded guest lists private. Do not sell them or use them to market to guests.</li>
	</ul>

	<h2>Your content</h2>
	<p>
		You keep the rights you have in content you submit. You give us permission to store, copy, resize, display and deliver
		that content as needed to run DearGather for you, including serving a published invitation to people who have the link.
		This permission also covers the copies we keep during the recovery and export periods in the privacy notice.
		The software is available under its <a href="https://github.com/21nCo/deargather/blob/main/LICENSE">open-source license</a>.
	</p>

	<h2>Export and account closure</h2>
	<p>
		While signed in you can export your account record, invitation settings, RSVPs and stored media. You can stop using
		DearGather and remove invitations from your dashboard. You can retrieve your private export after verifying your access, within 90 days of account closure. If we discontinue DearGather, we will give at least 90 days’ notice and keep export available during that period.
	</p>

	<h2>Suspension and availability</h2>
	<p>
		We may restrict access or remove content that violates these terms, breaks the law or puts others at risk.
		Check your invitation and RSVP totals before relying on them for bookings.
	</p>

	<h2>Liability</h2>
	<p>
		Our liability to you in connection with DearGather is limited to the fees you have paid us for it.
		Mandatory rights under applicable law still apply.
	</p>

	<h2>Changes to these terms and pricing</h2>
	<p>
		We will give at least 30 days’ notice before changes to these terms or to pricing take effect.
	</p>

	<h2>Governing law</h2>
	<p>
		These terms are governed by the laws of India. The courts of Hyderabad, Telangana, India have jurisdiction over disputes about them.
	</p>

	<h2>Contact</h2>
	<p>
		For questions about these terms, email <a href="mailto:contact@21n.org">contact@21n.org</a> or write to Phinative Soft Private Limited,
		Plot 492, Pent house, Venkata Ramana Colony, JNTU Kukatpally, Tirumalagiri, Hyderabad 500085, Telangana, India.
	</p>
</LegalPage>
