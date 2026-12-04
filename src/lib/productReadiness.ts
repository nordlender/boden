// Is a product listing ready for the shop, and if not, why not? Drives the
// catalogue's amber issue dot, the Needs work filter, the edit mode's
// "To fix" card, and the publish guard (src/lib/productSave.ts). Pure, so
// it's unit tested without a database; src/lib/productAdmin.ts feeds it.
//
// Two weights of issue:
// - blocking: the product can't work in the shop as it stands (nothing to
//   rent, members can't tell its items or sets apart, a set with nothing
//   in it). Publishing is refused until these are fixed.
// - details: the listing would look unfinished (no photo, description or
//   category). These never block, and only count as "needs work" once the
//   product is published; while it's unpublished they're simply what's
//   left to do before publishing.

export interface ReadinessKey {
	name: string;
	isVariant: boolean;
}

export interface ReadinessSet {
	label: string | null;
	componentCount: number;
}

export interface ReadinessInput {
	thumbnailImageUrl: string | null;
	description: string | null;
	categoryId: number | null;
	keys: ReadinessKey[];
	items: { attributes: { key: string; value: string }[] }[];
	sets: ReadinessSet[];
}

export type ListingIssueKind =
	| 'empty'
	| 'no_template'
	| 'no_variant'
	| 'blank_values'
	| 'variant_repeats'
	| 'set_empty'
	| 'set_label_missing'
	| 'set_label_repeats'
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
	const setCount = input.sets.length;

	if (itemCount === 0 && setCount === 0) {
		issues.push({ kind: 'empty', section: 'contents', label: 'Nothing to rent', detail: 'Add an item or a set to it.', blocking: true });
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

	const emptySets = input.sets.filter((set) => set.componentCount === 0).length;
	if (emptySets > 0) {
		issues.push({
			kind: 'set_empty',
			section: 'contents',
			label: emptySets === 1 ? 'A set is empty' : `${emptySets} sets are empty`,
			detail: 'A set with no items in it can’t be rented.',
			blocking: true,
		});
	}

	// A set's label is its variant value: what members pick it by.
	if (setCount > 1) {
		const labels = input.sets.map((set) => set.label?.trim() ?? '');
		const missing = labels.filter((label) => label === '').length;
		if (missing > 0) {
			issues.push({
				kind: 'set_label_missing',
				section: 'contents',
				label: plural(missing, 'set without a label', 'sets without a label'),
				detail: `Members pick between ${plural(setCount, 'set')} by label, like S, M, L.`,
				blocking: true,
			});
		}
		if (hasRepeats(labels.filter(Boolean))) {
			issues.push({ kind: 'set_label_repeats', section: 'contents', label: 'Labels repeat', detail: "Two or more sets share a label, so members can't choose between them.", blocking: true });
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
// amber dot: anything blocking, and, once members can see it, anything
// that makes the listing look unfinished.
export function workIssues(issues: ListingIssue[], status: 'hidden' | 'published'): ListingIssue[] {
	return status === 'published' ? issues : blockingIssues(issues);
}
