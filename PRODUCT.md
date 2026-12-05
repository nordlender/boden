# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Members** of a climbing club browse the gear catalogue, request a rental for a date range with preferred pick-up and return time ranges, then collect and return the gear in person.
- **Moderators** are club volunteers on a rotating shift. Many are lightly trained and do not know every item by sight, so the item's photo and name have to identify it, not their memory. They work on a **phone, standing in the gear room** next to the shelves, often while a member waits.
- **Admins** manage the catalogue (products, items, units). Out of scope for the moderator flow.

## Product Purpose

Boden is the club's gear-rental shop. It turns a member's online request into gear handed over and then returned, with the club confident that exactly the right items, in the right amounts, left and came back.

Success for the moderator flow: a volunteer with no prior knowledge of the gear can review a request, pick the right items in the right quantities, and check them back in, quickly and without mistakes.

## Positioning

Integrity by process rather than by trust in the volunteer. Pick-up and return use a **blind count**: the moderator enters what they actually counted, and the page never shows the expected quantity before submit. Mismatches are only revealed afterwards, as per-line corrections ("Retrieve 1 more", "Put back 2").

## Operating Context

The order lifecycle is `requested → scheduled → active → returned` (or `rejected`/`cancelled`). See `docs/rental-shop.md` and `docs/moderator-review.md`.

The moderator works through three separate flows, each one a sequence of steps:

1. **Review** (`/moderator/requests` → `/moderator/review/[code]`): check member status (membership, unpaid fees), the disclaimer, item availability and the requested time ranges, confirm a pick-up and a return window, then accept, or reject with a reason.
2. **Retrieve** (order-code lookup `/moderator/retrieve` → order hub `/moderator/retrieve/[id]` → blind count `/moderator/retrieve/[id]/count`): the member reads out their order code, the moderator sets reduced targets for unavailable lines, picks the gear and blind-counts it. A matching count marks the order `active` (handed out).
3. **Return** (hub → `/moderator/return/[id]`): blind-count the gear the member hands back against what was actually handed out.

Pick-up days (`/moderator/pickup-days`) are where moderators register the windows they are available.

## Capabilities and Constraints

- Stack: Astro (SSR) + Tailwind over SQLite/Drizzle; login and membership via bloc.
- Terminology is fixed: **product** (category listing), **item** (one option permutation; what gets rented), **unit** (physical object, admin-only). Rentals reference items, never units.
- Blind count rule: the target quantity is never sent to the client on a count page, never pre-filled, never in a hidden input.
- Every moderator flow shows a **progress indicator for its own steps**: one for review, one for retrieve, one for return.
- On a blind count, lines that have no count entered yet are highlighted, so none are skipped.
- The **Return** action is never offered on an order that has just been handed out: the confirmation after pick-up must not lead straight into a return.
- All colour comes from the semantic token system (`docs/styling.md`), with light and dark mode; spacing from semantic tokens and shared primitives (`docs/spacing.md`).

## Evidence on Hand

- Item photos via `itemImageUrl` (may be missing; `ui/Thumbnail` has a fallback).
- Example catalogue, orders and pick-up days come from `scripts/seed-example-catalog.mjs` and `scripts/seed-example-orders.mjs`.

## Product Principles

1. **The process protects the club, not the volunteer's memory.** The design guides the right action; it never asks anyone to recall gear or quantities.
2. **Identify by picture.** Wherever an item is picked or counted, the photo is big enough to compare with the object in hand.
3. **Never leak the answer.** Streamlining never shortcuts the blind count or reveals expected quantities early.
4. **Always know where you are.** Each flow shows its steps and the current one; the next action is single and obvious.
5. **One hand, one screen.** Phone-first, large targets, legible in a dim storeroom.

## Accessibility & Inclusion

Phone use in variable light: high contrast, large touch targets, no meaning carried by colour alone (pairs with the existing good/bad colour coding in review).
