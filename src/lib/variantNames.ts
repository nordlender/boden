// Names of items and sets (admin-only labels, never shown to members).
// They follow one shape everywhere: lowercase letters and digits joined by
// single hyphens, so "Climbing Harness — Red, M" becomes
// "climbing-harness-red-m". Letters outside a-z (æ, ø, å…) are kept; any
// other symbol or whitespace becomes a separator.
//
// By default a name is derived ("auto") from its product's title and its
// variant value (an item's value for the variant key, a set's label). The
// admin can type their own instead; that typed name is normalized the same
// way.

export function normalizeName(raw: string): string {
	return raw
		.normalize('NFKC')
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter(Boolean)
		.join('-');
}

// The derived name: the product's title plus the variant value when there
// is one, or the product title alone. Without a product there's nothing to
// derive from, so it's empty and the caller needs a typed name.
export function autoVariantName(productTitle: string | null | undefined, variantValue?: string | null): string {
	if (!productTitle?.trim()) return '';
	return normalizeName(`${productTitle} ${variantValue ?? ''}`);
}

// An item or set keeps following its product and variant value while its
// name still is what auto would have given it before an edit; once the
// admin has typed something else, their name sticks.
export function isAutoName(name: string, productTitle: string | null | undefined, variantValue?: string | null): boolean {
	const auto = autoVariantName(productTitle, variantValue);
	return auto !== '' && normalizeName(name) === auto;
}

// What to store when a form sends `typed` (blank means "auto").
export function resolveVariantName(typed: string, productTitle: string | null | undefined, variantValue?: string | null): string {
	const own = normalizeName(typed);
	return own || autoVariantName(productTitle, variantValue);
}
