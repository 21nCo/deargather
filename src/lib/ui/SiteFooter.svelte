<script lang="ts">
	import { legalPublished } from '#lib/legal.ts';
</script>

<!-- The public pages' footer (landing and policy pages). -->
<footer class="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line py-6 text-sm text-muted">
	<p>DearGather, from <a href="https://21n.co" class="text-muted underline underline-offset-4 hover:text-ink">21n</a></p>
	<nav aria-label="Footer" class="flex flex-wrap gap-x-5 gap-y-2">
		{#if legalPublished()}
			<a href="/privacy" class="text-muted underline underline-offset-4 hover:text-ink">Privacy</a>
			<a href="/terms" class="text-muted underline underline-offset-4 hover:text-ink">Terms</a>
		{/if}
		<a href="/security" class="text-muted underline underline-offset-4 hover:text-ink">Security</a>
	</nav>
</footer>
