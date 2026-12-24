<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { earlyEdit } from './early-edit.ts';

	/** Colour swatch that opens the device's colour picker. The value is always `#rrggbb`. */
	let { value = $bindable(), class: cls = '', ...rest }: Omit<HTMLInputAttributes, 'type'> = $props();
	let el = $state<HTMLInputElement>();
	const edited = earlyEdit(() => el);
	const set = (next: typeof value) => {
		// The browser lowercases the hex value; that is not an edit.
		if (next?.toLowerCase() === value?.toLowerCase()) return;
		value = next;
		edited();
	};
</script>

<input
	{...rest}
	type="color"
	bind:this={el}
	bind:value={() => value, set}
	class="h-9 w-11 shrink-0 cursor-pointer rounded-md border border-line bg-transparent p-0.5 {cls}"
/>
