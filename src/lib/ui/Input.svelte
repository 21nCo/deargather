<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';

	/** Single-line field. Takes every native input attribute; the type stays native, so dates and numbers keep the device's own picker. */
	let { value = $bindable(), class: cls = '', ...rest }: HTMLInputAttributes = $props();
</script>

<input {...rest} bind:value class="ed-input {cls}" />
