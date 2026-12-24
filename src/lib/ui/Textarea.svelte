<script lang="ts">
	import type { HTMLTextareaAttributes } from 'svelte/elements';
	import { earlyEdit } from './early-edit.ts';

	let { value = $bindable(), rows = 3, class: cls = '', ...rest }: HTMLTextareaAttributes = $props();
	let el = $state<HTMLTextAreaElement>();
	const edited = earlyEdit(() => el);
	const set = (next: typeof value) => {
		value = next;
		edited();
	};
</script>

<textarea {...rest} {rows} bind:this={el} bind:value={() => value, set} class="ed-input min-h-24 {cls}"></textarea>
