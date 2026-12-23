<script lang="ts">
	import type { HTMLTextareaAttributes } from 'svelte/elements';

	let { value = $bindable(), rows = 3, class: cls = '', ...rest }: HTMLTextareaAttributes = $props();
</script>

<textarea {...rest} {rows} bind:value class="ed-input min-h-24 {cls}"></textarea>
