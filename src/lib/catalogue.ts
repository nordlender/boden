// Shared data for the admin Catalogue — /admin/products and /admin/units
// rendered as tabs of one workspace (see
// components/catalogue/CatalogueShell.astro): the per-tab counts, the
// `?q=` search matcher every tab filters with, and the item list behind the
// Add menu's "Units for…" picker.
import { db } from '../db/client';
import { products, units } from '../db/schema';
import { count, ne } from 'drizzle-orm';
import { listComponentItemOptions } from './kitWizard';

export type CatalogueTab = 'products' | 'units';

export interface CatalogueCounts {
	products: number;
	units: number;
}

// Totals, not filtered by the current search: a tab's count says how much
// is behind it, the list below says what the search kept. Retired units are
// left out, matching what the Units tab lists first (they get their own
// table further down).
export function getCatalogueCounts(): CatalogueCounts {
	const one = (q: { n: number } | undefined) => q?.n ?? 0;
	return {
		products: one(db.select({ n: count() }).from(products).get()),
		units: one(db.select({ n: count() }).from(units).where(ne(units.status, 'retired')).get()),
	};
}

// The trimmed `?q=` value, or '' when there's no search.
export function readSearchQuery(url: URL): string {
	return (url.searchParams.get('q') ?? '').trim();
}

// Every whitespace-separated term must appear in at least one of the fields
// (case-insensitive), so "harness green" finds an item named "Green M" under
// the "Edelrid Harness" product. An empty query matches everything.
export function matchesSearch(query: string, fields: (string | number | null | undefined)[]): boolean {
	const terms = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
	if (terms.length === 0) return true;
	const haystack = fields
		.filter((field) => field !== null && field !== undefined && field !== '')
		.map((field) => String(field).toLocaleLowerCase());
	return terms.every((term) => haystack.some((field) => field.includes(term)));
}

// Every active item, "Product · Item" labelled, for the Add menu's "Units
// for…" picker (units are always added to one item, on its units page).
export async function listItemPickerOptions(): Promise<{ id: number; label: string }[]> {
	const options = await listComponentItemOptions();
	return options
		.map((option) => ({ id: option.id, label: option.productTitle ? `${option.productTitle} · ${option.name}` : option.name }))
		.sort((a, b) => a.label.localeCompare(b.label));
}

// Item id → its product's title, for the Units tab's search (a unit is
// found by its item's product too, e.g. "harness").
export async function getItemProductTitles(): Promise<Map<number, string>> {
	const rows = await db.query.items.findMany({ columns: { id: true }, with: { product: { columns: { title: true } } } });
	return new Map(rows.filter((row) => row.product).map((row) => [row.id, row.product!.title]));
}
