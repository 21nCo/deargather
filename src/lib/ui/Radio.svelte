<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	/** The dot only: wrap it in a `<label>` with its text. Radios with the same `name` form one group. */
	let { class: cls = '', ...rest }: Omit<HTMLInputAttributes, 'type'> = $props();
</script>

<input {...rest} type="radio" class="accent-accent {cls}" />
