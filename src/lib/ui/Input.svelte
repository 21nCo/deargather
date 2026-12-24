<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { earlyEdit } from './early-edit.ts';

	/** Single-line field. Takes every native input attribute; the type stays native, so dates and numbers keep the device's own picker. */
	let { value = $bindable(), class: cls = '', ...rest }: HTMLInputAttributes = $props();
	let el = $state<HTMLInputElement>();
	const edited = earlyEdit(() => el);
	const set = (next: typeof value) => {
		value = next;
		edited();
	};
</script>

<input {...rest} bind:this={el} bind:value={() => value, set} class="ed-input {cls}" />
