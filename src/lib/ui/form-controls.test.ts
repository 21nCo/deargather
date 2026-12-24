import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { expect, it } from 'vitest';
import Checkbox from './Checkbox.svelte';
import ColorInput from './ColorInput.svelte';
import FileInput from './FileInput.svelte';
import Input from './Input.svelte';
import Radio from './Radio.svelte';
import Textarea from './Textarea.svelte';
import Tooltip from './Tooltip.svelte';

const text = (html: string) => createRawSnippet(() => ({ render: () => html }));

it('keeps native attributes and the value on a field', () => {
	const { body } = render(Input, { props: { type: 'date', name: 'date', required: true, value: '2027-03-26', class: 'font-mono' } });
	expect(body).toMatch(/<input\b[^>]*type="date"/);
	expect(body).toMatch(/name="date"/);
	expect(body).toMatch(/\srequired/);
	expect(body).toMatch(/value="2027-03-26"/);
	expect(body).toMatch(/class="ed-input font-mono"/);
});

it('renders the text of a multi-line field, escaped', () => {
	const { body } = render(Textarea, { props: { name: 'message', value: 'One\n<b>' } });
	expect(body).toMatch(/<textarea\b[^>]*name="message"[^>]*rows="3"[^>]*>One\n&lt;b><\/textarea>/);
});

it('serializes checked state, name and value', () => {
	expect(render(Checkbox, { props: { name: 'on', checked: true } }).body).toMatch(/<input\b(?=[^>]*type="checkbox")(?=[^>]*name="on")[^>]*\schecked/);
	expect(render(Checkbox, { props: { name: 'on', checked: false } }).body).not.toMatch(/\schecked/);
	expect(render(Radio, { props: { name: 'pick', value: 'a', checked: true } }).body).toMatch(/<input\b(?=[^>]*type="radio")(?=[^>]*name="pick")(?=[^>]*value="a")[^>]*\schecked/);
	expect(render(ColorInput, { props: { value: '#aabbcc' } }).body).toMatch(/<input\b(?=[^>]*type="color")[^>]*value="#aabbcc"/);
});

it('puts file attributes on the hidden input and the name on its button', () => {
	const { body } = render(FileInput, { props: { accept: 'image/*', multiple: true, disabled: true, label: 'Add photos', children: text('<span>Add</span>') } });
	const input = body.match(/<input\b[^>]*>/)?.[0];
	expect(input).toMatch(/type="file"/);
	expect(input).toMatch(/accept="image\/\*"/);
	expect(input).toMatch(/\smultiple/);
	expect(input).toMatch(/tabindex="-1"/);
	const button = body.match(/<button\b[^>]*>/)?.[0];
	expect(button).toMatch(/type="button"/);
	expect(button).toMatch(/aria-label="Add photos"/);
	expect(button).toMatch(/\sdisabled/);
});

it('hides the tooltip bubble from screen readers and leaves the control as it is', () => {
	const { body } = render(Tooltip, { props: { text: 'Back', children: text('<a href="/dashboard" aria-label="Back">x</a>') } });
	expect(body).toContain('<a href="/dashboard" aria-label="Back">x</a>');
	expect(body).toMatch(/<span aria-hidden="true"[^>]*>\s*Back\s*<\/span>/);
	expect(body).not.toMatch(/\stitle=/);
});
