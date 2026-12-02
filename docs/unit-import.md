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
| `item`          | The item's name (= its slug) — must already exist in the catalog.                                    | `dragon1`, `kestrel`, `belaykit_rama`      |
| `brand`         | Manufacturer.                                                                                         | `Black Diamond`                            |
| `model`         | Model name, without the type or size the item already says.                                          | `Camalot C4`                               |
| `serial_number` | Serial or batch number as printed on the unit. Kept as text, so leading zeros survive.               | `0321 4031`                                |
| `marking`       | How the club marked it, so it can be found on the shelf.                                             | `Red stripe, white dot on stem`            |
| `manufactured`  | `YYYY-MM-DD`, `YYYY-MM` or `YYYY`. A partial date is stored as the first day of that month/year.     | `2021`                                     |
| `purchased`     | Same as `manufactured`.                                                                               | `2025-03`                                  |
| `status`        | `active` (default when empty), `out_of_service` or `retired`. The unit's status **now**.             | `active`                                   |
| `opts`          | Extra per-unit facts the item doesn't cover, as `key: value` entries separated by `\|`.               | `colour: Purple \| length: 58 m`           |
| `checked`       | Check-ups, as `YYYY-MM-DD INITIALS` entries separated by `\|`. Initials are optional.                 | `2025-04-24 TOH \| 2025-10-01 ABC`         |
| `serviced`      | Services, same shape as `checked`.                                                                    | `2025-04-29 TOH`                           |
| `notes`         | Free-text notes, as `YYYY-MM-DD AUTHOR: text` entries separated by `\|`. The author is optional.      | `2025-06-15 TOH: Cut to 58 m, ends sealed` |

Dates can't be in the future: everything on a unit records something that
already happened (same rule as the admin UI).

### Which item?

An item is one rentable permutation (see `AGENTS.md`), so the `item` column is
decided by what a member rents. Cams and nuts are an item per model and size
(`camalot075` = Camalot C4 #0.75); carabiners an item per model (`aether`,
`kestrel`), or per brand and gate type when the model isn't known
(`bd_snapgate`); slings and dogbones an item per length, whatever the brand
(`sling_60`). Brand and model always go on the unit too. Item names are short
lowercase handles: model plus size with the dot dropped, with `_` between
other parts (`harness_s_green`, `sling_120`, `belaykit_rama`). A kit is one
item whose parts are its units: `belaykit_rama` has a Rama unit and a Bora GP
Screw unit.

Use `opts` only for what varies between units of the same item: a carabiner's
colour, a rope cut shorter than its item says. Don't repeat the item's own
attributes (a `dragon1` is purple, no need to say so per unit).

## What the history becomes

Every entry becomes a unit note (a `messages` row with `unit_id` set), dated
on its day and written by its initials (or `Import` when there are none):

- a `checked` entry → `Checked by TOH.`
- a `serviced` entry → two status-change notes, in the same wording the admin
  UI uses: `Status: Active → Out of service — Sent for service.` on the
  unit's latest check-up on or before the service date (or the service date
  itself if there was none), and `Status: Out of service → Active — Serviced by TOH.`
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
