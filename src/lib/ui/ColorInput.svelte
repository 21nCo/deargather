<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { earlyEdit, isEdit } from './early-edit.ts';

	/** Colour swatch that opens the device's colour picker. The value is always `#rrggbb`. */
	let { value = $bindable(), class: cls = '', ...rest }: Omit<HTMLInputAttributes, 'type'> = $props();
	let el = $state<HTMLInputElement>();
	const edited = earlyEdit(() => el);
	const set = (next: typeof value) => {
		edited(() => isEdit('color', value, next));
		value = next;
	};
</script>

<input
	{...rest}
	type="color"
	bind:this={el}
	bind:value={() => value, set}
	class="h-9 w-11 shrink-0 cursor-pointer rounded-md border border-line bg-transparent p-0.5 {cls}"
/>
