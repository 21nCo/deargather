<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { earlyEdit } from './early-edit.ts';

	/** The box only: wrap it in a `<label>` with its text. */
	let { checked = $bindable(), class: cls = '', ...rest }: Omit<HTMLInputAttributes, 'type'> = $props();
	let el = $state<HTMLInputElement>();
	const edited = earlyEdit(() => el);
	const set = (next: typeof checked) => {
		checked = next;
		edited();
	};
</script>

<input {...rest} type="checkbox" bind:this={el} bind:checked={() => checked, set} class="accent-accent {cls}" />
