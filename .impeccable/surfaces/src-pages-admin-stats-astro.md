---
version: 1
slug: "src-pages-admin-stats-astro"
primary_target: "src/pages/admin/stats.astro"
related_targets: ["src/components/admin/stats/"]
---

# Admin stats (`/admin/stats`)

Mode: Operate. Extension of the established Boden world (the admin hub's graphite surfaces, azure inside `.accent-alt`, hairlines, tabular figures), not a new world.

Audience and job: admins and the board, desktop first, phone must work. Read how the gear is used (what goes out, for how long, together with what), how orders move through review, how many people look at the shop, and which members' data we should check we still need (GDPR).

Confirmed answers (2026-12-05):
- GDPR check flags: members who joined 6+ months ago and never ordered; members with no sign-in and no order for 12+ months. Members with an open order are never flagged. Needs `users.lastSignInAt` (new).
- Page views: researched practice. Server-side and cookieless, with a daily-rotating in-memory salt hashing IP + UA for daily unique visitors; aggregates only.
- One range for the cards where a variable range makes sense. "Today" figures (users, GDPR list) sit above it.

## Direction contract

THESIS: A reading desk, not a wall of KPIs. Numbers come in the shape that answers the question: ranked bars for "most", a period × step table for flow, columns for traffic over time. It refuses the hero-metric template and identical stat cards.

OWN-WORLD: Every mark uses the single azure accent, because no chart here encodes category by colour. The flow table's column headers name the steps (the status tones failed CVD and normal-vision separation as a categorical set). Columns are ≤24px with 4px data-end corners, 2px gaps and hairline gridlines. Every value is printed or sits in a table view.

FIRST VIEWPORT: Desktop 1280×800: title; "Members" card (Users · Active 12 months · To check, plus the flagged table); the range row (preset segmented links, custom from/to, group by, Apply) with the "Everything below covers …" line; then the order flow table.

FORM: Plain GET form for the range, so every view is a URL and works without JS. One script on the page: "Show N more" in the GDPR list.
