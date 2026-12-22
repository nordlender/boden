// Central icon map for the dynamic wizard (see docs/wizard.md's
// `{placeholder}` tokens). Swap a Tabler icon name here and every component
// that renders it via <AppIcon> picks up the change — nothing else to hunt
// through.
export const icons = {
	product: 'tabler:package',
	// A kit is a *bundle* of items, so a distinct icon from
	// `product`'s single package (see schema.ts's `kits` table comment).
	kit: 'tabler:box-multiple',
	// The Catalogue's Add menu (components/catalogue/AddMenu.astro): one icon
	// per kind of thing an admin adds. `item` matches the admin hub's Items
	// tile (a cube); `unit` is a physical object with a serial, hence a barcode.
	item: 'tabler:cube',
	unit: 'tabler:barcode',
	plus: 'tabler:plus',
	// {category_icon} / sub-category tag — both inherited from the item's
	// product, not set per-item. Type (per-item, editable at creation) has
	// been removed in favor of this.
	subCategory: 'tabler:category',
	// {attribute_icon} — used inside the expanded details box as a small
	// section-label icon. The row's own toggle button uses the same
	// `list-details` artwork but as an animated morphicons pair (closed
	// state) — see detailsToggle in icon-nodes.ts, used by DetailsToggle.astro.
	attribute: 'tabler:list-details',
	image: 'tabler:photo',
	// ImageMenu's "Add image" (upload) button.
	upload: 'tabler:upload',
	// `{dropdown_icon}` and `{select_icon}` are gone from here — both are
	// animated with morphicons now (see src/lib/icon-nodes.ts), which needs
	// IconNode data, not an iconify name. Dropdown.astro and SelectIcon.astro
	// render <MorphIcon> directly instead of going through <AppIcon>.
	// The table header's select-all control: opens the None/All/Invert menu.
	selectMenu: 'tabler:square-chevron-down',
	selectNone: 'tabler:circle-dashed',
	selectAll: 'tabler:circle-asterisk',
	selectInvert: 'tabler:percentage-50',
	// {edit_icon} — sits next to an attribute's value in the details box;
	// clicking it reveals the inline edit form for that field.
	edit: 'tabler:pencil',
	// /admin/items/[id]/units: opens the new-note popover on a unit.
	messagePlus: 'tabler:message-plus',
	// Not one of the doc's named placeholders — added for the main-section
	// search bar, which the doc calls for but doesn't assign an icon to.
	search: 'tabler:search',
	// {folder_icon} is gone from here — animated with morphicons now (see
	// folderToggle in src/lib/icon-nodes.ts), used by FileExplorerNode.astro.
	file: 'tabler:file',
	// Navbar Account button. A plain static icon on purpose — not morphicons
	// (see icon-nodes.ts) — since a client-rendered custom element there would
	// interfere with Astro's prefetch of the link it sits on.
	user: 'tabler:user',
	// User menu's dev-mode "Change user" submenu (UserMenuLinks.astro).
	chevronRight: 'tabler:chevron-right',
	// Photo carousel's previous/next buttons (ui/Carousel.astro).
	carouselPrev: 'tabler:chevron-left',
	carouselNext: 'tabler:chevron-right',
	// Orders table (OrdersTable.astro): the layout toggle switches between
	// the compact and detailed row components. (The compact row's view
	// action renders through MorphButton — see icon-nodes.ts.)
	layoutCompact: 'tabler:list',
	layoutDetailed: 'tabler:layout-list',
	// Product page quantity stepper (VariantPicker.astro).
	increment: 'tabler:plus',
	decrement: 'tabler:minus',
	// Attributes grid column heads (AttributeMatrix.astro): a radio-style
	// mark on each key name, filled on the one members choose by.
	variantOn: 'tabler:circle-dot',
	variantOff: 'tabler:circle',
	// The editor's Save bar: "n issues" the product still has.
	warning: 'tabler:alert-triangle',
} as const;

export type IconName = keyof typeof icons;
