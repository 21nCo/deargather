<script lang="ts">
	/** A repeating kolam border (dots looped by a single line), as wide as its container. */
	let { class: cls = '' }: { class?: string } = $props();
	const id = $props.id();
</script>

<svg class={cls} width="100%" height="28" aria-hidden="true">
	<defs>
		<pattern id="kolam-{id}" width="28" height="28" patternUnits="userSpaceOnUse">
			<path
				d="M14 2 C22 2 26 6 26 14 C26 22 22 26 14 26 C6 26 2 22 2 14 C2 6 6 2 14 2Z M0 14 C4 10 10 10 14 14 C18 18 24 18 28 14"
				fill="none"
				stroke="currentColor"
				stroke-width="1.1"
				stroke-linecap="round"
			/>
			<circle cx="14" cy="8" r="1.4" fill="currentColor" />
			<circle cx="14" cy="20" r="1.4" fill="currentColor" />
			<circle cx="0" cy="14" r="1.4" fill="currentColor" />
			<circle cx="28" cy="14" r="1.4" fill="currentColor" />
		</pattern>
	</defs>
	<rect width="100%" height="28" fill="url(#kolam-{id})" />
</svg>
