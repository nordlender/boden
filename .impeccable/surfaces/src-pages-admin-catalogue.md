---
version: 1
slug: "src-pages-admin-catalogue"
primary_target: "src/pages/admin/products.astro"
related_targets: ["src/components/catalogue/CatalogueShell.astro","src/components/catalogue/ProductSection.astro","src/components/catalogue/ProductEditor.astro","src/components/catalogue/AddMenu.astro","src/components/catalogue/SelectionBar.astro"]
---

# Admin catalogue: products as the only way in (Products · Units)

Mode: Operate. Supersedes the Items/Products/Sets tabs (src-pages-admin-items-astro, src-pages-admin-products-astro) for everything but Units. Admins should not need to understand products to use them correctly: every item and set they work with sits under a product, a product holds items or sets (never both), and the interface only offers moves that keep it that way. Unassigned items and sets are still allowed and collect in "Needs a product". Desktop first, must work on a phone.

User answers (2026-12-04): products and units are the only tabs; sets and items are created from the same screen; Add product asks only for a name and lands Unpublished; editing happens in place in the list (one product at a time, others collapsed and locked, checkboxes hidden, one Save/Cancel); publishing is blocked by structural problems; the selection bar stays and can set attribute values but not add keys; an amber dot marks products with issues, "N to fix" only under Needs work; item and set names derive from product + variant value (auto, overridable), lowercase, no spaces or odd symbols; no per-item dropdown; clicking a photo shows it large; rows show #id and units; a Compact / Detailed toggle sets row size.

## Direction contract

THESIS: The catalogue is a list of products, and a product is its table: the items (or sets) it holds, in its own attribute columns. Reading and editing are the same table; refuses separate item, set and product editors the admin has to learn and keep consistent.

OWN-WORLD: The Gear Wall inside `.accent-alt`, unchanged: graphite ground, hairline surface cards, azure for selection, focus, the variant column and the one primary action; amber only for what a product is missing; Schibsted only, tabular figures for every id and count, thumbnails on the plate colour.

STORY: The admin adds a product by name, adds items or sets into it (or moves them in with the selection bar), opens Edit on the product, fills its table and details in place, sees what still blocks publishing, saves, and publishes; Needs work lists what is left.

FIRST VIEWPORT: Catalogue header with the Add menu (Product, Item, Set, Units), tabs Products · Units, search with filter chips (All · Needs work n · Needs a product n) and a Compact / Detailed toggle. Then the "Needs a product" card when non-empty, then one card of collapsible product sections: header row with chevron, title, Unpublished/Published badge, amber dot when it has issues, counts, Edit; open sections show the product's table (thumbnail, name, #id · n units, its attribute columns with the variant marked, on shelf).

FORM: Pinned by the user (seed: none (pinned)): "We display items in a table with the attributes as a table, and if we click edit on the product, it makes these fields editable. It also expands to the rest of the edit product menu below this." Signature move: the in-place edit mode, where the product's own table turns editable, the rest of the list collapses and locks, and one sticky Save/Cancel commits values, variant, new keys, new rows, names, set contents and details together. Motion: none beyond the shell's.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- No headless browser here; the user can't supply more screenshots for this build, so the finish review is code-led.
- Item images are changed from the selection bar (Set image); edit mode only previews them.
