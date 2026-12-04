// Column template shared by the Items tab's header row, item rows and set
// rows (items.astro's header, ItemRow, SetLine), so every column lines up
// across product groups structurally rather than by eyeballed widths.
//
// sm+:    select | image | item | attributes | on shelf (links to units) | details
// mobile: select | image | item (attributes beneath) | on shelf | details
//
// Attributes get the larger share: they're what tells sibling items apart,
// and item names are often long but repeat the product's.
export const ITEM_GRID_STYLE =
	'--grid-cols: 2.5rem 2.75rem minmax(0,1fr) auto 2.5rem; --grid-cols-sm: 2.5rem 2.75rem minmax(0,1fr) minmax(0,1.3fr) 6rem 2.5rem';

// For cells that only exist in the sm+ layout.
export const SM_ONLY = 'hidden sm:block';
