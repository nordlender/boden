// Opens a collapsed ui/AddPanel (an ExpandBox) named by the URL hash, e.g.
// `/admin/items#add-item-panel` from the Catalogue's Add menu, then moves
// focus to its first field. Clicks the panel's own trigger rather than
// flipping attributes, so ExpandBox's script stays the one owner of its
// open/closed state.
//
// A panel can sit in a `<div data-reveal-panel="<id>" hidden>` wrapper so it
// takes no room until it's asked for (the Catalogue's Add menu is the one
// entry point); the wrapper is shown before opening and hidden again once
// the panel closes (Cancel, or its own header toggle).
const watched = new WeakSet<Element>();

function revealWrapper(id: string, panel: HTMLElement): void {
	const wrapper = document.querySelector<HTMLElement>(`[data-reveal-panel="${CSS.escape(id)}"]`);
	if (!wrapper) return;
	wrapper.hidden = false;
	if (watched.has(panel)) return;
	watched.add(panel);
	new MutationObserver(() => {
		if (panel.hasAttribute('data-open')) return;
		// Let the collapse finish before the wrapper leaves the layout.
		window.setTimeout(() => {
			if (panel.hasAttribute('data-open')) return;
			wrapper.hidden = true;
			// Drop the hash so a reload doesn't reopen what was just closed.
			if (location.hash === `#${id}`) history.replaceState(history.state, '', location.pathname + location.search);
		}, 260);
	}).observe(panel, { attributes: true, attributeFilter: ['data-open'] });
}

export function openPanelFromHash(hash: string = location.hash): void {
	const id = decodeURIComponent(hash.replace(/^#/, ''));
	if (!id) return;
	const panel = document.getElementById(id);
	if (!panel?.hasAttribute('data-expand-panel')) return;
	revealWrapper(id, panel);
	if (!panel.hasAttribute('data-open')) {
		document.querySelector<HTMLElement>(`[data-expand-target="${CSS.escape(id)}"]`)?.click();
	}
	panel.scrollIntoView({ block: 'nearest' });
	// The name field when there is one (AddRecordFields' `add-<noun>-name`),
	// since an image is optional; otherwise the first field.
	const field =
		panel.querySelector<HTMLElement>('input[id$="-name"]') ??
		panel.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea');
	field?.focus({ preventScroll: true });
}
