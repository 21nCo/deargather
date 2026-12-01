interface Size {
	width: number;
	height: number;
}

interface Viewport extends Size {
	left?: number;
	top?: number;
}

export const CALENDAR_MENU_EDGE = 16;

/** Express a client rectangle in the coordinates used by fixed positioning. */
export function calendarMenuAnchor(
	anchor: Pick<DOMRectReadOnly, 'left' | 'right' | 'top' | 'bottom'>,
	documentBox: Pick<DOMRectReadOnly, 'left' | 'top'>,
	viewport: Pick<VisualViewport, 'offsetLeft' | 'offsetTop' | 'pageLeft' | 'pageTop'>
) {
	const clientLeft = documentBox.left + viewport.pageLeft - viewport.offsetLeft;
	const clientTop = documentBox.top + viewport.pageTop - viewport.offsetTop;
	return {
		left: anchor.left - clientLeft,
		right: anchor.right - clientLeft,
		top: anchor.top - clientTop,
		bottom: anchor.bottom - clientTop
	};
}

/** Keep the menu in view and leave the trigger available to close it. */
export function calendarMenuPlacement(
	anchor: Pick<DOMRectReadOnly, 'left' | 'top' | 'bottom'>,
	panel: Size,
	viewport: Viewport
) {
	const { left = 0, top = 0, width, height } = viewport;
	const edge = CALENDAR_MENU_EDGE;
	const gap = 6;
	const roomAbove = anchor.top - top - gap - edge;
	const roomBelow = top + height - anchor.bottom - gap - edge;
	const above = roomBelow < panel.height && roomAbove > roomBelow;
	const maxHeight = Math.max(0, above ? roomAbove : roomBelow);
	const panelHeight = Math.min(panel.height, maxHeight);
	return {
		left: Math.max(left + edge, Math.min(anchor.left, left + width - panel.width - edge)),
		top: above ? anchor.top - gap - panelHeight : anchor.bottom + gap,
		maxHeight,
		above
	};
}
