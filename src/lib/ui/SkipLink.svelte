<script lang="ts" module>
	/** The id the page's `<main>` takes (with `tabindex="-1"`, so the link moves keyboard focus there). */
	export const MAIN_ID = 'main-content';
</script>

<!-- First Tab stop on host pages, as on the landing: hidden until it has keyboard focus. -->
<a class="skip" href="#{MAIN_ID}">Skip to main content</a>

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
