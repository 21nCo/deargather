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
	const roomAbove = anchor.top - gap - edge;
	const roomBelow = viewport.height - anchor.bottom - gap - edge;
	const above = roomBelow < panel.height && roomAbove > roomBelow;
	const maxHeight = Math.max(0, above ? roomAbove : roomBelow);
	const height = Math.min(panel.height, maxHeight);
	return {
		left: Math.max(edge, Math.min(anchor.left, viewport.width - panel.width - edge)),
		top: above ? anchor.top - gap - height : anchor.bottom + gap,
		maxHeight,
		above
	};
}
