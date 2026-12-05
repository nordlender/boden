---
version: 1
slug: "src-pages-moderator-retrieve-id-count-astro"
primary_target: "src/pages/moderator/retrieve/[id]/count.astro"
related_targets: ["src/pages/moderator/review/[code].astro","src/pages/moderator/retrieve/[id].astro","src/pages/moderator/return/[id].astro","src/pages/moderator/requests.astro","src/pages/moderator/retrieve.astro"]
---

# Moderator flows (review, retrieve, return)

Scope: `/moderator/requests`, `/moderator/review/[code]`, `/moderator/retrieve`, `/moderator/retrieve/[id]`, `/moderator/retrieve/[id]/count`, `/moderator/return/[id]`. Mode: **Operate**. Phone-first, used standing in the gear room by rotating, lightly trained volunteers.

Task: review a request (member status, gear availability, time windows → accept or reject), pick the gear, blind-count it out, and later blind-count it back in. Constraints: the blind count never reveals target quantities; each flow carries its own progress bar; uncounted lines are highlighted; Return is never offered on an order that was just handed out.

## Direction contract

THESIS: Thumb dock. The moderator always sees which step of which flow they are on and has exactly one primary action, pinned at the bottom of the screen within thumb reach. Refuses the category default of a long card with a footer of buttons that scrolls away.

OWN-WORLD: The incumbent Boden world: slate neutrals on white (dark: slate-950), blue-600 accent for the current step and primary action, emerald for done, amber for "needs attention / not counted", red for mismatches and rejection. System sans. Rounded-xl surfaces. Recognisable by the segmented step bar and the dock with a live count of lines left.

STORY: The volunteer knows where they are (flow + step), sees each item at photo size to match it against the object in hand, enters counts with big −/+ steppers, sees at a glance which lines still need a count, and confirms. Mismatches come back as plain per-line instructions.

FIRST VIEWPORT (blind count, 390px): compact header with the flow name and order code; 4-segment step bar (Look up · Pick · Count · Hand over) with the current segment in accent; a one-line instruction ("Count what is in your hands"); photo rows with 72px thumbnails, name, attribute line and a −/value/+ stepper; uncounted rows with an amber left edge and a "Not counted" tag; fixed bottom dock with a full-width primary "Confirm count · N left".

FORM: Thumb dock, position 7 on the ordered list, dealt lead. seed:20444729a3d54158

Signature move: the step bar + dock pair. The dock's label counts down the lines still uncounted and the step bar fills as the flow advances.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
