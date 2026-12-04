// Everything the admin catalogue (/admin/products) shows: every product with
// its items (attribute values, shelf counts) or sets (label, contents), its
// attribute columns and what the listing is missing (productReadiness.ts),
// plus the items and sets that don't have a product yet. One loader for the
// list and the edit mode, so the two can't disagree.
import { db } from '../db/client';
import { getWizardItems, type WizardItem } from './wizard';
import { getWizardSets, type WizardSet } from './setWizard';
import { listingIssues, workIssues, type ListingIssue, type ReadinessKey } from './productReadiness';

export type ProductKind = 'items' | 'sets' | 'empty';

export interface ProductOverview {
	id: number;
	title: string;
	slug: string;
	status: 'hidden' | 'published';
	description: string | null;
	thumbnailImageUrl: string | null;
	categoryId: number | null;
	subcategoryId: number | null;
	categoryName: string | null;
	subcategoryName: string | null;
	links: { label: string; url: string }[];
	keys: ReadinessKey[];
	// A product holds items or sets, never both; an empty one can take either.
	kind: ProductKind;
	items: WizardItem[];
	sets: WizardSet[];
	// Physical copies across all its items.
	unitCount: number;
	issues: ListingIssue[];
	// What earns the amber dot and a place under Needs work (workIssues).
	workIssues: ListingIssue[];
}

export interface CatalogueData {
	products: ProductOverview[];
	unassignedItems: WizardItem[];
	unassignedSets: WizardSet[];
}

export async function getCatalogue(): Promise<CatalogueData> {
	const [rows, { assigned: items, unassigned: unassignedItems }, { assigned: sets, unassigned: unassignedSets }] = await Promise.all([
		db.query.products.findMany({
			orderBy: (t, { asc }) => asc(t.title),
			with: {
				category: true,
				subcategory: true,
				links: true,
				attributeKeys: { orderBy: (t, { asc }) => asc(t.sortOrder) },
			},
		}),
		getWizardItems(),
		getWizardSets(),
	]);

	const products = rows.map((row): ProductOverview => {
		const ownItems = items.filter((item) => item.productId === row.id);
		const ownSets = sets.filter((set) => set.productId === row.id);
		const keys = row.attributeKeys.map((key) => ({ name: key.name, isVariant: key.isVariant }));
		const issues = listingIssues({
			thumbnailImageUrl: row.thumbnailImageUrl,
			description: row.description,
			categoryId: row.categoryId,
			keys,
			items: ownItems,
			sets: ownSets.map((set) => ({ label: set.label, componentCount: set.components.length })),
		});
		return {
			id: row.id,
			title: row.title,
			slug: row.slug,
			status: row.status,
			description: row.description,
			thumbnailImageUrl: row.thumbnailImageUrl,
			categoryId: row.categoryId,
			subcategoryId: row.subcategoryId,
			categoryName: row.category?.name ?? null,
			subcategoryName: row.subcategory?.name ?? null,
			links: row.links.map((link) => ({ label: link.label, url: link.url })),
			keys,
			kind: ownSets.length > 0 ? 'sets' : ownItems.length > 0 ? 'items' : 'empty',
			items: ownItems,
			sets: ownSets,
			unitCount: ownItems.reduce((sum, item) => sum + item.totalStock, 0),
			issues,
			workIssues: workIssues(issues, row.status),
		};
	});

	return { products, unassignedItems, unassignedSets };
}
