<script lang="ts">
	import { textIn, withText } from '../invitation/edit.ts';
	import Input from '../ui/Input.svelte';
	import Textarea from '../ui/Textarea.svelte';
	import { LANGUAGES, type Lang, type LocalizedText } from '../invitation/schema.ts';

	let {
		value = $bindable(),
		lang,
		defaultLang,
		label,
		id,
		multiline = false,
		required = false,
		placeholder = '',
		hint = '',
		maxlength = 600
	}: {
		value: LocalizedText | undefined;
		lang: Lang;
		defaultLang: Lang;
		label: string;
		id?: string;
		multiline?: boolean;
		required?: boolean;
		placeholder?: string;
		hint?: string;
		maxlength?: number;
	} = $props();

	const generatedId = $props.id();
	const fieldId = $derived(id ?? generatedId);
	const current = $derived(textIn(value, lang, defaultLang));
	// When editing another language, show the default-language text as a guide.
	const reference = $derived(lang !== defaultLang ? textIn(value, defaultLang, defaultLang) : '');
	const set = (text: string) => (value = withText(value, lang, text, defaultLang, required));
</script>

<div class="grid gap-1.5">
	<label for={fieldId} class="ed-label">
		{label}
		{#if lang !== defaultLang}<span class="ml-1 rounded bg-line/60 px-1.5 py-0.5 text-xs font-normal text-muted">{LANGUAGES[lang].native}</span>{/if}
	</label>
	{#if multiline}
		<Textarea
			id={fieldId}
			{maxlength}
			lang={lang}
			value={current}
			placeholder={reference || placeholder}
			oninput={(e) => set(e.currentTarget.value)}
		/>
	{:else}
		<Input
			id={fieldId}
			{maxlength}
			lang={lang}
			value={current}
			placeholder={reference || placeholder}
			oninput={(e) => set(e.currentTarget.value)}
		/>
	{/if}
	{#if reference}
		<span class="ed-hint">{LANGUAGES[defaultLang].label}: {reference}</span>
	{:else if hint}
		<span class="ed-hint">{hint}</span>
	{/if}
</div>
