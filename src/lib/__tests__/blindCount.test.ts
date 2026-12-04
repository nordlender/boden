import { describe, expect, it } from 'vitest';
import { checkCounts, mismatchQuery, readCountLine } from '../blindCount';

function form(entries: Record<string, string>): FormData {
	const f = new FormData();
	for (const [k, v] of Object.entries(entries)) f.set(k, v);
	return f;
}

const targets = [
	{ orderItemId: 1, target: 2 },
	{ orderItemId: 2, target: 0 },
];

describe('checkCounts', () => {
	it('matches when every line equals its target', () => {
		expect(checkCounts(targets, form({ qty_1: '2', qty_2: '0' }))).toEqual({
			allMatch: true,
			counted: [
				{ orderItemId: 1, quantity: 2 },
				{ orderItemId: 2, quantity: 0 },
			],
		});
	});

	it('treats a missing line as a mismatch, even when its target is 0', () => {
		const result = checkCounts(targets, form({ qty_1: '2' }));
		expect(result.allMatch).toBe(false);
		expect(result.counted[1]).toEqual({ orderItemId: 2, quantity: 0 });
	});

	it('treats a blank or non-numeric count as a mismatch recorded as 0', () => {
		const result = checkCounts(targets, form({ qty_1: 'abc', qty_2: '' }));
		expect(result.allMatch).toBe(false);
		expect(result.counted.map((c) => c.quantity)).toEqual([0, 0]);
	});

	it.each([' ', ' 0', '0 ', '-0', '+0', '0.0', '0x0', '0e0'])('only accepts plain digits: %j is a mismatch', (raw) => {
		const result = checkCounts([{ orderItemId: 2, target: 0 }], form({ qty_2: raw }));
		expect(result.allMatch).toBe(false);
		expect(result.counted).toEqual([{ orderItemId: 2, quantity: 0 }]);
	});

	it('accepts leading zeros as plain digits', () => {
		expect(checkCounts([{ orderItemId: 1, target: 2 }], form({ qty_1: '02' })).allMatch).toBe(true);
	});

	it('ignores ids that are not order lines', () => {
		expect(checkCounts(targets, form({ qty_1: '2', qty_2: '0', qty_99: '5' })).counted).toHaveLength(2);
	});
});

describe('mismatchQuery / readCountLine round trip', () => {
	it('reports entered values and diffs only after a mismatch', () => {
		const url = new URL(`https://x/count?${mismatchQuery([{ orderItemId: 1, quantity: 1 }, { orderItemId: 2, quantity: 0 }])}`);
		expect(readCountLine(url, 1, 2)).toEqual({ enteredValue: 1, diff: -1 });
		expect(readCountLine(url, 2, 0)).toEqual({ enteredValue: 0, diff: null });
	});

	it('stays blind on first load', () => {
		expect(readCountLine(new URL('https://x/count?entered_1=1'), 1, 2)).toEqual({ enteredValue: null, diff: null });
	});

	it('ignores a non-numeric entered value', () => {
		expect(readCountLine(new URL('https://x/count?mismatch=1&entered_1=abc'), 1, 2)).toEqual({ enteredValue: null, diff: null });
	});
});
