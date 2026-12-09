// URL slugs for products, items and kits — one implementation instead of a
// private copy in each of products.ts, wizard.ts and kitWizard.ts.

// Letters NFKD can't split into a base letter plus a mark, so they'd otherwise
// be dropped as separators ("grønn" → "gr-nn"). Norwegian first; the rest are
// common enough in brand and product names to be worth spelling out.
const TRANSLITERATIONS: Record<string, string> = {
	æ: 'ae',
	ø: 'o',
	œ: 'oe',
	ß: 'ss',
	đ: 'd',
	ð: 'd',
	ł: 'l',
	þ: 'th',
};

/**
 * Lower-cases `input`, spells out non-ASCII letters (æ → ae, ø → o, and
 * å/é/ü → a/e/u by dropping their accents) and joins the alphanumeric runs
 * with single dashes: "Grønn sele (M)" → "gronn-sele-m". Returns `fallback`
 * when nothing alphanumeric is left (e.g. a name of only punctuation).
 *
 * Split-and-join rather than replace-then-trim, so there's no
 * backtracking-prone trim regex.
 */
export function slugify(input: string, fallback: string): string {
	return (
		input
			.toLowerCase()
			.replace(/[æøœßđðłþ]/g, (letter) => TRANSLITERATIONS[letter])
			.normalize('NFKD')
			.replace(/\p{M}/gu, '')
			.split(/[^a-z0-9]+/)
			.filter(Boolean)
			.join('-') || fallback
	);
}

/**
 * Returns `base`, or the first of `base-2`, `base-3`, … that `isTaken`
 * reports free. Synchronous so it can run on the caller's transaction, where
 * the check and the insert/update that follows can't interleave with another
 * save. The tables are small, so a loop of existence checks is fine.
 */
export function uniqueSlug(base: string, isTaken: (candidate: string) => boolean): string {
	let candidate = base;
	let suffix = 2;
	while (isTaken(candidate)) {
		candidate = `${base}-${suffix}`;
		suffix++;
	}
	return candidate;
}
