// Is a product listing ready for the shop, and if not, why not? Drives the
// catalogue's amber issue dot, the Needs work filter, the edit mode's
// "To fix" card, and the publish guard (src/lib/productSave.ts). Pure, so
// it's unit tested without a database; src/lib/productAdmin.ts feeds it.
//
// Two weights of issue:
// - blocking: the product can't work in the shop as it stands (members
//   can't tell its items or kits apart, a kit with nothing in it).
//   Publishing is refused until these are fixed.
// - empty: a product with no items or kits is fine to keep, even
//   Published (the shop shows nothing for it), but it is always work.
// - details: the listing would look unfinished (no photo, description or
//   category). These never block, and only count as "needs work" once the
//   product is published; while it's unpublished they're simply what's
//   left to do before publishing.

export interface ReadinessKey {
	name: string;
	isVariant: boolean;
}

export interface ReadinessKit {
	label: string | null;
	componentCount: number;
}

export interface ReadinessInput {
	thumbnailImageUrl: string | null;
	description: string | null;
	categoryId: number | null;
	keys: ReadinessKey[];
	items: { attributes: { key: string; value: string }[] }[];
	kits: ReadinessKit[];
}

export type ListingIssueKind =
	| 'empty'
	| 'no_template'
	| 'no_variant'
	| 'blank_values'
	| 'variant_repeats'
	| 'kit_empty'
	| 'kit_label_missing'
	| 'kit_label_repeats'
	| 'no_photo'
	| 'no_description'
	| 'no_category';

// Where in the product's edit mode the fix lives.
export type ListingSection = 'contents' | 'details';

export interface ListingIssue {
	kind: ListingIssueKind;
	section: ListingSection;
	label: string;
	detail: string;
	blocking: boolean;
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

// An item's value for a key; a key with no stored value counts as blank.
export function attributeValue(item: { attributes: { key: string; value: string }[] }, key: string): string {
	return item.attributes.find((attribute) => attribute.key === key)?.value.trim() ?? '';
}

function hasRepeats(values: string[]): boolean {
	return new Set(values).size < values.length;
}

export function listingIssues(input: ReadinessInput): ListingIssue[] {
	const issues: ListingIssue[] = [];
	const itemCount = input.items.length;
	const kitCount = input.kits.length;

	if (itemCount === 0 && kitCount === 0) {
		// Allowed (the shop just has nothing to show for it), so it never
		// blocks or unpublishes; it does count as work (workIssues).
		issues.push({ kind: 'empty', section: 'contents', label: 'Product is empty', detail: 'Add an item or a kit to it.', blocking: false });
	}

	if (itemCount > 0 && input.keys.length === 0) {
		issues.push({
			kind: 'no_template',
			section: 'contents',
			label: 'No attributes',
			detail: itemCount > 1 ? `Add a column like Size or Color so members can tell its ${itemCount} items apart.` : 'Add a column like Size or Weight to describe it.',
			// One item needs nothing to tell it apart from.
			blocking: itemCount > 1,
		});
	}

	const variant = input.keys.find((key) => key.isVariant);
	if (itemCount > 1 && input.keys.length > 0 && !variant) {
		issues.push({
			kind: 'no_variant',
			section: 'contents',
			label: 'No variant chosen',
			detail: `Members pick between ${plural(itemCount, 'item')} by one column. Click its name.`,
			blocking: true,
		});
	}

	const blanks = input.items.reduce((sum, item) => sum + input.keys.filter((key) => attributeValue(item, key.name) === '').length, 0);
	if (blanks > 0) {
		issues.push({ kind: 'blank_values', section: 'contents', label: plural(blanks, 'blank value'), detail: 'Empty cells in the table.', blocking: true });
	}

	if (variant && itemCount > 1) {
		const values = input.items.map((item) => attributeValue(item, variant.name)).filter(Boolean);
		if (hasRepeats(values)) {
			issues.push({
				kind: 'variant_repeats',
				section: 'contents',
				label: `${variant.name} repeats`,
				detail: `Two or more items share a ${variant.name}, so members can't choose between them.`,
				blocking: true,
			});
		}
	}

	const emptyKits = input.kits.filter((kit) => kit.componentCount === 0).length;
	if (emptyKits > 0) {
		issues.push({
			kind: 'kit_empty',
			section: 'contents',
			label: emptyKits === 1 ? 'A kit is empty' : `${emptyKits} kits are empty`,
			detail: 'A kit with no items in it can’t be rented.',
			blocking: true,
		});
	}

	// A kit's label is its variant value: what members pick it by.
	if (kitCount > 1) {
		const labels = input.kits.map((kit) => kit.label?.trim() ?? '');
		const missing = labels.filter((label) => label === '').length;
		if (missing > 0) {
			issues.push({
				kind: 'kit_label_missing',
				section: 'contents',
				label: plural(missing, 'kit without a label', 'kits without a label'),
				detail: `Members pick between ${plural(kitCount, 'kit')} by label, like S, M, L.`,
				blocking: true,
			});
		}
		if (hasRepeats(labels.filter(Boolean))) {
			issues.push({ kind: 'kit_label_repeats', section: 'contents', label: 'Labels repeat', detail: "Two or more kits share a label, so members can't choose between them.", blocking: true });
		}
	}

	if (!input.thumbnailImageUrl?.trim()) {
		issues.push({ kind: 'no_photo', section: 'details', label: 'No photo', detail: 'The shop shows a blank plate.', blocking: false });
	}
	if (!input.description?.trim()) {
		issues.push({ kind: 'no_description', section: 'details', label: 'No description', detail: 'The product page has no text.', blocking: false });
	}
	if (input.categoryId === null) {
		issues.push({ kind: 'no_category', section: 'details', label: 'No category', detail: "It won't appear under any shop category.", blocking: false });
	}

	return issues;
}

export function blockingIssues(issues: ListingIssue[]): ListingIssue[] {
	return issues.filter((issue) => issue.blocking);
}

// The issues that make a product show up under Needs work and carry the
// amber stripe: anything blocking, an empty product, and, once members can
// see it, anything that makes the listing look unfinished.
export function workIssues(issues: ListingIssue[], status: 'hidden' | 'published'): ListingIssue[] {
	return status === 'published' ? issues : issues.filter((issue) => issue.blocking || issue.kind === 'empty');
}
