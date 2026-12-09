# Dynamic wizard
We want to rethink the admin wizard. Our idea is that the last one is too rigid, although it does offer some quality of life features that make it faster to assign some data to items, such as attributes and images.

> Status: superseded in layout by the **Catalogue** (see "Catalogue (current layout)" at the end of this doc). The item concepts below (incremental ids, inherited classification, per-item attribute values, the details box, Set product/image, delete with confirmation) all still hold; the two stacked Unassigned/Assigned panels, the always-visible button strip and the table header described below were replaced. Later additions not described in detail below: kits, physical units (`/admin/items/[id]/units`), and products, which now carry the whole catalogue (`/admin/products`).

## Semantic info
Just some info before we start:
- Text enclosed in a curly bracket is a placeholder for some icon or variable. For example {img_icon} would be an icon that we can change later in some centralized file that contains these variables. Exactly how is up to you, but look for any features in Astro that offer this. See astro.build/integrations/.
- A "----" signifies whitespace.
- A bar, "|" separates divs or components, etc, and should generally not be an actual bar.

### Icon list
We will use tabler icons: https://github.com/tabler/tabler-icons

For your convenience later:
- {product_icon}
- {subcategory_icon} — new. Marks an item's sub-category, inherited from its product. See "What's inherited from the product" below. (Type, a per-item field independent of product, was tried and then removed — category/sub-category replaced it.)
- {attribute_icon} — a small label icon used inside the expanded details box's Attributes section. Not a standalone button anymore — see "Details button" below.
- {details_icon} — new. Same artwork as {attribute_icon} (`list-details`), but this is the row's expand/collapse toggle, not a menu. Morphs to a chevron-up/circle-chevron-up icon while the details box is open.
- {img_icon}
- {select_icon} — per-row checkbox only now, two states (unchecked/checked). No longer shared with the header.
- {select_menu_icon} — new. The table header's select-all control: a fixed dropdown trigger, not a tri-state icon that mirrors selection state. Replaces the old {select_header_icon} idea.
- {select_none_icon} — new. "None" option in the select menu.
- {select_all_icon} — new. "All" option in the select menu.
- {select_invert_icon} — new. "Invert" option in the select menu.
- {dropdown_icon} dynamic

## Why
The reason we want to change it is that we think that it might be a bit too rigid for a not-too-techsavvy admin. We want to make it very easy to understand. We also believe that if we use the previous more standardized approach, it will be so rigid that it will be difficult to implement new intuitive featuress.

We want to allow bulk adding/editing details for different items, so we need to accomodate this by thinking cleverly about how these features work.

## What is the dynamic wizard?
The dynamic wizard is going to rethink how we add products and items. Instead of starting with adding products, we start with adding items.

First, the admins adds as many items as they want. They later create a product, which they then add items to. In the schema the link is `items.productId` (nullable until the item is assigned); products never reference items — see `docs/schema.md`.

When adding items, the admin will have two sections with several panels. The central main section and a sidebar on the right.

### Main section
In the main section is where the header/title, a search bar, and all the items will be.
The search bar must be able to match on both products and items — e.g. searching
"Rain Jacket" should surface every item belonging to a Rain Jacket product, not just
items whose own name contains the text. (Not implemented yet — noted for later.) Items will be divided into two panels. The top panel is unassigned items. These items do not belong to a product yet. The bottom panel is assigned panels. Whether an item is assigned or not is loaded on page load by iterating over all products, and then listing items. We load some of this info into the sidebar, which we will describe further later. We also want to group all items that are 

Both of the panels will be very similar. The items will be displayed in a table format, with small images. We will make a table component, a header component, and then two components for each panel that each have this list component. We will also make a component for each item in the list.

Items will be selectable, display an item id, a small image, and the item id will be generated incrementally. Thus, we need to go over how items are created. It will show how many are on the shelf right now, and how many the total stock is (the amount of items rented out is total_stock-in_stock). Total stock is the number of the item's active units, not a stored column — see `docs/schema.md`. The look of each item will be:
| {select_icon} | Image | item id | item name | {subcategory_icon} sub-category | {product_icon} product | in_stock / total_stock | {details_icon} |

(The sub-category and product cells only appear in the Assigned panel — an unassigned item has no product yet, so nothing to inherit. See "What's inherited from the product" below. The last column is untitled — see "Details button".)

#### Table header
Above the list, below the button strip, there's a header row with column labels (Item, Sub-category, Product, Stock) and the select-all control sitting in the same column as every row's {select_icon}, so the two line up exactly. The last column (the details toggle) is deliberately left untitled.

The select-all control uses {select_menu_icon} as its icon — a fixed dropdown trigger, not something that changes to reflect "some/all selected" — and opens a menu:
- {select_none_icon} None
- {select_all_icon} All
- {select_invert_icon} Invert (inverts the selected and unselected items, aka invert selection)

This replaces the original plan of putting an "n selected" count and a Select dropdown in the button strip above the table — that control moved down into the table header instead, so the button strip below is now only item-mutating actions.

Above the panels in the main section we will have a strip of buttons. There will be one strip for assigned items, and one for unassigned items. We will first explain all buttons, and then show the layout for each panel.

Add item: Add an item. This will spawn a small panel beneath the buttons, and grey out the other buttons. It will also disable selections until it has been either canceled or saved.
This panel is a component. It will have an automatically generated id, but note that since we want all item ids to be incremental, we need to make sure that this does not increment the counter in the database until the item is confirmed/saved.
The fields of the add item panel will be:
Image (optional) | item id (not editable, automatically generated) | item name (required)

Description and category/sub-category used to be fields here (description as free text, category as a "type" dropdown with an inline "Add type" action). Both are removed — see "What's inherited from the product" below for why there's nothing product-dependent left to set at item creation.

{dropdown_icon} Set: A dropdown button which has the following options:
- {img_icon} Set image
- {product_icon} Set product — also how you reassign an item that's already assigned to a different product. There is no separate Assign/Unassign button; Set product covers both assigning and reassigning.

#### Unassigned items
Button strip:
| Set | ---- | (trash) |

| List |

#### Assigned items
Button strip:
| Set | ---- | (trash)

The delete button is icon-only. It is `secondary` with nothing selected and filled (`danger-filled`) once items are selected; clicking it asks for confirmation in a popover (or shows a "select at least one item" hint if nothing is selected).

| List |

### Sidebar
The top panel is the properties of the currently selected items.

One panel is for image files, such that they can drag and drop an image onto 

## What's inherited from the product
An earlier version of this plan gave items their own per-item **Type** field, independent of product — that's been removed. Everything classification/description-shaped about an item now comes from whichever product it's assigned to, nothing is set on the item itself:

- **Category** and **Sub-category** ({subcategory_icon}) — only Sub-category gets its own table column right now; Category isn't surfaced at the item level yet.
- **Description** — shown in the item's details box (see "Details button" below), not set in the Add Item panel. This matters most on the product page shown to end users, not really the admin wizard.
- **Attributes** ({attribute_icon}) — a labeled key/value list, also shown in the details box.

None of these exist until the item is assigned to a product. An unassigned item's details box says so explicitly rather than showing blank fields.

## Details button
The last, untitled column's button ({details_icon}) expands a box directly beneath its row — within the table, so later rows shift down beneath it, not a floating popover — showing a bigger image, the item's description, and its attributes (all inherited from the product, see above). Hitting the button again collapses it. While open, the icon morphs into a chevron-up/circle-chevron-up to show state.

This replaces the original plan's Attributes button, which just opened a small menu.

## Handoff: DB / schema work
Resolved — see `docs/schema.md`, which replaces `schema_v2.md`/`schemav2.ts`
entirely:
- Attributes are now a template/value split: `productAttributeKeys` (the
  field names, scoped to the product) and `itemAttributeValues` (each
  item's own value per field). The old item-scoped `itemAttributes` table
  is gone.
- `products` now carries `categoryId`, `subcategoryId` (new `subcategories`
  table, one level deep, e.g. Protection -> Cams), and `description`.
- `items.productId` is nullable — an item can exist unassigned, matching
  this doc's premise.

Wired up to real data. `docs/schema.md`'s "Work notes" section's
application-layer pieces are all implemented in `src/lib/wizard.ts` (plus
`src/lib/wizardArticles.ts` for archive/set-image, shared with kits) and
`src/pages/api/wizard/**/*.ts` (archive, set-image and set-product under
`[kind]/`, e.g. `/api/wizard/items/archive`), and the wizard now lives in the catalogue at `/admin/products`
(`src/pages/admin/products.astro`), reading and writing the real database
instead of mock data — the "Set product" reassignment transaction, fanning
out new template fields to existing items, the red hint next to the
Details button when a product has no attribute template yet, and the bulk
"Set attributes" pop-up (with its same-template guard) reachable from the
Set dropdown.

Every write action (Add item/kit/product, Set product, Delete, bulk
attribute edits, the product editor's Save) is a plain HTML form POSTing to an `/api/wizard/*` route that
redirects back — matching the form-post convention already established in
the cart-page/api-test worktrees, not a client-side JSON API. Row
selection is real `<input type="checkbox">` elements (no selection-
tracking JS) associated with their panel's form via the `form=` attribute
rather than DOM nesting, so the selection form never has to wrap the
tables, and HTML forms can't nest.

Auth: the whole of `/admin` and `/api/wizard` is gated to admins by `src/middleware/prefixes.ts`, and each endpoint is also wrapped in `withRole('admin', …)` (the `[kind]` routes check `requireAdmin` via `readVariantRequest`).

Set image: the Set dropdown's "Set image" opens `ImageMenu.astro` — pick from the uploaded-files explorer, upload a new file (`POST /api/admin/images`), or paste a URL — and applies it to all selected items via `/api/wizard/items/set-image`.

Add item: the Add Item panel is a collapsible `ExpandBox`, collapsed by default; the button strip's "Add item" shortcut opens it and focuses the name field.

## Catalogue (current layout)

`/admin/products` and `/admin/units` are the two tabs of one **Catalogue** (`src/components/catalogue/CatalogueShell.astro`), with one "Catalogue" link in the admin navbar and one tile on the admin hub. Items and kits have no pages of their own: every item and kit an admin works with sits under a product, and a product is shown as its table. Each tab is its own route, so every view is linkable and reads without JavaScript.

- **Shared header:** page title, an **Add** menu (Product, Item, Kit, Units for a chosen item — `AddMenu.astro`), the tab row with live counts, and one search box (`GET ?q=`; every whitespace-separated term must match some field, `src/lib/catalogue.ts`'s `matchesSearch`), carried over when switching tabs. The Add dialogs are rendered by the shell on both tabs. With `locked` (product edit mode) the header is inert.
- **Products tab** (`src/pages/admin/products.astro`, data from `src/lib/productAdmin.ts`'s `getCatalogue`): one card of product sections (`ProductSection.astro`), alphabetical. A section's band shows the title, an Unpublished / Published badge, an amber dot when the product has work to do, its sub-category, item or kit count, units (linking to the Units tab) and **Edit**. Open, it shows the product's table (`ProductTable.astro`): items with one column per attribute key, the variant column tinted and marked, blank values flagged; or kits with label and contents. Each row has a checkbox, a photo that opens large (`ImageLightbox.astro`), name, `#id · n units`, and on shelf / owned (linking to the item's units). Empty products say so, with Edit.
- **Needs a product:** items and kits without a product collect in a card on top, only when there are any.
- **Filters:** chips All · Needs work · Needs a product (`?show=needs-work|unassigned`). Under Needs work each product shows "N to fix" instead of the dot. A product needs work when it has a blocking issue, or, once Published, any issue (`productReadiness.ts`'s `workIssues`).
- **Row size:** a Compact / Detailed toggle (`ui/LayoutToggle.astro`, stored per browser as `catalogue-row-size`). Detailed gives rows two lines of text and a larger photo. The page root carries `data-rows` on `group/catalogue`, read before paint.
- **Edit mode** (`?edit=<id>`, `ProductEditor.astro`): the product's table turns into fields and the rest of the product opens below it; every other section closes and is inert, the header is locked and the selection bar is gone, until **Save** or **Cancel** (leaving with unsaved changes asks first). One form, one Save (`POST /api/products/[id]/save`, `src/lib/productSaveForm.ts` + `src/lib/productSave.ts`, one transaction): values, the variant (a radio on each column name; click it again or Clear to unset), new columns (+ Column), new rows (+ Add item / + Add set), names, kit labels and contents (`KitContentsField.astro`), details (`ProductDetailsFields.astro`: title, description, category, sub-category, links), the photo (the right column, picked with `ImageMenu` in a dropdown) and shop visibility (by Save). An empty product first asks whether it holds items or kits. What's to fix is recomputed live from the fields with `productReadiness.ts` and shown in the Save bar as "n issues", which lists them on hover or click.
- **Publishing:** an empty product ("Product is empty") is always work but never blocks: it may stay Published, and the shop shows nothing for it. Other issues are blocking (several items and no columns, no variant, blank values, repeated variant values, an empty kit, kits members can't tell apart) or details (no photo, description or category). Published can't be chosen while something blocks it; if it's saved anyway, the server saves the product Unpublished and returns to edit mode with a notice.
- **The publish rule** (`src/lib/productGuard.ts`): a Published product never has a blocking issue, however it is changed. Delete, Set product, Set attributes, Add item, Add kit and Save each re-check every product they touch, in the same transaction, and move a Published one with a blocking issue back to Unpublished. The change itself always goes through; the page then shows a warning Callout naming each product and what blocks it (`?unpublished=<ids>`). Deleting an item also takes it out of every kit that held it, so a kit left empty shows up under Needs work straight away.
- **Names:** item and kit names are lowercase, words joined by hyphens, no symbols (`src/lib/articleNames.ts`). A blank name is automatic: product title + variant value (an item) or label (a kit), e.g. `edelrid-harness-m`. Automatic names follow when the value or the product changes; typed ones stay.
- **Add product** (`AddProductDialog.astro`): a name only; the product lands Unpublished, open, with Edit beside it (`POST /api/products/create`).
- **Add item / Add kit** (`AddArticleDialog.astro`, `POST /api/wizard/items|kits`): Assign to product (only products that can take that kind, "New product…" to create one, or none), the variant value (an item, when the product has a variant column) or label (a kit), Name (required only without a product), an image (`ImageMenu.astro` with `apply={false}`) and, for a kit, optional contents.
- **Bulk actions** (`SelectionBar.astro`): a bar floating at the bottom while rows are checked. A selection is one kind; checking a kit clears checked items and back. **Set product** offers only products that can take the kind; **Set image**; **Set attributes** (items of one product, that product's existing columns only — new columns are added in Edit); **Delete** (archive). Delete and Set product say what else they will change before they run: the kits a deleted item leaves (and which end up empty), and the products that would be unpublished. `POST /api/wizard/[kind]/preview` runs the real write and rolls it back (`productGuard.ts`'s `preview()`), and `src/lib/consequenceText.ts` words the result. Delete's confirm lists it and waits for it; Set product shows it under the product picker.
- **Units tab:** unchanged.
