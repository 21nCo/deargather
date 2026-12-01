import { motionDisabled } from '#lib/invitation/motion.ts';

/**
 * State for a template's opening screen (doors, envelope, curtain): locks page scroll while
 * it is up, keeps Tab inside it, and removes it once its animation has played.
 * Create it during component initialisation.
 */
export class OpeningGate {
	stage = $state<'closed' | 'opening' | 'gone'>('closed');
	el = $state<HTMLElement>();

	#onopen: () => void;
	#duration: number;

	/** `duration`: how long the opening animation runs, in ms. */
	constructor(onopen: () => void, duration: number) {
		this.#onopen = onopen;
		this.#duration = duration;
		$effect(() => {
			if (this.stage === 'gone') return;
			const html = document.documentElement;
			const prev = html.style.overflow;
			html.style.overflow = 'hidden';
			return () => {
				html.style.overflow = prev;
			};
		});
	}

	open = () => {
		if (this.stage !== 'closed') return;
		this.#onopen();
		const reduced = motionDisabled(this.el);
		this.stage = 'opening';
		setTimeout(() => (this.stage = 'gone'), reduced ? 450 : this.#duration);
	};

	/** Keep keyboard focus on the gate's buttons while it is open (it is a modal dialog). */
	trapTab = (e: KeyboardEvent) => {
		if (e.key !== 'Tab' || !this.el) return;
		const f = [...this.el.querySelectorAll<HTMLElement>('button')];
		const i = f.indexOf(document.activeElement as HTMLElement);
		const next = e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i + 1) % f.length;
		e.preventDefault();
		f[next]?.focus();
	};
}
