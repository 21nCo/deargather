import { onMount } from 'svelte';

/**
 * Keeps an edit made on the server-rendered page before the component loaded. Svelte then takes the typed value into
 * the component's own binding, but a caller that passes `value` or `checked` one-way with `oninput` or `onchange` never
 * hears of it: the field shows the edit and the caller keeps the old value. So those events are sent once on mount.
 * Call during initialisation; call the returned function whenever the binding sets a new value.
 */
export function earlyEdit(el: () => HTMLInputElement | HTMLTextAreaElement | undefined): (changed?: () => boolean) => void {
	let mounted = false;
	let edited = false;
	onMount(() => {
		mounted = true;
		const field = el();
		if (!edited || !field) return;
		field.dispatchEvent(new Event('input', { bubbles: true }));
		const change = () => field.dispatchEvent(new Event('change', { bubbles: true }));
		if (field.type === 'checkbox' || field !== document.activeElement) return void change();
		// Someone still typing hasn't committed the value. The browser sends `change` when they leave the field, except
		// when they left it once before loading and came back.
		let committed = false;
		field.addEventListener('change', () => (committed = true), { once: true });
		field.addEventListener('blur', () => committed || change(), { once: true });
	});
	return (changed = () => true) => {
		if (!mounted && changed()) edited = true;
	};
}

/**
 * Whether `next` is more than the browser's own clean-up of `value`: an input drops line breaks and lowercases a
 * colour, so its value can differ from the stored one without any edit.
 */
export function isEdit(type: string | null | undefined, value: unknown, next: unknown): boolean {
	const probe = document.createElement('input');
	probe.type = type ?? 'text';
	probe.value = String(value ?? '');
	return probe.value !== String(next ?? '');
}
