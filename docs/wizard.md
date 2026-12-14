# Dynamic wizard
We want to rethink the admin wizard. Our idea is that the last one is too rigid, although it does offer some quality of life features that make it faster to assign some data to items, such as attributes and images.

> Status: superseded in layout by the **Catalogue** (see "Catalogue (current layout)" at the end of this doc). The item concepts below (incremental ids, inherited classification, per-item attribute values, the details box, Set product/image, delete with confirmation) all still hold; the two stacked Unassigned/Assigned panels, the always-visible button strip and the table header described below were replaced. Later additions not described in detail below: sets (`/admin/sets`, `src/components/wizard/sets/`), physical units (`/admin/items/[id]/units`), and the product create/edit pages (`/admin/products`).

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
`src/lib/wizardVariants.ts` for archive/set-image, shared with sets) and
`src/pages/api/wizard/**/*.ts` (archive, set-image and set-product under
`[kind]/`, e.g. `/api/wizard/items/archive`), and the wizard now lives at `/admin/items`
(`src/pages/admin/items.astro`), reading and writing the real database
instead of mock data — the "Set product" reassignment transaction, fanning
out new template fields to existing items, the red hint next to the
Details button when a product has no attribute template yet, and the bulk
"Set attributes" pop-up (with its same-template guard) reachable from the
Set dropdown.

Every write action (Add item, Set product, Delete, single/bulk attribute
edits) is a plain HTML form POSTing to an `/api/wizard/*` route that
redirects back — matching the form-post convention already established in
the cart-page/api-test worktrees, not a client-side JSON API. Row
selection is real `<input type="checkbox">` elements (no selection-
tracking JS) associated with their panel's form via the `form=` attribute
rather than DOM nesting, since ItemRow's own per-attribute edit forms
already live inside the row list and HTML forms can't nest.

Auth: the whole of `/admin` and `/api/wizard` is gated to admins by `src/middleware/prefixes.ts`, and each endpoint is also wrapped in `withRole('admin', …)` (the `[kind]` routes check `requireAdmin` via `readVariantRequest`).

Set image: the Set dropdown's "Set image" opens `ImageMenu.astro` — pick from the uploaded-files explorer, upload a new file (`POST /api/admin/images`), or paste a URL — and applies it to all selected items via `/api/wizard/items/set-image`.

Add item: the Add Item panel is a collapsible `ExpandBox`, collapsed by default; the button strip's "Add item" shortcut opens it and focuses the name field.

## Catalogue (current layout)

`/admin/items`, `/admin/products`, `/admin/sets` and `/admin/units` are the four tabs of one **Catalogue** (`src/components/catalogue/CatalogueShell.astro`), with one "Catalogue" link in the admin navbar and one tile on the admin hub. Each tab is still its own route, so every view is linkable and works without JavaScript.

- **Shared header:** page title, an **Add** menu (Item, Units for a chosen item, Set, Product — `AddMenu.astro`), the tab row with live counts, and one search box. Search is a plain `GET ?q=` (every whitespace-separated term must match some field, `src/lib/catalogue.ts`'s `matchesSearch`) and carries over when switching tabs. Add → Item/Set opens that tab's add panel via the URL hash (`src/lib/open-from-hash.ts`); Add → Units goes to the item's units page with its add panel open.
- **Items tab:** items grouped under their product (`ProductGroup.astro`), in the product list's order, with the product's sets listed alongside (read-only, linking to the Sets tab). Each group header shows the sub-category and item/set/unit totals; the unit total links to the Units tab searched to that product. Items without a product get a "Needs a product" card on top — only when there are any. Filter chips (`?show=unassigned|empty`) appear only when they'd narrow the list. Search matches item name and id, product, sub-category and attribute values. Products with nothing under them are named in one line below the list.
- **Add item dialog** (`wizard/AddItemPanel.astro`): a modal opened by Add → Item (`/admin/items#add-item-panel`, `src/lib/open-from-hash.ts`), so the list never scrolls or shifts. Name plus an optional image picked with the same image menu as the selection bar's Set image (`ImageMenu.astro` with `apply={false}`); no id field, since the id is assigned on save. Saving returns to the list, where the new item appears under "Needs a product".
- **Item row** (`catalogue/ItemRow.astro`): image, name and id, the attribute values that differ from the item's siblings (values every item of the product shares are shown once in the group header; blank values are counted and flagged), on-shelf / in-use (which links to the item's units), details toggle. The details box keeps per-item attribute editing, the booking calendar and the link to the item's units.
- **Bulk actions** (`SelectionBar.astro`): a bar floating at the bottom of the window that appears only while items are checked — Set product, Image, Attributes, Delete. **Attributes** is the bulk entry point from `docs/schema.md`'s "attribute editing entry points": enabled only when every selected item shares one product, showing that product's fields; only the fields filled in are sent, so a blank one never wipes a value.
- **Products tab** (`src/components/catalogue/ProductsWorkspace.astro`): two panes. On the left a docked list of every product (`ProductList.astro`: photo, title, category, item/set count, a Hidden badge and a warning count when the listing is missing something), filtered by search and the chips All · Needs work · Hidden (`?show=needs-work|hidden`). On the right, `/admin/products` shows the **Needs work** digest (each incomplete product with what it's missing); `/admin/products/[id]` shows that product; `/admin/products/new` the create form. On a phone the list is the index page and an open product takes the whole screen with an "All products" link back. `/admin/products/[id]/edit` redirects to the product page.
- **Product page** (`src/pages/admin/products/[id].astro`): header (photo, title, category, item and unit counts, status, View in shop), then **To fix** (`ListingIssues.astro`, from `src/lib/productReadiness.ts`: nothing to rent, no attributes, no variant chosen with several items, blank values, repeated variant values, no photo, no description, no category; each links to where it's fixed), then the **Attributes** matrix (`AttributeMatrix.astro`), or the product's sets, or an empty state, then the **Details** form (`wizard/ProductForm.astro`: title, shop visibility, description, category, photo, links). Hidden is not an issue; a product can be hidden on purpose.
- **Attributes matrix:** items as rows, the product's keys as columns, every value an input. Save values sends only the changed cells (`POST /api/products/[id]/attributes`, `setAttributeGrid` in `src/lib/wizard.ts`, which refuses items from other products and keys not on the template). The variant is picked on a column head and saves on its own (`POST /api/products/[id]/variant`); its column is tinted with the selection colour. New keys are added in the footer (`POST /api/products/[id]/attribute-keys`), additive only. The Details form sends neither keys nor a variant, so saving it leaves both alone (`parseProductForm` returns no variant list when the field is absent).
- **Sets / Units tabs:** their existing content, now searchable; the "Sets that need a product" panel only shows when there are any.

