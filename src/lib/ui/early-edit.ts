import { onMount } from 'svelte';

/**
 * Keeps an edit made on the server-rendered page before the component loaded. Svelte then takes the typed value into
 * the component's own binding, but a caller that passes `value` or `checked` one-way with `oninput` or `onchange` never
 * hears of it: the field shows the edit and the caller keeps the old value. So those events are sent once on mount.
 * Call during initialisation; call the returned function whenever the binding sets a new value.
 */
export function earlyEdit(el: () => HTMLElement | undefined): () => void {
	let mounted = false;
	let edited = false;
	onMount(() => {
		mounted = true;
		if (edited) for (const type of ['input', 'change']) el()?.dispatchEvent(new Event(type, { bubbles: true }));
	});
	return () => {
		if (!mounted) edited = true;
	};
}
