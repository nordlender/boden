---
version: 1
slug: "src-pages-admin-items-astro"
primary_target: "src/pages/admin/items.astro"
related_targets: ["src/pages/admin/products.astro","src/pages/admin/sets.astro","src/pages/admin/units.astro","src/components/AdminNavbar.astro"]
---

# Admin catalogue (items, products, sets, units as one tabbed workspace)

Mode: Operate. Admins maintain the club catalogue: bulk intake of new gear (items, then units), assigning items to products, occasional attribute edits, and quick look-ups (is it on the shelf, how many units, when is it booked). Scope: /admin/items is redesigned; /admin/products, /admin/sets and /admin/units join it as tabs of one Catalogue with a shared header and search, their own content otherwise kept. Every existing function, route and API stays. Desktop first, must still work on a phone.

User asks: easy to view and navigate, intuitive, clean; remove information that does nothing (e.g. an empty Unassigned table). Adding items, units, sets and products should be obvious.

## Direction contract

THESIS: One catalogue, read the way the shop is organised: products are the spine, their items (and sets) sit under them, units are one click away. Refuses four sibling admin pages with two stacked same-looking item tables.

OWN-WORLD: The Gear Wall inside `.accent-alt`: graphite grounds, hairline-bordered surface cards, azure for selection, focus, the current tab and the one primary action; status hues only for stock (error when nothing is on the shelf, warning for missing attribute templates). Schibsted only, 800 page title, 700 product group titles, tabular figures for every count and id. Thumbnails on the plate colour.

STORY: The admin lands on Items, sees what needs attention first (only if anything does), scans products with their item, set and unit counts, searches or filters to one item, checks shelf/units/availability, selects rows and acts on them from a bar that appears only with a selection, and adds anything from one Add menu.

FIRST VIEWPORT: Page header "Catalogue" with an Add menu (primary) on the right. Under it a tab row: Items · Products · Sets · Units, each with a tabular count, the current tab underlined in azure. Then one search field (left) and filter chips (Items: All, Needs a product only when non-empty, None on shelf). Then, only when non-empty, a warning-toned "Needs a product" card. Then one list card: a header row with select-all, followed by collapsible product groups (title, sub-category, "N items · N sets · N units", edit link) whose item rows show thumbnail, name, #id, attribute values, shelf x / y and a Units link.

FORM: Grounded candidate 6 of 7 ("one tabbed catalogue"), dealt as the third card and locked by the user. seed:b1750a80af7df4f7. Signature move: the selection bar, a floating surface pinned to the bottom of the viewport that appears when rows are checked, carries the count and every bulk action (Set product, Set image, Set attributes for items sharing one product, Delete), and disappears again; plus counts that are links (a product's units jump to the Units tab filtered to it). Motion: 160ms ease-out translate/opacity on the bar, off under reduced motion.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Unresolved

- Screenshots come from the user's machine (no headless browser in the build environment).
- /admin/products, /admin/sets and /admin/units bodies are not restructured in this pass beyond search/filter and the shared header.
