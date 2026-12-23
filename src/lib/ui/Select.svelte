<script lang="ts">
	import type { HTMLSelectAttributes } from 'svelte/elements';

	/** Native select; pass the `<option>`s as children. */
	let { value = $bindable(), class: cls = '', children, ...rest }: Omit<HTMLSelectAttributes, 'multiple'> = $props();
</script>

<select {...rest} bind:value class="ed-input {cls}">{@render children?.()}</select>
