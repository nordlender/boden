// Everything the admin Products tab and product page show about each product:
// the listing itself, its items (with attribute values and shelf counts)
// and sets, and what the listing is missing (productReadiness.ts). One
// loader for both, so the docked list and the open product can't disagree.
import { db } from '../db/client';
import { getWizardItems, type WizardItem } from './wizard';
import { getWizardSets, type WizardSet } from './setWizard';
import { listingIssues, type ListingIssue, type ReadinessKey } from './productReadiness';

export interface ProductOverview {
	id: number;
	title: string;
	slug: string;
	status: 'hidden' | 'published';
	description: string | null;
	thumbnailImageUrl: string | null;
	categoryId: number | null;
	categoryName: string | null;
	subcategoryName: string | null;
	keys: ReadinessKey[];
	items: WizardItem[];
	sets: WizardSet[];
	// Physical copies across all its items.
	unitCount: number;
	issues: ListingIssue[];
}

export async function getProductOverviews(): Promise<ProductOverview[]> {
	const [rows, { assigned: items }, { assigned: sets }] = await Promise.all([
		db.query.products.findMany({
			orderBy: (t, { asc }) => asc(t.title),
			with: {
				category: true,
				subcategory: true,
				attributeKeys: { orderBy: (t, { asc }) => asc(t.sortOrder) },
			},
		}),
		getWizardItems(),
		getWizardSets(),
	]);

	return rows.map((row) => {
		const ownItems = items.filter((item) => item.productId === row.id);
		const ownSets = sets.filter((set) => set.productId === row.id);
		const keys = row.attributeKeys.map((key) => ({ name: key.name, isVariant: key.isVariant }));
		return {
			id: row.id,
			title: row.title,
			slug: row.slug,
			status: row.status,
			description: row.description,
			thumbnailImageUrl: row.thumbnailImageUrl,
			categoryId: row.categoryId,
			categoryName: row.category?.name ?? null,
			subcategoryName: row.subcategory?.name ?? null,
			keys,
			items: ownItems,
			sets: ownSets,
			unitCount: ownItems.reduce((sum, item) => sum + item.totalStock, 0),
			issues: listingIssues({
				thumbnailImageUrl: row.thumbnailImageUrl,
				description: row.description,
				categoryId: row.categoryId,
				keys,
				items: ownItems,
				setCount: ownSets.length,
			}),
		};
	});
}
