// Is a product listing ready for the shop, and if not, why not? Drives the
// admin product page's "To fix" card and the Products tab's Needs work
// filter (src/pages/admin/products/). Pure, so it's unit tested without a
// database; src/lib/productAdmin.ts feeds it.
//
// Hidden is deliberately not an issue: a product can be hidden on purpose
// (not ready yet, retired). The Products tab filters it separately.

export interface ReadinessKey {
	name: string;
	isVariant: boolean;
}

export interface ReadinessInput {
	thumbnailImageUrl: string | null;
	description: string | null;
	categoryId: number | null;
	keys: ReadinessKey[];
	items: { attributes: { key: string; value: string }[] }[];
	setCount: number;
}

export type ListingIssueKind = 'empty' | 'no_template' | 'no_variant' | 'blank_values' | 'variant_repeats' | 'no_photo' | 'no_description' | 'no_category';

// Where on the product page the fix lives.
export type ListingSection = 'contents' | 'attributes' | 'details';

export interface ListingIssue {
	kind: ListingIssueKind;
	section: ListingSection;
	label: string;
	detail: string;
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

// An item's value for a key; a key with no stored value counts as blank.
export function attributeValue(item: { attributes: { key: string; value: string }[] }, key: string): string {
	return item.attributes.find((attribute) => attribute.key === key)?.value.trim() ?? '';
}

export function listingIssues(input: ReadinessInput): ListingIssue[] {
	const issues: ListingIssue[] = [];
	const itemCount = input.items.length;

	if (itemCount === 0 && input.setCount === 0) {
		issues.push({
			kind: 'empty',
			section: 'contents',
			label: 'Nothing to rent',
			detail: 'No items or sets are listed under it yet.',
		});
	}

	if (itemCount > 0 && input.keys.length === 0) {
		issues.push({
			kind: 'no_template',
			section: 'attributes',
			label: 'No attributes',
			detail: itemCount > 1 ? `Add keys like Size or Color so members can tell its ${itemCount} items apart.` : 'Add keys like Size or Weight to describe it.',
		});
	}

	const variant = input.keys.find((key) => key.isVariant);
	if (itemCount > 1 && input.keys.length > 0 && !variant) {
		issues.push({
			kind: 'no_variant',
			section: 'attributes',
			label: 'No variant chosen',
			detail: `Members pick between ${plural(itemCount, 'item')} by the variant key. Choose one in the attributes table.`,
		});
	}

	const blanks = input.items.reduce((sum, item) => sum + input.keys.filter((key) => attributeValue(item, key.name) === '').length, 0);
	if (blanks > 0) {
		issues.push({
			kind: 'blank_values',
			section: 'attributes',
			label: plural(blanks, 'blank value'),
			detail: 'Empty cells in the attributes table.',
		});
	}

	if (variant && itemCount > 1) {
		const values = input.items.map((item) => attributeValue(item, variant.name)).filter(Boolean);
		if (new Set(values).size < values.length) {
			issues.push({
				kind: 'variant_repeats',
				section: 'attributes',
				label: `${variant.name} repeats`,
				detail: `Two or more items share a ${variant.name}, so members can't choose between them.`,
			});
		}
	}

	if (!input.thumbnailImageUrl?.trim()) {
		issues.push({ kind: 'no_photo', section: 'details', label: 'No photo', detail: 'The shop shows a blank plate.' });
	}
	if (!input.description?.trim()) {
		issues.push({ kind: 'no_description', section: 'details', label: 'No description', detail: 'The product page has no text.' });
	}
	if (input.categoryId === null) {
		issues.push({ kind: 'no_category', section: 'details', label: 'No category', detail: "It won't appear under any shop category." });
	}

	return issues;
}
