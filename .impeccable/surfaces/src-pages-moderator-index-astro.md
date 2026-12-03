---
version: 1
slug: "src-pages-moderator-index-astro"
primary_target: "src/pages/moderator/index.astro"
related_targets: ["src/pages/admin/index.astro"]
---

# Moderator hub (`/moderator`)

Mode: Operate. Extends the admin dashboard from PR #446 (same world, same components). It is not a new world.

Audience and job: moderators on shift, often on a phone at the pickup desk. Jobs: jump to Retrieve / Return / Pickup days, see what's wrong with orders they handle, see which requests are waiting for review, and use the shared message board.

Confirmed answers (2026-12-03):
- Moderators see warnings, but only the ones relevant to moderators: the order rules. Unit, item and product rules stay admin-only. Recorded on #445.
- No rental activity rings on this hub.
- The moderator tile may be refactored or rewritten; it gained an optional `meta` line.

## Direction contract

THESIS: The same desk as /admin: the way out first, then what is wrong, then the queue and the board. No stats on this hub.

FIRST VIEWPORT: Desktop 1280×800: page title, then three equal tiles (Retrieve, Return, Pickup days), each with a live line ("2 to hand out today", "3 out now · 1 overdue", "Next: Mon 07/12, 18:00–20:00"). Below, a 3/5 + 2/5 grid: "Needs attention" above "Upcoming requests" (5 rows, "See all N") on the left, the message board on the right. Phones stack tiles, warnings, requests, messages.

LINKS: Moderator warnings land on the step that fixes them: review for unreviewed requests and membership checks, retrieve for missed pick-ups, return for overdue or short rentals (`listWarnings(today, 'moderator')`).
