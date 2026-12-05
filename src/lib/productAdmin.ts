// Everything the admin catalogue (/admin/products) shows: every product with
// its items (attribute values, shelf counts) or kits (label, contents), its
// attribute columns and what the listing is missing (productReadiness.ts),
// plus the items and kits that don't have a product yet. One loader for the
// list and the edit mode, so the two can't disagree.
import { db } from '../db/client';
import { getWizardItems, type WizardItem } from './wizard';
import { getWizardKits, type WizardKit } from './kitWizard';
import { listingIssues, workIssues, type ListingIssue, type ReadinessKey } from './productReadiness';

export type ProductKind = 'items' | 'kits' | 'empty';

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
	// A product holds items or kits, never both; an empty one can take either.
	kind: ProductKind;
	items: WizardItem[];
	kits: WizardKit[];
	// Physical copies across all its items.
	unitCount: number;
	issues: ListingIssue[];
	// What earns the amber dot and a place under Needs work (workIssues).
	workIssues: ListingIssue[];
}

export interface CatalogueData {
	products: ProductOverview[];
	unassignedItems: WizardItem[];
	unassignedKits: WizardKit[];
}

export async function getCatalogue(): Promise<CatalogueData> {
	const [rows, { assigned: items, unassigned: unassignedItems }, { assigned: kits, unassigned: unassignedKits }] = await Promise.all([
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
		getWizardKits(),
	]);

	const products = rows.map((row): ProductOverview => {
		const ownItems = items.filter((item) => item.productId === row.id);
		const ownKits = kits.filter((kit) => kit.productId === row.id);
		const keys = row.attributeKeys.map((key) => ({ name: key.name, isVariant: key.isVariant }));
		const issues = listingIssues({
			thumbnailImageUrl: row.thumbnailImageUrl,
			description: row.description,
			categoryId: row.categoryId,
			keys,
			items: ownItems,
			// Deleted items don't count, same as productGuard.ts's check.
			kits: ownKits.map((kit) => ({ label: kit.label, componentCount: kit.components.filter((component) => !component.archived).length })),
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
			kind: ownKits.length > 0 ? 'kits' : ownItems.length > 0 ? 'items' : 'empty',
			items: ownItems,
			kits: ownKits,
			unitCount: ownItems.reduce((sum, item) => sum + item.totalStock, 0),
			issues,
			workIssues: workIssues(issues, row.status),
		};
	});

	return { products, unassignedItems, unassignedKits };
}
