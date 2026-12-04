// Opens the add panel named by the URL hash, e.g. `/admin/products#add-item-panel`
// from the Catalogue's Add menu, then moves focus to its first field.
//
// Two kinds of panel:
// - a ui/Modal <dialog> (Add product / item / kit): shown with showModal(), which doesn't
//   scroll the page.
// - a collapsed ui/AddPanel, i.e. an ExpandBox (Add units): opened
//   by clicking its own trigger rather than flipping attributes, so
//   ExpandBox's script stays the one owner of its open/closed state.
export function openPanelFromHash(hash: string = location.hash): void {
	const id = decodeURIComponent(hash.replace(/^#/, ''));
	if (!id) return;
	const panel = document.getElementById(id);
	if (panel instanceof HTMLDialogElement) {
		if (!panel.open) panel.showModal();
	} else if (panel?.hasAttribute('data-expand-panel')) {
		if (!panel.hasAttribute('data-open')) {
			document.querySelector<HTMLElement>(`[data-expand-target="${CSS.escape(id)}"]`)?.click();
		}
		panel.scrollIntoView({ block: 'nearest' });
	} else {
		return;
	}
	// The name field when there is one (`add-<noun>-name`), since an image
	// is optional; otherwise the first field.
	const field =
		panel.querySelector<HTMLElement>('input[id$="-name"]') ??
		panel.querySelector<HTMLElement>('input:not([type="hidden"]), select, textarea');
	field?.focus({ preventScroll: true });
}
