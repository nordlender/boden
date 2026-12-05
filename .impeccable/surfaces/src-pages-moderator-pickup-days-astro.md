---
version: 1
slug: "src-pages-moderator-pickup-days-astro"
primary_target: "src/pages/moderator/pickup-days.astro"
related_targets: ["src/pages/admin/pickup-days.astro"]
---

# Pickup days (moderator + admin)

Scope: `/moderator/pickup-days` and `/admin/pickup-days`, one shared layout. Mode: Operate.
Audience: volunteer moderators offering when and where they hand out gear; admins who also run recurring training days, register days on someone's behalf and remove any day.
Constraints: Gear Wall world unchanged; content sits in `.accent-alt` (azure primary, red only for delete). Rentals never reference pickup days by unit; terminology per AGENTS.md.

## Direction contract

THESIS: Two working areas, not a stack of tables: a sticky "Offer days" composer beside one agenda of every upcoming window. Refuses the category default of calendar-then-N-tables split by owner.

OWN-WORLD: Graphite ground, surface cards with hairlines, no shadows at rest. Azure selection on picked days and the Offer button; status tints mark origin (info = training, success = you, warning = another moderator) as small dots and calendar tints, never decoration. Schibsted weight ladder, tabular figures on every date and time.

STORY: A moderator sees who already covers which day, picks dates, sets one time and place (and, if needed, who it is for), offers them, and removes their own days. An admin does the same for anyone, and manages recurring training rules.

FIRST VIEWPORT: Desktop (wide page): page title left; left column (~22rem) composer card, sticky on screens tall enough to show it whole: one-month calendar with legend, removable picked-days chips, "For" select, From/To times, Where input (no remembered places: the user declined "remember last where/time"), azure "Offer N days" button. Right column: agenda card grouped by ISO week: big tabular day number + weekday, each window as a line (time, who, where, delete). Phones: composer first, agenda below.

FORM: Composer beside agenda, #1 of 7 on my ordered list; seed:013658df4b2a7d11. Signature move: the agenda's day rows, with a heavy tabular date block that reads like the shop wall's row titles.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
