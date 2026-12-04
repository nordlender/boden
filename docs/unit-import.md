# Unit import format

Units (the physical objects behind an item, see [schema.md](schema.md)) can be
imported from a CSV file: **one row per physical unit**, with its check-up,
service and note history in the same row. The example catalog's units are
seeded from files in this format (`scripts/seed-data/`), and
`npm run db:import-units` imports one into the local db.

An empty template with the headers is in
[`scripts/seed-data/units.template.csv`](../scripts/seed-data/units.template.csv).

## Columns

Only `item` is required; leave any other cell empty when it isn't known.
Columns can come in any order; a column the importer doesn't know is an error,
so a typo in a header doesn't silently drop data.

| Column          | What goes in it                                                                                       | Example                                    |
| --------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `item`          | The item's name (= its slug) — must already exist in the catalog.                                    | `dragon1`, `kestrel_lime`, `rama_orange`  |
| `brand`         | Manufacturer.                                                                                         | `Black Diamond`                            |
| `model`         | Model name, without the type or size the item already says.                                          | `Camalot C4`                               |
| `serial_number` | Serial or batch number as printed on the unit. Kept as text, so leading zeros survive.               | `0321 4031`                                |
| `marking`       | How the club marked it, so it can be found on the shelf.                                             | `Red stripe, white dot on stem`            |
| `manufactured`  | `YYYY-MM-DD`, `YYYY-MM` or `YYYY`. A partial date is stored as the first day of that month/year.     | `2021`                                     |
| `purchased`     | Same as `manufactured`.                                                                               | `2025-03`                                  |
| `status`        | `active` (default when empty), `out_of_service` or `retired`. The unit's status **now**.             | `active`                                   |
| `opts`          | Where this unit departs from its item's spec, as `key: value` entries separated by `\|`.              | `length: 58 m`                             |
| `checked`       | Check-ups, as `YYYY-MM-DD INITIALS` entries separated by `\|`. Initials are optional.                 | `2025-04-24 TOH \| 2025-10-01 ABC`         |
| `serviced`      | Services, same shape as `checked`.                                                                    | `2025-04-29 TOH`                           |
| `notes`         | Free-text notes, as `YYYY-MM-DD AUTHOR: text` entries separated by `\|`. The author is optional.      | `2025-06-15 TOH: Cut to 58 m, ends sealed` |

Dates can't be in the future: everything on a unit records something that
already happened (same rule as the admin UI).

### Which item?

An item is one rentable permutation of its product's options (see
`AGENTS.md`), so every option a unit can differ in, colour included, makes a
different item: a purple and a yellow DMM Aether are two items
(`aether_purple`, `aether_yellow`) under the one Aether product.

- Cams and nuts: an item per model and size (`camalot075` = Camalot C4 #0.75).
  The size decides the colour, so the name doesn't repeat it; a unit in
  another colour than its size's is an item of its own (`stopper12_green`).
- Carabiners: an item per model and colour (`kestrel_lime`), or per brand,
  gate type and colour when the model isn't known (`bd_snapgate_gold`). A
  unit whose colour wasn't recorded goes in an item without a colour in its
  name and with Colour `Unknown` (`dmm_snapgate`).
- Slings and dogbones: an item per length and colour, whatever the brand
  (`sling_60_white_red`).
- A kit is a set, not an item: each part is an item of its own with its own
  units (`rama_orange`, `boragp_grey`), and the set bundles them (the Belay
  Kit's Rama set). An item's stock is its active units, so one item holding
  both parts would count one kit twice.

Brand and model always go on the unit too. Item names are short lowercase
handles: model plus size with the dot dropped, then the colour, with `_`
between parts (`volta_70`, `sling_120_white_red`, `rama_orange`; a two-tone
`White/Red` becomes `white_red`).

`opts` is only for a unit that is no longer what its item says, such as a
rope cut shorter than its item's length (`length: 65 m` on a `volta_70`). It
never holds an option the product varies in (colour, size, length as sold):
a unit that differs there belongs to another item. Don't repeat the item's
own attributes either. A fact about the unit that fits no column, such as a
production year only known as a range, goes in `notes`
(`2025-04-24 TOH: Manufactured 2005–2019, exact year unknown.`).

## What the history becomes

Every entry becomes a unit note (a `messages` row with `unit_id` set), dated
on its day and written by its initials (or `Import` when there are none):

- a `checked` entry → `Checked by TOH.`
- a `serviced` entry → two status-change notes, in the same wording the admin
  UI uses: `Status: Active → Out of service — Sent for service.` on the
  unit's latest check-up on or before the service date and after its
  previous service (or the service date itself if there was none), and `Status: Out of service → Active — Serviced by TOH.`
  on the service date.
- a `notes` entry → its text as is.

Entries on the same day are ordered check-up, out of service, notes, back in
service.

## Importing

```
npm run db:import-units -- path/to/units.csv --dry-run   # check the file and that its items exist
npm run db:import-units -- path/to/units.csv             # import
```

The whole file is validated first; any bad row (with its line number) stops
the import with nothing written. Importing is append-only: running the same
file twice creates its units twice.

## Converting the gear spreadsheet

The club's existing inventory spreadsheet (columns `Brand, Model, Type,
Serial number, Prod. year, Year of purchase, Size, Colour, Marking, Check up
A, Check up B, Serviced A`) converts to this format with
`scripts/convert-gear-inventory.mjs`, which also picks each row's item and
cleans up spelling. That produced `scripts/seed-data/units-inventory.csv`.
