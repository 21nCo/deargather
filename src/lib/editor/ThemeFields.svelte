<script lang="ts">
	import type { Design } from '#lib/invitation/schema.ts';
	import { contrast, contrastProblems, templateProblems, THEME_FONTS, type ThemeColors, type ThemeFontId } from '#lib/invitation/theme.ts';
	import Button from '#lib/ui/Button.svelte';
	import Checkbox from '#lib/ui/Checkbox.svelte';
	import ColorInput from '#lib/ui/ColorInput.svelte';
	import Input from '#lib/ui/Input.svelte';
	import Select from '#lib/ui/Select.svelte';
	import { TEMPLATES } from '#lib/templates/registry.ts';

	/** Custom colours and fonts for the design (edits `design.theme` in place). */
	let { design = $bindable() }: { design: Design } = $props();

	const COLOR_FIELDS: { key: keyof ThemeColors; label: string; hint: string }[] = [
		{ key: 'background', label: 'Background', hint: 'The page behind everything.' },
		{ key: 'text', label: 'Text', hint: 'Main text.' },
		{ key: 'accent', label: 'Accent', hint: 'Names, headings, ornaments and buttons.' },
		{ key: 'surface', label: 'Cards', hint: 'Cards and panels. Leave on automatic for a shade of the background.' }
	];

	const HEX = /^#[0-9a-f]{6}$/i;
	const fonts = Object.entries(THEME_FONTS) as [ThemeFontId, (typeof THEME_FONTS)[ThemeFontId]][];

	const colors = $derived(design.theme?.colors);
	const problems = $derived.by(() => {
		const c = colors;
		if (!c || ![c.background, c.text, c.accent, c.surface ?? '#000000'].every((v) => HEX.test(v))) return [];
		const own = contrastProblems(c);
		// Template rules assume the theme's own contrast holds.
		return [...own, ...(own.length ? [] : templateProblems(design.template, c))].map((p) => p.message);
	});

	/** Drop empty objects so a design without customisations has no theme at all. */
	function tidy() {
		const t = design.theme;
		if (!t) return;
		if (t.fonts && !t.fonts.display && !t.fonts.body) delete t.fonts;
		if (Object.values(t).every((v) => v === undefined)) design.theme = undefined;
	}

	type ShapeKey = 'corners' | 'ornaments' | 'opening';
	function setShape(key: ShapeKey, value: string) {
		const t: Record<string, unknown> = { ...design.theme };
		// The template's own choice is stored as no value at all.
		if (value) t[key] = value;
		else delete t[key];
		design.theme = t as Design['theme'];
		tidy();
	}

	/** The select value: the template's own choice ('full', 'template' or unset) is the empty option. */
	function shapeValue(key: ShapeKey): string {
		const v = design.theme?.[key];
		return v === undefined || v === 'full' || v === 'template' ? '' : v;
	}

	const SHAPES: { key: ShapeKey; label: string; options: [string, string][] }[] = [
		{ key: 'corners', label: 'Corners', options: [['', 'Template default'], ['sharp', 'Sharp'], ['soft', 'Soft'], ['round', 'Round']] },
		{ key: 'ornaments', label: 'Decorations', options: [['', 'Template default'], ['light', 'Fewer'], ['none', 'None']] },
		{ key: 'opening', label: 'Opening', options: [['', 'Template opening'], ['none', 'No opening screen']] }
	];

	function useOwnColors(on: boolean) {
		if (on) design.theme = { ...design.theme, colors: { ...TEMPLATES[design.template].starter } };
		else if (design.theme) {
			delete design.theme.colors;
			tidy();
		}
	}

	function setColor(key: keyof ThemeColors, value: string) {
		if (!design.theme?.colors) return;
		const v = value.trim().toLowerCase();
		if (key === 'surface' && v === '') delete design.theme.colors.surface;
		else design.theme.colors[key] = v.startsWith('#') ? v : `#${v}`;
	}

	function setFont(key: 'display' | 'body', value: string) {
		const f = { ...design.theme?.fonts };
		if (value) f[key] = value as ThemeFontId;
		else delete f[key];
		design.theme = { ...design.theme, fonts: f };
		tidy();
	}

	const ratio = (a: string, b: string) => (HEX.test(a) && HEX.test(b) ? `${contrast(a, b).toFixed(1)}:1` : '–');
</script>

<fieldset class="grid gap-3 border-t border-line pt-4">
	<legend class="ed-label">Your own theme</legend>
	<label class="flex items-start gap-2 text-sm">
		<Checkbox class="mt-0.5" checked={!!colors} onchange={(e) => useOwnColors(e.currentTarget.checked)} />
		<span>Use my own colours <span class="text-muted">(instead of the palette above)</span></span>
	</label>

	{#if colors}
		<div class="grid gap-3 sm:grid-cols-2">
			{#each COLOR_FIELDS as f (f.key)}
				{@const value = colors[f.key]}
				<div class="grid gap-1">
					<span class="text-sm font-medium" id="theme-{f.key}-label">{f.label}</span>
					<div class="flex items-center gap-2">
						<ColorInput
							aria-labelledby="theme-{f.key}-label"
							value={value && HEX.test(value) ? value : colors.background}
							oninput={(e) => setColor(f.key, e.currentTarget.value)}
						/>
						{#if f.key === 'surface' && !value}
							<span class="text-sm text-muted">Automatic</span>
						{:else}
							<Input
								class="font-mono"
								aria-labelledby="theme-{f.key}-label"
								value={value}
								maxlength={7}
								spellcheck="false"
								onchange={(e) => setColor(f.key, e.currentTarget.value)}
							/>
						{/if}
						{#if f.key === 'surface' && value}
							<Button size="sm" variant="ghost" class="px-1! text-xs! text-muted! underline!" onclick={() => setColor('surface', '')}>Automatic</Button>
						{/if}
					</div>
					<span class="text-xs text-muted">
						{f.hint}
						{#if f.key === 'text'}Contrast {ratio(colors.text, colors.background)} (needs 4.5:1).{/if}
						{#if f.key === 'accent'}Contrast {ratio(colors.accent, colors.background)} (needs 3:1).{/if}
					</span>
				</div>
			{/each}
		</div>
		{#if problems.length}
			<ul class="grid gap-1 rounded-lg border border-danger/40 bg-danger/5 p-3 text-sm text-danger" role="status">
				{#each problems as p (p)}<li>{p}</li>{/each}
			</ul>
		{/if}
	{/if}

	<div class="grid gap-3 sm:grid-cols-2">
		<label class="grid gap-1">
			<span class="text-sm font-medium">Names and headings font</span>
			<Select value={design.theme?.fonts?.display ?? ''} onchange={(e) => setFont('display', e.currentTarget.value)}>
				<option value="">Template default</option>
				{#each fonts as [id, f] (id)}
					<option value={id}>{f.label}</option>
				{/each}
			</Select>
		</label>
		<label class="grid gap-1">
			<span class="text-sm font-medium">Text font</span>
			<Select value={design.theme?.fonts?.body ?? ''} onchange={(e) => setFont('body', e.currentTarget.value)}>
				<option value="">Template default</option>
				{#each fonts.filter(([, f]) => f.use !== 'display') as [id, f] (id)}
					<option value={id}>{f.label}</option>
				{/each}
			</Select>
		</label>
	</div>
	<div class="grid gap-3 sm:grid-cols-3">
		{#each SHAPES as shape (shape.key)}
			<label class="grid gap-1">
				<span class="text-sm font-medium">{shape.label}</span>
				<Select value={shapeValue(shape.key)} onchange={(e) => setShape(shape.key, e.currentTarget.value)}>
					{#each shape.options as [value, label] (value)}
						<option {value}>{label}</option>
					{/each}
				</Select>
			</label>
		{/each}
	</div>
	<p class="text-xs text-muted">Every font falls back to Noto Serif for Hindi, Marathi, Telugu, Tamil, Kannada, Malayalam, Gujarati, Bengali and Punjabi text.</p>
</fieldset>
