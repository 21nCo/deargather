<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	/** Colour swatch that opens the device's colour picker. The value is always `#rrggbb`. */
	let { value = $bindable(), class: cls = '', ...rest }: Omit<HTMLInputAttributes, 'type'> = $props();
</script>

<input
	{...rest}
	type="color"
	bind:value
	class="h-9 w-11 shrink-0 cursor-pointer rounded-md border border-line bg-transparent p-0.5 {cls}"
/>
