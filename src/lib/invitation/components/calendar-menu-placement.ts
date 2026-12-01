interface Size {
	width: number;
	height: number;
}

/** Keep the menu in view and leave the trigger available to close it. */
export function calendarMenuPlacement(
	anchor: Pick<DOMRectReadOnly, 'left' | 'top' | 'bottom'>,
	panel: Size,
	viewport: Size
) {
	const edge = 16;
	const gap = 6;
	const roomBelow = viewport.height - anchor.bottom;
	const above = roomBelow < panel.height + gap + edge && anchor.top > roomBelow;
	const targetTop = above ? anchor.top - gap - panel.height : anchor.bottom + gap;
	return {
		left: Math.max(edge, Math.min(anchor.left, viewport.width - panel.width - edge)),
		top: Math.max(edge, Math.min(targetTop, viewport.height - panel.height - edge)),
		above
	};
}
