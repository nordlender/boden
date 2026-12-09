export interface Attribute {
	key: string;
	value: string;
}

// Shared "Green / M" style variant label used wherever an item's option
// values are shown as a single line (cart, reservation, shop).
export function formatAttributes(attributes: Attribute[]): string {
	return attributes.map((a) => a.value).join(' / ');
}

// "Size: M, Color: Green" — the labelled form, for a kit's component list,
// where bare values wouldn't say which option each one belongs to.
export function formatAttributePairs(attributes: Attribute[]): string {
	return attributes.map((a) => `${a.key}: ${a.value}`).join(', ');
}
