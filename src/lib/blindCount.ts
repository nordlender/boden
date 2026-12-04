// The blind-count round trip shared by retrieval (/moderator/retrieve/[id]/count
// → /api/moderator/orders/[id]/confirm) and return (/moderator/return/[id] →
// /api/moderator/orders/[id]/return).
//
// The count page posts one `qty_<orderItemId>` per line. The API route
// compares them against targets it reads from the DB — never from the form,
// so a client can't pick its own pass/fail criteria. On a mismatch it
// redirects back with `mismatch=1&entered_<id>=<count>`, and the page shows a
// per-line correction. Targets never travel to the client.

export interface CountTarget {
	orderItemId: number;
	target: number;
}

export interface CountedLine {
	orderItemId: number;
	quantity: number;
}

/**
 * Checks every target line (not just the ids the form happens to include) for
 * a submitted count equal to its target. A count must be plain digits: a
 * missing, blank or otherwise non-digit value (' ', '-1', '2.5', '0x2', '2e0')
 * is a mismatch and is recorded as 0. The form's number input only sends
 * digits, so this only matters for requests made outside it.
 */
export function checkCounts(targets: CountTarget[], form: FormData): { allMatch: boolean; counted: CountedLine[] } {
	let allMatch = true;
	const counted = targets.map(({ orderItemId, target }) => {
		const raw = form.get(`qty_${orderItemId}`);
		const quantity = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : NaN;
		if (quantity !== target) allMatch = false;
		return { orderItemId, quantity: Number.isFinite(quantity) ? quantity : 0 };
	});
	return { allMatch, counted };
}

/** Query string for redirecting back to the count page after a mismatch. */
export function mismatchQuery(counted: CountedLine[]): string {
	const params = new URLSearchParams({ mismatch: '1' });
	for (const line of counted) params.set(`entered_${line.orderItemId}`, String(line.quantity));
	return params.toString();
}

/**
 * The page side: what to show on each line. `enteredValue` pre-fills the input
 * after a mismatch (null on first load, so the count stays blind), and
 * `diff` is entered − target for a mismatched line (null when it matched).
 */
export function readCountLine(url: URL, orderItemId: number, target: number): { enteredValue: number | null; diff: number | null } {
	if (url.searchParams.get('mismatch') !== '1') return { enteredValue: null, diff: null };
	const raw = url.searchParams.get(`entered_${orderItemId}`);
	const entered = raw === null ? NaN : Number(raw);
	if (!Number.isFinite(entered)) return { enteredValue: null, diff: null };
	return { enteredValue: entered, diff: entered === target ? null : entered - target };
}
