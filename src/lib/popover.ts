// Client-side runtime for Popover.astro: the document-level listeners that
// position every [data-popover] element, plus `openPopover` for scripts that
// open one themselves.
//
// Lives in a module rather than inline in Popover.astro's <script> so load
// order is guaranteed by imports instead of by where Astro happens to emit
// each component's script. A script that opens a popover on page load
// (AssignWarning.astro) could otherwise run before Popover.astro's script —
// Astro emits a component's script where it first renders — so the opening
// popover's `beforetoggle` fired with no listener and it painted at the
// browser's default spot. Importing `openPopover` from here means this
// module (and its listeners) has always run first: ES modules evaluate
// their imports before themselves, and a module only ever evaluates once,
// however many scripts import it.
//
// One listener set covers every Popover instance — same pattern as
// Modal.astro's document-level click delegation.
//
// A popover is promoted to the top layer (and becomes visible/UA-styled,
// with no positioning of ours applied yet) as part of showPopover()'s
// synchronous work, but the `toggle` event that lets us measure and then
// position it is dispatched as a separate, later task — so there's a real
// gap where an opening popover would otherwise paint at its unpositioned
// default spot before jumping to the right place. `beforetoggle` (sync,
// fires first) hides it; `toggle` positions it and reveals it, so nothing
// paints in between.
//
// Placements (data-popover-placement, set by Popover.astro):
// - "center" (default): centered in the viewport by CSS (Popover.astro's
//   classes); this module only caps its size to the viewport.
// - "anchor": placed on `side` of its anchor element, flipped to the
//   opposite side if only that one has room, then clamped to the viewport.
// - "fill-parent": spans the anchor's closest [data-popover-container].
//
// The anchor is the element that actually opened the popover (see
// resolveAnchor) and is remembered while it's open, so resize/scroll keep
// it attached to the same element. An anchored popover with no anchor to be
// found falls back to the viewport center rather than its top-left corner.

type Side = 'top' | 'bottom' | 'left' | 'right';

const GAP = 8; // px between the popup and the element it's placed against
const EDGE_MARGIN = 8; // px kept clear of the viewport edge

const OPPOSITE: Record<Side, Side> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };

// Anchor passed explicitly via openPopover(), consumed on the next open.
const explicitAnchors = new WeakMap<HTMLElement, Element>();
// Last element clicked that targets each popover id — the fallback for
// browsers without ToggleEvent.source.
const lastInvokers = new Map<string, Element>();
// Anchor resolved at open time, kept for repositioning while open.
const openAnchors = new WeakMap<HTMLElement, Element>();

function clamp(value: number, size: number, viewportSize: number) {
	return Math.min(Math.max(value, EDGE_MARGIN), Math.max(EDGE_MARGIN, viewportSize - size - EDGE_MARGIN));
}

function isPopover(target: EventTarget | null): target is HTMLElement {
	return target instanceof HTMLElement && target.hasAttribute('data-popover');
}

function placementOf(popover: HTMLElement) {
	return popover.dataset.popoverPlacement ?? 'center';
}

// Which element an opening popover attaches to, most specific first:
// 1. an anchor handed to openPopover(popover, { anchor });
// 2. ToggleEvent.source — the invoker button that opened it (newer browsers);
// 3. the last clicked [popovertarget] invoker for this id (older browsers);
// 4. the first [popovertarget] invoker outside the popover itself — never its
//    own Cancel button, which also targets it — for script-opened popovers.
function resolveAnchor(popover: HTMLElement, source: Element | null | undefined): Element | null {
	const explicit = explicitAnchors.get(popover);
	explicitAnchors.delete(popover);
	if (explicit?.isConnected) return explicit;
	if (source && !popover.contains(source)) return source;
	const invoker = lastInvokers.get(popover.id);
	lastInvokers.delete(popover.id);
	if (invoker?.isConnected && !popover.contains(invoker)) return invoker;
	const invokers = document.querySelectorAll(`[popovertarget="${CSS.escape(popover.id)}"]`);
	return Array.from(invokers).find((el) => !popover.contains(el)) ?? null;
}

// Caps the popover to the viewport before measuring, so one that's too big
// to fit shrinks instead of just having its position clamped — which would
// otherwise still push it past the opposite edge. The inline cap is cleared
// first so the class's own max (e.g. max-w-sm) is what's read: reading back
// our own earlier cap would only ever shrink it, never let it grow back
// after the viewport gets larger again.
function capToViewport(popover: HTMLElement) {
	popover.style.maxWidth = '';
	popover.style.maxHeight = '';
	const style = getComputedStyle(popover);
	const maxWidth = parseFloat(style.maxWidth) || Infinity;
	const maxHeight = parseFloat(style.maxHeight) || Infinity;
	popover.style.maxWidth = `${Math.min(maxWidth, window.innerWidth - 2 * EDGE_MARGIN)}px`;
	popover.style.maxHeight = `${Math.min(maxHeight, window.innerHeight - 2 * EDGE_MARGIN)}px`;
}

// Whether a popover of this size fits on `side` of the anchor rect.
function fits(side: Side, anchor: DOMRect, pop: DOMRect) {
	if (side === 'top') return anchor.top - GAP - pop.height >= EDGE_MARGIN;
	if (side === 'bottom') return anchor.bottom + GAP + pop.height <= window.innerHeight - EDGE_MARGIN;
	if (side === 'left') return anchor.left - GAP - pop.width >= EDGE_MARGIN;
	return anchor.right + GAP + pop.width <= window.innerWidth - EDGE_MARGIN;
}

function placeOnSide(side: Side, anchor: DOMRect, pop: DOMRect) {
	switch (side) {
		case 'top':
			return { top: anchor.top - pop.height - GAP, left: anchor.left + anchor.width / 2 - pop.width / 2 };
		case 'bottom':
			return { top: anchor.bottom + GAP, left: anchor.left + anchor.width / 2 - pop.width / 2 };
		case 'left':
			return { top: anchor.top + anchor.height / 2 - pop.height / 2, left: anchor.left - pop.width - GAP };
		case 'right':
			return { top: anchor.top + anchor.height / 2 - pop.height / 2, left: anchor.right + GAP };
	}
}

function positionPopover(popover: HTMLElement) {
	const placement = placementOf(popover);
	if (placement !== 'fill-parent') capToViewport(popover);
	// Centered by CSS (Popover.astro), nothing more to do.
	if (placement === 'center') return;

	const anchor = openAnchors.get(popover);
	if (!anchor?.isConnected) {
		// Nothing to attach to: undo the anchored layout's `inset-auto m-0`
		// so the UA's centered popover layout applies instead.
		popover.style.inset = '0';
		popover.style.margin = 'auto';
		popover.style.width = '';
		capToViewport(popover);
		return;
	}
	popover.style.inset = '';
	popover.style.margin = '';
	const anchorRect = anchor.getBoundingClientRect();

	if (placement === 'fill-parent') {
		const container = anchor.closest<HTMLElement>('[data-popover-container]');
		if (!container) {
			console.warn(
				`Popover #${popover.id}: placement="fill-parent" but no ancestor has data-popover-container — falling back to the anchor's own width.`,
			);
		}
		const rect = container?.getBoundingClientRect() ?? anchorRect;
		const width = Math.min(rect.width, window.innerWidth - 2 * EDGE_MARGIN);
		popover.style.width = `${width}px`;
		popover.style.maxWidth = 'none';
		// Measured after the width change: content commonly wraps
		// differently at the container's width.
		const height = popover.getBoundingClientRect().height;
		popover.style.left = `${clamp(rect.left, width, window.innerWidth)}px`;
		popover.style.top = `${clamp(anchorRect.top, height, window.innerHeight)}px`;
		return;
	}

	// "anchor": content-sized, on the preferred side unless only the
	// opposite one has room, then clamped so it never runs off an edge.
	// Only valid once the popover is in the top layer (from `toggle`, not
	// `beforetoggle`, where an opening popover's rect is still zero-sized).
	const popRect = popover.getBoundingClientRect();
	const preferred = (popover.dataset.popoverSide ?? 'top') as Side;
	const flip = !fits(preferred, anchorRect, popRect) && fits(OPPOSITE[preferred], anchorRect, popRect);
	const side = flip ? OPPOSITE[preferred] : preferred;
	const { top, left } = placeOnSide(side, anchorRect, popRect);
	popover.style.left = `${clamp(left, popRect.width, window.innerWidth)}px`;
	popover.style.top = `${clamp(top, popRect.height, window.innerHeight)}px`;
}

// Remember which invoker was clicked, before the browser's own popovertarget
// activation runs (capture phase), for browsers without ToggleEvent.source.
// Keyboard activation of a button dispatches `click` too.
document.addEventListener(
	'click',
	(event) => {
		const invoker = event.target instanceof Element ? event.target.closest('[popovertarget]') : null;
		const id = invoker?.getAttribute('popovertarget');
		// Only invokers that can open it: not a Cancel (action "hide").
		if (invoker && id && invoker.getAttribute('popovertargetaction') !== 'hide') lastInvokers.set(id, invoker);
	},
	true,
);

// Neither toggle event bubbles, so both need the capture phase to reach a
// document-level listener at all.
document.addEventListener(
	'beforetoggle',
	(event) => {
		const popover = event.target;
		if (!isPopover(popover) || !(event instanceof ToggleEvent) || event.newState !== 'open') return;
		popover.style.visibility = 'hidden';
		if (placementOf(popover) === 'center') return;
		const source = (event as ToggleEvent & { source?: Element | null }).source;
		const anchor = resolveAnchor(popover, source);
		if (anchor) openAnchors.set(popover, anchor);
		else openAnchors.delete(popover);
	},
	true,
);

// `toggle` fires after an opening popover has already been added to the
// top layer, so its bounding rect reflects its real size rather than
// reading as zero (unlike at `beforetoggle` time).
document.addEventListener(
	'toggle',
	(event) => {
		const popover = event.target;
		if (!isPopover(popover) || !(event instanceof ToggleEvent)) return;
		if (event.newState !== 'open') {
			openAnchors.delete(popover);
			return;
		}
		positionPopover(popover);
		popover.style.visibility = '';
	},
	true,
);

// A fixed-position popover doesn't move with its anchor on its own: re-place
// open ones when the viewport resizes or anything scrolls (capture, since
// scroll doesn't bubble from scrollable elements), at most once per frame.
function isOutOfView(rect: DOMRect) {
	return rect.bottom <= 0 || rect.top >= window.innerHeight || rect.right <= 0 || rect.left >= window.innerWidth;
}

let frame = 0;
function scheduleReposition() {
	if (frame) return;
	frame = requestAnimationFrame(() => {
		frame = 0;
		document.querySelectorAll<HTMLElement>('[data-popover]:popover-open').forEach((popover) => {
			// Anchor scrolled fully out of view: close rather than pin the
			// popover to the viewport edge over unrelated content.
			const anchor = openAnchors.get(popover);
			if (anchor && isOutOfView(anchor.getBoundingClientRect())) popover.hidePopover();
			else positionPopover(popover);
		});
	});
}
window.addEventListener('resize', scheduleReposition);
document.addEventListener('scroll', scheduleReposition, { capture: true, passive: true });

/**
 * Opens a Popover.astro popover from script. Use this instead of a bare
 * `el.showPopover()` whenever a script opens a popover without a user click
 * on its `popovertarget` trigger (on page load, after a redirect, from a
 * plain button's click handler, ...): importing it is what guarantees the
 * positioning listeners above are registered before the popover opens (see
 * the file comment).
 *
 * `anchor` attaches an "anchor"/"fill-parent" popover to that element;
 * without it the popover's first `popovertarget` invoker is used, and with
 * neither it opens centered. Ignored for "center" popovers.
 */
export function openPopover(popover: HTMLElement, options: { anchor?: Element } = {}): void {
	// beforetoggle runs synchronously inside showPopover() and consumes the
	// anchor; the finally covers the cases where it doesn't fire (already
	// open, centered, ...), so a stale anchor can't hijack a later open.
	if (options.anchor) explicitAnchors.set(popover, options.anchor);
	try {
		if (!popover.matches(':popover-open')) popover.showPopover();
	} finally {
		explicitAnchors.delete(popover);
	}
}
