---
version: 1
slug: "src-pages-moderator-index-astro"
primary_target: "src/pages/moderator/index.astro"
related_targets: ["src/pages/admin/index.astro"]
---

# Moderator hub (`/moderator`)

Mode: Operate. Extends the admin dashboard from PR #446 (same world, same components). It is not a new world.

Audience and job: moderators on shift, often on a phone at the pickup desk. Jobs: jump to Retrieve / Return / Pickup days, see which requests are waiting for review, and use the shared message board.

## Direction contract (draft, not yet confirmed with the user)

- Tiles first, as in #446: Retrieve, Return and Pickup days in a `nav` grid (`sm:grid-cols-3`). Each tile gets a live meta line, e.g. Retrieve "N to hand out today", Return "N out now · M overdue", Pickup days "Next: Mon 07/12, 18:00–20:00" (same logic as the admin hub).
- Below, the 3/5 + 2/5 grid from #446. Left column: "Needs attention" (WarningPanel, filtered to order/rental warnings a moderator can act on) above the requests preview card. Right column: "Rental activity" and the message board.
- Drop the `extraReserve` scroll-cap arithmetic. The board sits in its column like on /admin.
- Share the tile/warning/activity components between both hubs: move them out of `components/admin/`, or add a `meta` prop to the moderator ActionButton.
- Keep: the error callout, the New message modal, and the moderator message permissions (no pin, delete own only).

Open questions: should moderators see warnings at all, and which areas? Should the rings show week only, or week and month?
