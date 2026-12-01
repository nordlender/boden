import { describe, expect, it } from 'vitest';
import { groupOrderLines, orderSetTitle, toOrderSetHeader, type OrderSetHeader } from '../orderLineGroups';

const kit: OrderSetHeader = { orderSetId: 7, name: 'Climbing Kit', label: 'M', imageUrl: null, href: null, quantity: 2 };

describe('groupOrderLines', () => {
	it('nests a set\'s lines under it, where its first line was, and keeps loose lines in order', () => {
		const lines = [
			{ id: 'rope', orderSetId: null },
			{ id: 'harness', orderSetId: 7 },
			{ id: 'helmet', orderSetId: null },
			{ id: 'chalk', orderSetId: 7 },
		];
		expect(groupOrderLines(lines, [kit])).toEqual([
			{ kind: 'item', line: lines[0] },
			{ kind: 'set', set: kit, lines: [lines[1], lines[3]] },
			{ kind: 'item', line: lines[2] },
		]);
	});

	it('shows a line loose when its set is missing rather than dropping it', () => {
		const line = { id: 'harness', orderSetId: 99 };
		expect(groupOrderLines([line], [kit])).toEqual([{ kind: 'item', line }]);
	});
});

describe('toOrderSetHeader', () => {
	it('uses the product title, link and thumbnail, never the internal set name', () => {
		expect(
			toOrderSetHeader({
				id: 7,
				quantity: 2,
				set: {
					name: 'Kit (internal)',
					label: 'M',
					imageUrl: null,
					product: { slug: 'climbing-kit', title: 'Climbing Kit', thumbnailImageUrl: '/kit.jpg' },
				},
			}),
		).toEqual({ orderSetId: 7, name: 'Climbing Kit', label: 'M', imageUrl: '/kit.jpg', href: '/products/climbing-kit', quantity: 2 });
	});
});

describe('orderSetTitle', () => {
	it('adds the label when there is one', () => {
		expect(orderSetTitle(kit)).toBe('Climbing Kit (M)');
		expect(orderSetTitle({ name: 'Cam Rack', label: null })).toBe('Cam Rack');
	});
});
