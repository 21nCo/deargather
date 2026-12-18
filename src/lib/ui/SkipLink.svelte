<script lang="ts" module>
	/** The id the page's `<main>` takes (with `tabindex="-1"`, so the link moves keyboard focus there). */
	export const MAIN_ID = 'main-content';
</script>

<script lang="ts">
	import { onMount } from 'svelte';

	/**
	 * On a page that reads a secret from the URL fragment (an emailed sign-in or export link), the link appears only
	 * once the page has run: following it before then would replace that fragment.
	 */
	let { afterMount = false }: { afterMount?: boolean } = $props();
	let mounted = $state(false);
	onMount(() => (mounted = true));

	// Moves focus without changing the address, so the fragment never ends up in a link built from it ("Try again").
	function skip(event: MouseEvent) {
		const main = document.getElementById(MAIN_ID);
		if (!main) return;
		event.preventDefault();
		main.focus();
		main.scrollIntoView();
	}
</script>

<!-- First Tab stop on host pages, as on the landing: hidden until it has keyboard focus. -->
{#if !afterMount || mounted}
	<a class="skip" href="#{MAIN_ID}" onclick={skip}>Skip to main content</a>
{/if}

<style>
	.skip {
		position: fixed;
		top: 0.75rem;
		left: 0.75rem;
		z-index: 100;
		transform: translateY(-200%);
		padding: 0.75rem 1rem;
		border-radius: 0.5rem;
		background: var(--color-ink);
		color: var(--color-paper);
		text-decoration: none;
	}
	.skip:focus {
		transform: none;
	}
</style>
