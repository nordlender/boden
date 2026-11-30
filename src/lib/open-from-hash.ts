// Opens a collapsed ui/AddPanel (an ExpandBox) named by the URL hash, e.g.
// `/admin/items#add-item-panel` from the Catalogue's Add menu, then moves
// focus to its first field. Clicks the panel's own trigger rather than
// flipping attributes, so ExpandBox's script stays the one owner of its
// open/closed state.
export function openPanelFromHash(hash: string = location.hash): void {
	const id = decodeURIComponent(hash.replace(/^#/, ''));
	if (!id) return;
	const panel = document.getElementById(id);
	if (!panel?.hasAttribute('data-expand-panel')) return;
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
