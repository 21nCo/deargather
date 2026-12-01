<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconType } from './icon.ts';
	import type { HTMLAnchorAttributes, HTMLButtonAttributes } from 'svelte/elements';

	type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
	type Common = {
		variant?: Variant;
		size?: 'sm' | 'md';
		icon?: IconType;
		/** Show the icon after the text instead of before it. */
		iconEnd?: boolean;
		block?: boolean;
		children?: Snippet;
		class?: string;
	};
	type Props = Common &
		((HTMLButtonAttributes & { href?: undefined }) | (HTMLAnchorAttributes & { href: string }));

	let { variant = 'secondary', size = 'md', icon: Icon, iconEnd = false, block = false, children, class: cls = '', ...rest }: Props =
		$props();

	const variants: Record<Variant, string> = {
		primary: 'bg-accent text-accent-ink border-transparent hover:brightness-105',
		secondary: 'bg-card text-ink border-line hover:border-accent',
		ghost: 'bg-transparent text-ink border-transparent hover:bg-line/40',
		danger: 'bg-transparent text-danger border-danger/60 hover:bg-danger/10'
	};
	const sizes = { sm: 'h-8 px-3 text-sm gap-1.5', md: 'h-10 px-4 text-[0.95rem] gap-2' };
	const classes = $derived(
		`inline-flex items-center justify-center rounded-full border font-sans font-medium no-underline whitespace-nowrap transition select-none disabled:pointer-events-none disabled:opacity-45 ${variants[variant]} ${sizes[size]} ${block ? 'w-full' : ''} ${cls}`
	);
	const iconSize = $derived(size === 'sm' ? 16 : 18);
</script>

{#if rest.href !== undefined}
	<a {...rest as HTMLAnchorAttributes} class={classes}>
		{#if Icon && !iconEnd}<Icon size={iconSize} weight="regular" />{/if}
		{@render children?.()}
		{#if Icon && iconEnd}<Icon size={iconSize} weight="regular" />{/if}
	</a>
{:else}
	<button type="button" {...rest as HTMLButtonAttributes} class={classes}>
		{#if Icon && !iconEnd}<Icon size={iconSize} weight="regular" />{/if}
		{@render children?.()}
		{#if Icon && iconEnd}<Icon size={iconSize} weight="regular" />{/if}
	</button>
{/if}
