<script lang="ts">
	import type { IconType } from './icon.ts';
	import type { HTMLButtonAttributes } from 'svelte/elements';

	type Props = HTMLButtonAttributes & {
		icon: IconType;
		/** Accessible name; also shown as a tooltip. */
		label: string;
		/** `quiet-danger`: muted until hovered or focused, for a destructive action repeated on every row. */
		tone?: 'default' | 'danger' | 'quiet-danger';
		size?: 'sm' | 'md';
	};

	let { icon: Icon, label, tone = 'default', size = 'md', class: cls = '', ...rest }: Props = $props();
	const tones = {
		default: 'text-muted hover:bg-line/50 hover:text-ink',
		danger: 'text-danger hover:bg-danger/10',
		'quiet-danger': 'text-muted hover:bg-danger/10 hover:text-danger focus-visible:text-danger'
	};
</script>

<button
	type="button"
	aria-label={label}
	title={label}
	{...rest}
	class="inline-grid shrink-0 place-items-center rounded-full border border-transparent transition disabled:pointer-events-none disabled:opacity-35 {size === 'sm' ? 'size-8' : 'size-9'} {tones[tone]} {cls}"
>
	<Icon size={size === 'sm' ? 16 : 18} />
</button>
