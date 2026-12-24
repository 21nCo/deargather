<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLInputAttributes } from 'svelte/elements';
	import Button from './Button.svelte';
	import type { IconType } from './icon.ts';

	type Props = Omit<HTMLInputAttributes, 'type' | 'size' | 'class' | 'children'> & {
		/** Accessible name of the button, when its text alone doesn't say what is being chosen. */
		label?: string;
		/** The button's look, as in Button. */
		size?: 'sm' | 'md';
		icon?: IconType;
		block?: boolean;
		class?: string;
		children?: Snippet;
	};

	/** A button that opens the file picker. Other attributes (`accept`, `multiple`, `onchange`…) go to the file input. */
	let { size, icon, block, class: cls, children, label, disabled, ...rest }: Props = $props();
	let input = $state<HTMLInputElement>();
</script>

<!-- The button opens the picker; the input itself stays out of the tab order. -->
<input {...rest} {disabled} bind:this={input} type="file" class="sr-only" tabindex="-1" aria-hidden="true" />
<Button {size} {icon} {block} class={cls} {disabled} aria-label={label} onclick={() => input?.click()}>
	{@render children?.()}
</Button>
