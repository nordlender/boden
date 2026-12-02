---
version: 1
slug: "src-pages-admin-index-astro"
primary_target: "src/pages/admin/index.astro"
related_targets: []
---

# Admin hub (`/admin`)

Mode: Operate. Extension of the established Boden world (DESIGN.md), not a new world.

Audience and job: admins (and board) opening the admin section, desktop first, phone must work. Three jobs: jump to the page they need (Orders, Catalogue, Pickup days), see how rentals are moving this week and month, and see what needs fixing. Keep the shared message board (post, pin, delete).

Confirmed answers (2026-12-02):
- Desktop is the most important viewport; phone must not break.
- Dials count four events per period by their own timestamp: requested (createdAt), scheduled (acceptedAt), active (activatedAt), returned (returnedAt). Week = Monday–Sunday in Oslo; month = calendar month in Oslo.
- A dial is one ring read as a stacked bar bent round: each event's share of the period's events.
- Big buttons: Orders, Pickup days, Catalogue (PR #429's one Catalogue page).
- Warning panel: units/items/products needing work and orders/rentals raising warnings; derived on read for now, full warning system proposed in a GitHub issue.

## Direction contract

THESIS: The hub is a desk you sit down at: the way out first, then what is wrong, then how things are moving. It refuses the hero-metric dashboard (big numbers, delta pills, sparkline cards) and the grid of identical stat cards.

OWN-WORLD: Graphite surfaces with hairlines, azure inside `.accent-alt`, Schibsted weight ladder, tabular figures. Ring segments run in lifecycle order in the order-status badge tones (requested warning, scheduled info, active success, returned muted), 2px surface gaps between segments, exact counts in the table beside them; colour-blind separation of those tones is tracked in #461.

STORY: The admin sees three tiles that each say what is waiting behind them, a severity-sorted list of concrete problems that each link to the fix, and two rings with an aligned count table for week and month; they click through to work.

FIRST VIEWPORT: Desktop 1280×800: page title, then a row of three equal action tiles (Orders, Catalogue, Pickup days) each with a live meta line; below, a 3/5 + 2/5 grid: "Needs attention" card left, "Rental activity" card right with two rings side by side over one legend table (status × week × month); message board under the activity card. Primary action: the tiles.

FORM: Extension of the existing hub; seed: none (pinned) — "Share of the period in a ring, but as if it was a stacked bar plot (the bar is a ring/dial)"; "big buttons such as we have already".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
