/** True when the visitor or the invitation asked for no animation. */
export function motionDisabled(node?: Element | null): boolean {
	if (typeof window === 'undefined') return true;
	if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
	return !!node?.closest('[data-motion="none"]');
}

/**
 * Fade/slide an element in when it scrolls into view.
 * Server-rendered markup stays visible; hiding only happens once JS runs.
 */
export function reveal(node: HTMLElement | SVGElement, opts: { delay?: number } = {}) {
	if (motionDisabled(node)) return {};
	node.dataset.reveal = 'pending';
	node.style.setProperty('--reveal-delay', `${opts.delay ?? 0}ms`);
	const io = new IntersectionObserver(
		(entries) => {
			if (entries.some((e) => e.isIntersecting)) {
				node.dataset.reveal = 'in';
				io.disconnect();
			}
		},
		{ threshold: 0.12, rootMargin: '0px 0px -8% 0px' }
	);
	io.observe(node);
	return { destroy: () => io.disconnect() };
}
