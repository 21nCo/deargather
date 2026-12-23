<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	/** The box only: wrap it in a `<label>` with its text. */
	let { checked = $bindable(), class: cls = '', ...rest }: Omit<HTMLInputAttributes, 'type'> = $props();
</script>

<input {...rest} type="checkbox" bind:checked class="accent-accent {cls}" />
