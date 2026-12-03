---
version: 1
slug: "src-pages-admin-products-astro"
primary_target: "src/pages/admin/products.astro"
related_targets: ["src/pages/admin/products/[id].astro","src/pages/admin/products/new.astro","src/components/wizard/ProductForm.astro"]
---

# Admin catalogue: Products tab and each product's page

Mode: Operate. Admins keep the shop's product listings right: find a product and edit it, fix incomplete listings, and set up each product's attribute template and variant key. Scope: /admin/products (the Catalogue's Products tab), a new /admin/products/[id] product page (overview and editing in one), and /admin/products/new; /admin/products/[id]/edit redirects to the product page. Lives inside the Catalogue shell (header, Add menu, tabs, search) from the items brief. Every existing function and API stays; desktop first, must work on a phone.

User answers (2026-12-01): scope is the admin pages, not the shop; the product page is overview + editing; main jobs are find and edit, fix incomplete listings, attributes and the variant.

## Direction contract

THESIS: A product is a listing that is either ready for the shop or not, and the page says which and why. The list stays docked while you work through products one after another; refuses a bare alphabetical link list that hands off to a detached three-card edit form.

OWN-WORLD: The Gear Wall inside `.accent-alt`, unchanged: graphite ground, hairline-bordered surface cards, azure for the selected row, focus, the variant key and the one primary action; warning hue only for what a listing is missing. Schibsted only, 800 product title, 700 section titles, tabular figures for counts and ids, thumbnails on the plate colour.

STORY: The admin opens Products, filters to Needs work, picks a product, reads its To fix list, fixes each item in place (pick the variant column, fill blank cells, add a photo or description), saves, and moves to the next product in the docked list without losing their place.

FIRST VIEWPORT: Catalogue header and tabs. Left, a 20rem docked list under the search: chips All · Needs work n · Hidden n, then rows of thumbnail, title, category, item/set count and a warning count when incomplete; the open product's row is marked in azure. Right, the product pane: thumbnail, title, category › sub-category, status, View in shop; a To fix card listing each problem as a jump link; then the Attributes matrix (items as rows, keys as columns, the variant column marked, blank cells flagged and editable). With no product open, the pane is the Needs work digest across all products.

FORM: Grounded candidate 4 of 7 ("docked list + product pane", master–detail), the dealt lead, locked by the user. seed:bfead906ef3b6c34. Signature move: the attributes matrix: the product's whole template as an editable grid, where choosing the variant is a click on a column head, and every blank cell is visible at once. Motion: none beyond the shell's; row selection is a page load.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- No headless browser in the build environment; screenshots may have to come from the user's machine.
- Renaming or removing existing attribute keys stays out of scope (additive-only, as before).
