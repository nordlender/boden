#!/usr/bin/env node
// Dev-only: seeds the example catalog — categories, products, items and
// their attribute values, sets — plus the physical `units` behind each item
// (an item's stock is its active units).
//
// Units come from the CSV files in scripts/seed-data/ (format:
// docs/unit-import.md):
// - units-inventory.csv — the club's real trad gear inventory, converted
//   from the gear spreadsheet by scripts/convert-gear-inventory.mjs;
// - units-extra.csv — real gear that isn't in the spreadsheet: the Rama
//   belay device and its Bora GP Screw carabiner (serials invented), the
//   club's ropes, and climbing shoes (one pair per size);
// - units-examples.csv — invented units for the example items that aren't
//   in the inventory (harnesses, helmets, …).
//
// Item names (and slugs) are short internal handles — `dragon1`,
// `aether_purple`, `harness_s`, `rama_orange` — since an item's name is
// admin-only (customers see the product title and the item's attribute
// values).
//
// Not wired into astro dev/build/preview. Run manually after
// `npx drizzle-kit migrate` to get example catalog data to test the shop
// (add-to-cart) and the admin wizard against, instead of an empty db.
//
// Idempotent: re-running upserts on slug, so it's safe to run again after
// the wizard has since edited these same items. Units are only added to
// items that have none yet, so they're never duplicated.
//
// Usage: node scripts/seed-example-catalog.mjs

import Database from 'better-sqlite3';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePhotoList } from './lib/product-photos.mjs';
import { colourKey, withColour } from './lib/item-names.mjs';
import { formatErrors, insertUnits, parseUnitsCsv } from './lib/unit-import.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(scriptDir, '..');
// Must match drizzle.config.ts's dbCredentials.url.
const dbPath = path.join(rootDir, 'data', 'rental.db');
const unitFiles = ['units-inventory.csv', 'units-extra.csv', 'units-examples.csv'].map((f) =>
  path.join(scriptDir, 'seed-data', f),
);

if (!existsSync(dbPath)) {
  console.error(`No db found at ${dbPath}. Run \`npx drizzle-kit migrate\` first.`);
  process.exit(1);
}

const categories = [
  { name: 'Ropes', slug: 'ropes' },
  { name: 'Harness', slug: 'harness' },
  { name: 'Protection', slug: 'protection' },
  { name: 'Ice & Alpine', slug: 'ice-alpine' },
  { name: 'Shoes', slug: 'shoes' },
];

// subcategories: [categorySlug, name, slug]
const subcategories = [
  ['protection', 'Cams', 'cams'],
  ['protection', 'Nuts', 'nuts'],
  ['protection', 'Carabiners', 'carabiners'],
  ['protection', 'Slings', 'slings'],
];

// Items of a cam/nut product: one per size, each size with its own colour.
// `prefix` + size, dots dropped, gives the item's name: dragon + 1 →
// `dragon1`, camalot + 0.75 → `camalot075`.
// `image(key)`: the item's photo for a size key ("075"), if there is one.
function sizedItems(prefix, sizes, { sizeLabel = (s) => `#${s}`, image } = {}) {
  return sizes.map(([size, colour]) => {
    const key = size.replaceAll('.', '').replaceAll('/', '_');
    return { slug: prefix + key, imageUrl: image?.(key) ?? null, values: { Size: sizeLabel(size), Colour: colour } };
  });
}

// The photo of a product in one colour (`dmm-aether-purple.webp`), if
// product-photos.csv lists one. Read from the list rather than the disk, so
// the seed is the same whether or not `npm run photos:fetch` has run yet.
const listedPhotos = new Set(
  parsePhotoList(readFileSync(path.join(scriptDir, 'seed-data', 'product-photos.csv'), 'utf8')).photos.map((p) => p.file),
);
function colourPhoto(productSlug, colour) {
  const file = `${productSlug}-${colourKey(colour).replaceAll('_', '-')}`;
  return listedPhotos.has(file) ? `/product/${file}.webp` : null;
}

// Carabiners: one product per model, with an item per colour the club has
// (`aether_purple`). Where the model isn't known, one product per brand and
// gate type ("Black Diamond Snapgate"). An empty colour is a unit whose
// colour wasn't recorded: its item keeps the plain name (`dmm_snapgate`) and
// has Colour "Unknown", so the colour picker still has a label for it.
// [product slug, title, item, gate, photo in public/product/ or null, colours]
const GATES = {
  wire: ['Wiregate', 'Non-locking wiregate carabiner for quickdraws, racking and extending placements.'],
  snap: ['Snapgate', 'Non-locking solid-gate carabiner for racking and extending placements.'],
  screw: ['Screw lock (HMS)', 'Pear-shaped screw-lock carabiner for belaying, anchors and Munter hitches.'],
};
const carabiners = [
  ['dmm-aether', 'DMM Aether', 'aether', 'wire', 'dmm-aether-blue', ['Blue', 'Green', 'Purple', 'Red', 'Yellow']],
  ['dmm-perfecto', 'DMM PerfectO', 'perfecto', 'snap', 'dmm-perfecto-matt-grey', ['Grey']],
  ['bd-litewire', 'Black Diamond LiteWire', 'litewire', 'wire', 'bd-litewire-silver', ['Black', 'Blue', 'Green', 'Grey', 'Purple', 'Red', 'Silver', 'Yellow']],
  ['bd-hotwire', 'Black Diamond HotWire', 'hotwire', 'wire', 'bd-hotwire-black', ['Black']],
  ['bd-oval', 'Black Diamond Oval Keylock', 'bd_oval', 'snap', null, ['Black']],
  ['camp-orbit-wire', 'CAMP Orbit Wire', 'orbitwire', 'wire', null, ['Silver']],
  ['edelrid-mission-wire', 'Edelrid Mission Wire', 'missionwire', 'wire', null, ['Lime']],
  ['edelrid-pure-wire', 'Edelrid Pure Wire', 'purewire', 'wire', 'edelrid-pure-wire-silver', ['Silver']],
  ['faders-plus', 'Faders Faders-Plus', 'fadersplus', 'snap', null, ['Silver']],
  ['grivel-b', 'Grivel B', 'grivel_b', 'snap', null, ['Black/Gold']],
  ['ocun-kestrel', 'Ocún Kestrel', 'kestrel', 'wire', 'ocun-kestrel-6-pack', ['Blue', 'Gold', 'Lime', 'Red', 'Yellow']],
  ['rock-empire-swift', 'Rock Empire Swift', 'swift', 'wire', 'rock-empire-swift-purple', ['Blue', 'Lime', 'Purple']],
  ['wild-country-wildwire', 'Wild Country Wildwire', 'wildwire', 'wire', 'wild-country-wildwire', ['Red', 'Silver']],
  ['bd-wiregate', 'Black Diamond Wiregate', 'bd_wiregate', 'wire', null, ['Black', 'Orange']],
  ['bd-snapgate', 'Black Diamond Snapgate', 'bd_snapgate', 'snap', null, ['Blue', 'Gold', 'Gold/Grey', 'Gold/Silver']],
  ['dmm-snapgate', 'DMM Snapgate', 'dmm_snapgate', 'snap', null, ['', 'Silver/Blue']],
  ['mammut-snapgate', 'Mammut Snapgate', 'mammut_snapgate', 'snap', null, ['Green', 'Silver']],
  ['wild-country-snapgate', 'Wild Country Snapgate', 'wc_snapgate', 'snap', null, ['Silver/Blue']],
  ['cassin-wiregate', 'Cassin Wiregate', 'cassin_wiregate', 'wire', null, ['Silver']],
  ['trango-wiregate', 'Trango Wiregate', 'trango_wiregate', 'wire', null, ['Silver']],
  ['metolius-wiregate', 'Metolius Wiregate', 'metolius_wiregate', 'wire', null, ['Red']],
  ['petzl-attache', 'Petzl Attache', 'attache', 'screw', 'petzl-attache-yellow', ['Gold']],
  ['rock-empire-hms-magnum', 'Rock Empire HMS Magnum', 'magnum', 'screw', 'rock-empire-hms-magnum-s', ['Lime/Silver']],
  ['rock-empire-hms-smart', 'Rock Empire HMS Smart', 'smart', 'screw', 'rock-empire-hms-smart-s', ['Lime/Grey']],
  ['bd-hms', 'Black Diamond HMS', 'bd_hms', 'screw', null, ['Gold']],
  ['mammut-hms', 'Mammut HMS', 'mammut_hms', 'screw', null, ['Silver/Red']],
  ['ct-hms', 'Climbing Technology HMS', 'ct_hms', 'screw', null, ['Silver']],
  // Specs: singingrock.com/bora-gp-screw (HMS, 23/8/8 kN, 64 g). The Rama
  // belay kit's carabiner.
  ['singing-rock-bora-gp-screw', 'Singing Rock Bora GP Screw', 'boragp', 'screw', null, ['Grey']],
].map(([slug, title, item, gate, photo, colours]) => ({
  slug,
  title,
  description: GATES[gate][1],
  categorySlug: 'protection',
  subcategorySlug: 'carabiners',
  thumbnailImageUrl: photo && `/product/${photo}.webp`,
  attributeKeys: ['Gate', 'Colour'],
  variantKey: 'Colour',
  items: colours.map((colour) => ({
    slug: withColour(item, colour),
    imageUrl: colour ? colourPhoto(slug, colour) : null,
    values: { Gate: GATES[gate][0], Colour: colour || 'Unknown' },
  })),
}));

// `variantKey`: the attribute a shopper picks between on the product page
// (productAttributeKeys.isVariant). Left out where variants differ in more
// than one key (the dogbones and slings: length and colour).
const products = [
  // Ropes: one product per model, an item per length. A rope cut shorter
  // than its item says has its real length as a unit opt (see the cut
  // Volta in units-extra.csv).
  {
    slug: 'petzl-volta-9-2',
    title: 'Petzl Volta 9.2 mm',
    description: 'Ultralight rope rated for single, half and twin use.',
    categorySlug: 'ropes',
    thumbnailImageUrl: '/product/petzl-volta-9-2.webp',
    attributeKeys: ['Diameter', 'Length'],
    items: [{ slug: 'volta_70', values: { Diameter: '9.2 mm', Length: '70 m' } }],
  },
  {
    slug: 'edelrid-parrot-9-8',
    title: 'Edelrid Parrot 9.8 mm',
    description: 'Single rope made from leftover sheath yarns, so every rope has its own colour mix.',
    categorySlug: 'ropes',
    thumbnailImageUrl: '/product/edelrid-parrot-9-8.webp',
    attributeKeys: ['Diameter', 'Length'],
    items: [{ slug: 'parrot_60', values: { Diameter: '9.8 mm', Length: '60 m' } }],
  },
  {
    slug: 'tendon-smart-lite-9-8',
    title: 'Tendon Smart Lite 9.8 mm',
    description: 'Single rope for indoor walls and sport climbing outdoors.',
    categorySlug: 'ropes',
    thumbnailImageUrl: '/product/tendon-smart-lite-9-8.webp',
    attributeKeys: ['Diameter', 'Length'],
    items: [{ slug: 'smartlite_30', values: { Diameter: '9.8 mm', Length: '30 m' } }],
  },
  {
    slug: 'climbing-harness',
    title: 'Climbing Harness',
    description: 'Adjustable sit harness, fits most body types.',
    categorySlug: 'harness',
    thumbnailImageUrl: '/uploads/harness-green.svg',
    attributeKeys: ['Size', 'Type', 'Color'],
    variantKey: 'Size',
    items: ['S', 'M', 'L'].map((size) => ({
      slug: `harness_${size.toLowerCase()}`,
      imageUrl: '/uploads/harness-green.svg',
      values: { Size: `${size} (adjustable)`, Type: 'Sit harness', Color: 'Green' },
    })),
  },
  {
    slug: 'chalk-bag',
    title: 'Chalk Bag',
    description: 'Simple chalk bag with a brush loop and adjustable belt.',
    categorySlug: 'harness',
    thumbnailImageUrl: '/uploads/quickdraws.svg',
    attributeKeys: ['Capacity'],
    items: [{ slug: 'chalkbag', imageUrl: '/uploads/quickdraws.svg', values: { Capacity: '650 ml' } }],
  },
  {
    // The belay device on its own; the Belay Kit set pairs it with its
    // carabiner. Specs: singingrock.com/rama (EN 15151-2).
    slug: 'singing-rock-rama',
    title: 'Singing Rock Rama',
    description: 'Assisted-braking belay device for single ropes.',
    categorySlug: 'harness',
    thumbnailImageUrl: '/product/singing-rock-rama-orange.webp',
    attributeKeys: ['Type', 'Rope', 'Colour'],
    items: [{ slug: 'rama_orange', imageUrl: '/product/singing-rock-rama-orange.webp', values: { Type: 'Assisted braking', Rope: 'Single, 8.7–11 mm', Colour: 'Orange' } }],
  },
  {
    slug: 'climbing-helmet',
    title: 'Climbing Helmet',
    description: 'Adjustable helmet for rock and ice.',
    categorySlug: 'protection',
    thumbnailImageUrl: '/uploads/helmet.svg',
    attributeKeys: ['Size', 'Weight'],
    items: [{ slug: 'helmet', imageUrl: '/uploads/helmet.svg', values: { Size: 'Adjustable', Weight: '300 g' } }],
  },
  {
    slug: 'quickdraw-set-6',
    title: 'Quickdraw Set (6-pack)',
    description: 'Six quickdraws with wire gates, ready to rack.',
    categorySlug: 'protection',
    subcategorySlug: 'carabiners',
    thumbnailImageUrl: '/uploads/quickdraws.svg',
    attributeKeys: ['Count', 'Gate'],
    items: [{ slug: 'quickdraws_6', imageUrl: '/uploads/quickdraws.svg', values: { Count: '6', Gate: 'Wire' } }],
  },
  {
    slug: 'dmm-dragon-cam',
    title: 'Dragon Cam',
    description:
      'Dual-axle cam with TripleGrip lobes for grip across rock types, plus an integrated extendable sling to cut down on quickdraws. Pick a size below.',
    categorySlug: 'protection',
    subcategorySlug: 'cams',
    thumbnailImageUrl: '/product/dmm-dragon-cam-1.webp',
    attributeKeys: ['Size', 'Colour', 'Active strength', 'Passive strength', 'Weight', 'Range', 'Product code'],
    variantKey: 'Size',
    items: [
      ['00', 'Blue', '10 kN', '9 kN', '75 g', '14-21 mm', 'A73500A'],
      ['0', 'Silver', '14 kN', '12 kN', '85 g', '16-25 mm', 'A7350A'],
      ['1', 'Purple', '14 kN', '14 kN', '103 g', '20-33 mm', 'A7351A'],
      ['2', 'Green', '14 kN', '14 kN', '117 g', '24-41 mm', 'A7352A'],
      ['3', 'Red', '14 kN', '14 kN', '128 g', '29-50 mm', 'A7353A'],
      ['4', 'Gold', '14 kN', '14 kN', '154 g', '38-64 mm', 'A7354A'],
      ['5', 'Blue', '14 kN', '14 kN', '208 g', '50-85 mm', 'A7355A'],
    ].map(([size, colour, active, passive, weight, range, code]) => ({
      slug: `dragon${size}`,
      imageUrl: `/product/dmm-dragon-cam-${size}.webp`,
      values: {
        Size: `#${size}`,
        Colour: colour,
        'Active strength': active,
        'Passive strength': passive,
        Weight: weight,
        Range: range,
        'Product code': code,
      },
    })),
  },
  {
    slug: 'bd-camalot-c4',
    title: 'Camalot C4',
    description: 'Black Diamond double-axle cam with a wide expansion range. Pick a size below.',
    categorySlug: 'protection',
    subcategorySlug: 'cams',
    thumbnailImageUrl: '/product/bd-camalot-c4-1.webp',
    attributeKeys: ['Size', 'Colour'],
    variantKey: 'Size',
    items: sizedItems('camalot', [
      ['0.3', 'Blue'],
      ['0.4', 'Grey'],
      ['0.5', 'Purple'],
      ['0.75', 'Green'],
      ['1', 'Red'],
      ['2', 'Yellow'],
      ['3', 'Blue'],
      ['4', 'Grey'],
    ], { image: (key) => `/product/bd-camalot-c4-${key}.webp` }),
  },
  {
    slug: 'bd-camalot-x4-offset',
    title: 'Camalot X4 Offset',
    description: 'Black Diamond offset cam for flaring cracks and pin scars.',
    categorySlug: 'protection',
    subcategorySlug: 'cams',
    thumbnailImageUrl: null,
    attributeKeys: ['Size', 'Colour'],
    variantKey: 'Size',
    items: sizedItems('camalotx4_', [['0.1/0.2', 'Red/Yellow']]),
  },
  {
    slug: 'rock-empire-comet',
    title: 'Comet',
    description: 'Rock Empire single-axle cam. Pick a size below.',
    categorySlug: 'protection',
    subcategorySlug: 'cams',
    thumbnailImageUrl: '/product/rock-empire-comet-set.webp',
    attributeKeys: ['Size', 'Colour'],
    variantKey: 'Size',
    items: sizedItems('comet', [
      ['0.5', 'Dark Blue'],
      ['0.75', 'Burgundy'],
      ['1', 'Grey'],
      ['2', 'Yellow'],
      ['3', 'Light Blue'],
      ['4', 'Orange'],
    ]),
  },
  {
    slug: 'wild-country-friend',
    title: 'Friend',
    description: 'Wild Country single-axle cam.',
    categorySlug: 'protection',
    subcategorySlug: 'cams',
    thumbnailImageUrl: '/product/wild-country-friend-05.webp',
    attributeKeys: ['Size', 'Colour'],
    variantKey: 'Size',
    items: sizedItems('friend', [['0.5', 'Purple']], { image: (key) => `/product/wild-country-friend-${key}.webp` }),
  },
  {
    slug: 'bd-stopper',
    title: 'Stopper',
    description: 'Black Diamond curved nuts on wire. Pick a size below.',
    categorySlug: 'protection',
    subcategorySlug: 'nuts',
    thumbnailImageUrl: '/product/bd-stopper-set-4-13.webp',
    attributeKeys: ['Size', 'Colour'],
    variantKey: 'Size',
    items: sizedItems('stopper', [
      ['1', 'Red'],
      ['2', 'Gold'],
      ['3', 'Blue'],
      ['4', 'Grey'],
      ['5', 'Purple'],
      ['6', 'Green'],
      ['7', 'Red'],
      ['8', 'Gold'],
      ['9', 'Blue'],
      ['10', 'Grey'],
      ['11', 'Purple'],
      ['12', 'Purple'],
      ['13', 'Red'],
    ]).concat(
      // One #12 in the inventory is green: another colour is another item.
      { slug: 'stopper12_green', imageUrl: null, values: { Size: '#12', Colour: 'Green' } },
    ),
  },
  {
    slug: 'dmm-wallnut',
    title: 'Wallnut',
    description: 'DMM curved nuts on wire. Pick a size below.',
    categorySlug: 'protection',
    subcategorySlug: 'nuts',
    thumbnailImageUrl: '/product/dmm-wallnut-set-1-11.webp',
    attributeKeys: ['Size', 'Colour'],
    variantKey: 'Size',
    items: sizedItems('wallnut', [
      ['1', 'Purple'],
      ['2', 'Green'],
      ['3', 'Silver'],
      ['4', 'Gold'],
      ['5', 'Blue'],
      ['6', 'Red'],
      ['7', 'Grey'],
      ['8', 'Turquoise'],
      ['9', 'Gold'],
      ['10', 'Silver'],
      ['11', 'Green'],
    ], { image: (key) => `/product/dmm-wallnut-${key}.webp` }),
  },
  {
    slug: 'rock-empire-vector',
    title: 'Vector',
    description: 'Rock Empire nuts on wire. Pick a size below.',
    categorySlug: 'protection',
    subcategorySlug: 'nuts',
    thumbnailImageUrl: '/product/rock-empire-vector-set.webp',
    attributeKeys: ['Size', 'Colour'],
    variantKey: 'Size',
    items: sizedItems('vector', [
      ['1', 'Yellow'],
      ['2', 'Blue'],
      ['3', 'Red'],
      ['4', 'Purple'],
      ['5', 'Black'],
    ]),
  },
  {
    slug: 'wild-country-rockcentric',
    title: 'Rockcentric',
    description: 'Wild Country hexes on sling. Pick a size below.',
    categorySlug: 'protection',
    subcategorySlug: 'nuts',
    thumbnailImageUrl: '/product/wild-country-rockcentric.webp',
    attributeKeys: ['Size', 'Colour'],
    variantKey: 'Size',
    items: sizedItems('rockcentric', [
      ['5', 'Green'],
      ['7', 'Blue'],
      ['9', 'Purple'],
    ]),
  },
  {
    slug: 'wild-country-super-rock',
    title: 'Super Rock',
    description: 'Wild Country nut on wire.',
    categorySlug: 'protection',
    subcategorySlug: 'nuts',
    thumbnailImageUrl: null,
    attributeKeys: ['Size', 'Colour'],
    variantKey: 'Size',
    items: sizedItems('superrock', [['8', 'Metal']]),
  },
  {
    slug: 'nut-tool',
    title: 'Nut Tool',
    description: 'For getting stuck nuts and cams back out.',
    categorySlug: 'protection',
    subcategorySlug: 'nuts',
    thumbnailImageUrl: '/product/rock-empire-nut-tool.webp',
    attributeKeys: ['Type', 'Colour'],
    items: [{ slug: 'nuttool', values: { Type: 'Nut key', Colour: 'Black' } }],
  },
  {
    slug: 'dogbone',
    title: 'Dogbone',
    description: 'Quickdraw sling — add two wiregates for a quickdraw.',
    categorySlug: 'protection',
    subcategorySlug: 'slings',
    thumbnailImageUrl: '/product/dmm-vari-width-dogbone-12cm.webp',
    // An item per length and colour: `dogbone_12_grey`.
    attributeKeys: ['Length', 'Colour'],
    items: [
      ['12', 'Black/Orange'],
      ['12', 'Grey'],
      ['12', 'White/Black'],
      ['18', 'Grey'],
    ].map(([cm, colour]) => ({
      slug: withColour(`dogbone_${cm}`, colour),
      imageUrl: `/product/dmm-vari-width-dogbone-${cm}cm.webp`,
      values: { Length: `${cm} cm`, Colour: colour },
    })),
  },
  {
    slug: 'dyneema-sling',
    title: 'Dyneema Sling',
    description: 'Sewn sling for alpine draws, extending placements and building anchors.',
    categorySlug: 'protection',
    subcategorySlug: 'slings',
    thumbnailImageUrl: '/product/rock-empire-open-sling.webp',
    // An item per length and colour: `sling_60_white_red`.
    attributeKeys: ['Length', 'Colour'],
    items: [
      ['60', 'White/Blue'],
      ['60', 'White/Orange'],
      ['60', 'White/Red'],
      ['120', 'White/Red'],
      ['240', 'White/Orange'],
      ['240', 'White/Red'],
      ['400', 'White/Blue'],
    ].map(([cm, colour]) => ({ slug: withColour(`sling_${cm}`, colour), values: { Length: `${cm} cm`, Colour: colour } })),
  },
  {
    slug: 'ice-axe',
    title: 'Ice Axe',
    description: 'General mountaineering ice axe.',
    categorySlug: 'ice-alpine',
    thumbnailImageUrl: '/uploads/ice-axe.svg',
    attributeKeys: ['Length', 'Type'],
    items: [{ slug: 'iceaxe', imageUrl: '/uploads/ice-axe.svg', values: { Length: '60 cm', Type: 'Mountaineering' } }],
  },
  {
    slug: 'crampons',
    title: 'Crampons',
    description: '12-point step-in crampons.',
    categorySlug: 'ice-alpine',
    thumbnailImageUrl: '/uploads/crampons.svg',
    attributeKeys: ['Points', 'Type'],
    items: [{ slug: 'crampons', imageUrl: '/uploads/crampons.svg', values: { Points: '12', Type: 'Step-in' } }],
  },
  ...carabiners,
  // Climbing shoes: an item per EU size.
  ...[
    ['scarpa-instinct-lace', 'Scarpa Instinct Lace', 'instinct', 'Black/Orange', 'Lace-up performance shoe with a downturned, sensitive fit.', 'scarpa-instinct-lace'],
    ['la-sportiva-tarantula', 'La Sportiva Tarantula', 'tarantula', 'Black/Poppy', 'Comfortable all-round shoe with a flat last, good for first pairs.', 'la-sportiva-tarantula-black-poppy'],
  ].map(([slug, title, prefix, colour, description, photo]) => ({
    slug,
    title,
    description,
    categorySlug: 'shoes',
    thumbnailImageUrl: `/product/${photo}.webp`,
    attributeKeys: ['Size', 'Colour'],
    variantKey: 'Size',
    items: ['36', '37', '38', '39', '40', '41'].map((size) => ({ slug: `${prefix}_${size}`, values: { Size: `EU ${size}`, Colour: colour } })),
  })),
];

// Example sets — a product's variant slot can be a set instead of (or
// alongside) an item, each set resolving to a bundle of real items via
// setItems (see src/db/schema.ts's `sets` comment). A set has no attribute
// template of its own: `label` is a plain, manually-typed string the admin
// picks to distinguish sibling sets (or null when there's only one), and
// what a set "includes" is derived automatically at display time from its
// components' own real attribute values — see src/lib/sets.ts's
// getSetComponentDisplayBulk. Deliberately two different shapes here:
//
// - "Indoor Rope Climbing Set" bundles components from unrelated products
//   (harness/chalk bag/belay device/carabiner) — each set component renders
//   as its own line, since nothing else in the set shares its attribute
//   keys.
// - "Dragon Cam Rack" bundles five different sizes of the *same* product
//   (Dragon Cam) — these share an identical attribute-key signature, so
//   they render as one shared table instead (this is the case the table
//   layout exists for).
const setProducts = [
  {
    slug: 'indoor-rope-climbing-set',
    title: 'Indoor Rope Climbing Set',
    description: 'Everything for an indoor top-rope session — harness, chalk bag, and belay kit, bundled by size.',
    categorySlug: 'ropes',
    thumbnailImageUrl: '/uploads/rope-60m.svg',
    sets: ['S', 'M', 'L'].map((size) => ({
      slug: `indoor-rope-climbing-set-${size.toLowerCase()}`,
      name: `Indoor Rope Climbing Set (internal) — ${size}`,
      label: size,
      components: [
        // A set component is a real, independently-rentable item, not a
        // set-only stub (see issue #61's original framing).
        { itemSlug: `harness_${size.toLowerCase()}`, quantity: 1 },
        { itemSlug: 'chalkbag', quantity: 1 },
        { itemSlug: 'rama_orange', quantity: 1 },
        { itemSlug: 'boragp_grey', quantity: 1 },
      ],
    })),
  },
  {
    // A belay kit is a set: the device and its carabiner are items of their
    // own, each with its one unit, so the kit's stock is the kit's and not
    // the sum of its parts.
    slug: 'belay-kit',
    title: 'Belay Kit',
    description: 'A belay device with a locking carabiner, ready to clip into your belay loop.',
    categorySlug: 'harness',
    thumbnailImageUrl: '/product/singing-rock-rama-set.webp',
    sets: [
      {
        slug: 'belay-kit-rama',
        name: 'Belay Kit Rama (internal)',
        label: 'Rama',
        imageUrl: '/product/singing-rock-rama-set.webp',
        components: [
          { itemSlug: 'rama_orange', quantity: 1 },
          { itemSlug: 'boragp_grey', quantity: 1 },
        ],
      },
    ],
  },
  {
    slug: 'dragon-cam-rack-set',
    title: 'Dragon Cam Rack (5-piece)',
    description: 'A curated 5-piece Dragon Cam rack: sizes #00 and #1 to #4.',
    categorySlug: 'protection',
    subcategorySlug: 'cams',
    thumbnailImageUrl: '/product/dmm-dragon-cam-1.webp',
    sets: [
      {
        slug: 'dragon-cam-rack-set-standard',
        name: 'Dragon Cam Rack (internal)',
        label: null, // only one variant — nothing to distinguish it from
        // Skips dragon0, which is deliberately zero-stock (its only unit is
        // retired, see units-examples.csv) — keeps this set orderable.
        components: ['dragon00', 'dragon1', 'dragon2', 'dragon3', 'dragon4'].map((itemSlug) => ({ itemSlug, quantity: 1 })),
      },
    ],
  },
];

const db = new Database(dbPath);
db.pragma('foreign_keys = ON');

const upsertCategory = db.prepare(
  'INSERT INTO categories (name, slug) VALUES (?, ?) ON CONFLICT(slug) DO UPDATE SET name = excluded.name',
);
const getCategoryBySlug = db.prepare('SELECT id FROM categories WHERE slug = ?');
const upsertSubcategory = db.prepare(
  `INSERT INTO subcategories (category_id, name, slug) VALUES (?, ?, ?)
   ON CONFLICT(category_id, slug) DO UPDATE SET name = excluded.name`,
);
const getSubcategoryBySlug = db.prepare('SELECT id FROM subcategories WHERE category_id = ? AND slug = ?');

const upsertProduct = db.prepare(
  `INSERT INTO products (slug, title, description, category_id, subcategory_id, status, thumbnail_image_url)
   VALUES (@slug, @title, @description, @categoryId, @subcategoryId, 'published', @thumbnailImageUrl)
   ON CONFLICT(slug) DO UPDATE SET
     title = excluded.title,
     description = excluded.description,
     category_id = excluded.category_id,
     subcategory_id = excluded.subcategory_id,
     thumbnail_image_url = excluded.thumbnail_image_url`,
);
const getProductBySlug = db.prepare('SELECT id FROM products WHERE slug = ?');

const upsertAttributeKey = db.prepare(
  `INSERT INTO product_attribute_keys (product_id, name, sort_order, is_variant) VALUES (?, ?, ?, ?)
   ON CONFLICT(product_id, name) DO UPDATE SET sort_order = excluded.sort_order, is_variant = excluded.is_variant`,
);
const getAttributeKey = db.prepare('SELECT id FROM product_attribute_keys WHERE product_id = ? AND name = ?');

// An item's name is its slug: both are the short internal handle.
const upsertItem = db.prepare(
  `INSERT INTO items (product_id, slug, name, image_url, archived)
   VALUES (@productId, @slug, @slug, @imageUrl, 0)
   ON CONFLICT(slug) DO UPDATE SET
     product_id = excluded.product_id,
     name = excluded.name,
     image_url = excluded.image_url,
     archived = 0`,
);
const getItemBySlug = db.prepare('SELECT id FROM items WHERE slug = ?');

const upsertAttributeValue = db.prepare(
  `INSERT INTO item_attribute_values (item_id, attribute_id, value) VALUES (?, ?, ?)
   ON CONFLICT(item_id, attribute_id) DO UPDATE SET value = excluded.value`,
);

const upsertSet = db.prepare(
  `INSERT INTO sets (product_id, slug, name, label, image_url, archived)
   VALUES (@productId, @slug, @name, @label, @imageUrl, 0)
   ON CONFLICT(slug) DO UPDATE SET
     product_id = excluded.product_id,
     name = excluded.name,
     label = excluded.label,
     image_url = excluded.image_url,
     archived = 0`,
);
const getSetBySlug = db.prepare('SELECT id FROM sets WHERE slug = ?');

const upsertSetItem = db.prepare(
  `INSERT INTO set_items (set_id, item_id, quantity) VALUES (?, ?, ?)
   ON CONFLICT(set_id, item_id) DO UPDATE SET quantity = excluded.quantity`,
);

// Shared by seedProduct/seedSetProduct — both a regular product and a
// set-only product upsert the same row shape, just with a different set of
// children underneath.
function upsertProductRow(p) {
  const categoryId = getCategoryBySlug.get(p.categorySlug).id;
  const subcategoryId = p.subcategorySlug ? getSubcategoryBySlug.get(categoryId, p.subcategorySlug).id : null;

  upsertProduct.run({
    slug: p.slug,
    title: p.title,
    description: p.description,
    categoryId,
    subcategoryId,
    thumbnailImageUrl: p.thumbnailImageUrl,
  });
  return getProductBySlug.get(p.slug).id;
}

function seedItem(productId, item, attributeIds) {
  upsertItem.run({ productId, slug: item.slug, imageUrl: item.imageUrl ?? null });
  const itemId = getItemBySlug.get(item.slug).id;

  for (const [key, value] of Object.entries(item.values)) {
    upsertAttributeValue.run(itemId, attributeIds[key], value);
  }
}

function seedProduct(p) {
  const productId = upsertProductRow(p);

  const attributeIds = {};
  p.attributeKeys.forEach((name, i) => {
    upsertAttributeKey.run(productId, name, i, name === p.variantKey ? 1 : 0);
    attributeIds[name] = getAttributeKey.get(productId, name).id;
  });

  for (const item of p.items) seedItem(productId, item, attributeIds);
}

function seedSet(productId, set) {
  upsertSet.run({ productId, slug: set.slug, name: set.name, label: set.label ?? null, imageUrl: set.imageUrl ?? null });
  const setId = getSetBySlug.get(set.slug).id;

  for (const component of set.components) {
    const itemId = getItemBySlug.get(component.itemSlug).id;
    upsertSetItem.run(setId, itemId, component.quantity);
  }
}

function seedSetProduct(p) {
  const productId = upsertProductRow(p);
  for (const set of p.sets) seedSet(productId, set);
}

// Parse every units file before touching the db, so a bad row fails the
// seed up front.
const unitBatches = unitFiles.map((file) => {
  const { units, errors } = parseUnitsCsv(readFileSync(file, 'utf8'));
  if (errors.length) {
    console.error(formatErrors(path.relative(rootDir, file), errors));
    process.exit(1);
  }
  return { file, units };
});

const unitTotals = { inserted: 0, skipped: 0, notes: 0 };
const seed = db.transaction(() => {
  for (const c of categories) upsertCategory.run(c.name, c.slug);

  for (const [categorySlug, name, slug] of subcategories) {
    const categoryId = getCategoryBySlug.get(categorySlug).id;
    upsertSubcategory.run(categoryId, name, slug);
  }

  for (const p of products) seedProduct(p);
  for (const p of setProducts) seedSetProduct(p);

  for (const { file, units } of unitBatches) {
    const result = insertUnits(db, units, { skipItemsWithUnits: true });
    if (result.errors.length) throw new Error(formatErrors(path.relative(rootDir, file), result.errors));
    for (const key of Object.keys(unitTotals)) unitTotals[key] += result[key];
  }
});

seed();
db.close();

const totalItems = products.reduce((sum, p) => sum + p.items.length, 0);
const totalSets = setProducts.reduce((sum, p) => sum + p.sets.length, 0);
console.log(
  `Seeded ${categories.length} categories, ${products.length + setProducts.length} products, ${totalItems} items, ${totalSets} sets, ` +
    `${unitTotals.inserted} units with ${unitTotals.notes} notes` +
    (unitTotals.skipped ? ` (${unitTotals.skipped} units skipped: their items already had units).` : '.'),
);
