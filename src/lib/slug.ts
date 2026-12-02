// URL slugs for products, items and sets — one implementation instead of a
// private copy in each of products.ts, wizard.ts and setWizard.ts.

/**
 * Lower-cases `input` and joins its alphanumeric runs with single dashes
 * ("Edelrid Harness (M)" → "edelrid-harness-m"). Returns `fallback` when
 * nothing alphanumeric is left (e.g. a name of only punctuation or non-ASCII).
 *
 * Split-and-join rather than replace-then-trim, so there's no
 * backtracking-prone trim regex.
 */
export function slugify(input: string, fallback: string): string {
	return (
		input
			.toLowerCase()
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
	for (let suffix = 2; isTaken(candidate); suffix++) {
		candidate = `${base}-${suffix}`;
	}
	return candidate;
}
