import { describe, it, expect, vi } from 'vitest';
import { listWarnings, sortWarnings, type Warning } from '../warnings';

const TODAY = '2026-12-02';

// Fixture (ids are deterministic per table):
//   product 1 "Harness" published, no image   → no-image
//   product 2 "Rope" published with image, items 2..3
//   product 3 "Empty" hidden, nothing under it → empty-product
//   item 1 "Harness M" (product 1): 2 active units, 1 out of service → out-of-service
//   item 2 "Rope 60m" (product 2): no units     → none-on-shelf
//   item 3 "Rope 70m" (product 2): 1 active unit
//   item 4 "Loose" (no product), 1 unit         → needs-product
//   item 5 archived, no units, no product       → ignored everywhere
// Orders: see each row's comment.
vi.mock('../../db/client', async () => {
	const { createTestDb, insertItems } = await import('../../db/testDb');
	const schema = await import('../../db/schema');
	const db = createTestDb();
	await db.insert(schema.products).values([
		{ slug: 'harness', title: 'Harness', status: 'published' },
		{ slug: 'rope', title: 'Rope', status: 'published', thumbnailImageUrl: '/media/rope.jpg' },
		{ slug: 'empty', title: 'Empty', status: 'hidden' },
	]);
	await insertItems(db, [
		{ productId: 1, slug: 'harness-m', name: 'Harness M', stockCount: 3 },
		{ productId: 2, slug: 'rope-60', name: 'Rope 60m', stockCount: 0 },
		{ productId: 2, slug: 'rope-70', name: 'Rope 70m', stockCount: 1 },
		{ productId: null, slug: 'loose', name: 'Loose', stockCount: 1 },
		{ productId: null, slug: 'gone', name: 'Gone', stockCount: 0, archived: true },
	]);
	await db.update(schema.units).set({ status: 'out_of_service' }).where((await import('drizzle-orm')).eq(schema.units.id, 1));

	await db.insert(schema.users).values({ id: 'm', name: 'Mia Member', email: 'm@example.com' });
	const base = { userId: 'm', contactName: 'Mia' };
	await db.insert(schema.orders).values([
		// 1: out with the member, due back yesterday → return-overdue (urgent)
		{ ...base, orderCode: 'OVERDUE', status: 'active', fromDate: '2026-11-28', toDate: '2026-12-01' },
		// 2: out, due later, handed out one short → handed-out-short (notice)
		{ ...base, orderCode: 'SHORT', status: 'active', fromDate: '2026-12-01', toDate: '2026-12-08' },
		// 3: accepted, pick-up was yesterday → pickup-missed (warning)
		{ ...base, orderCode: 'MISSED', status: 'scheduled', fromDate: '2026-12-01', toDate: '2026-12-03' },
		// 4: still requested, pick-up today, unpaid fees → request-unreviewed + member-status
		{ ...base, orderCode: 'TODAY', status: 'requested', fromDate: '2026-12-02', toDate: '2026-12-04', hasUnpaidFees: true },
		// 5: requested for next week → nothing
		{ ...base, orderCode: 'LATER', status: 'requested', fromDate: '2026-12-09', toDate: '2026-12-10' },
		// 6: returned long ago, toDate passed → nothing (not active)
		{ ...base, orderCode: 'DONE', status: 'returned', fromDate: '2026-11-01', toDate: '2026-11-02' },
	]);
	await db.insert(schema.orderItems).values([
		{ orderId: 2, itemId: 3, requestedQuantity: 2, retrievedQuantity: 1 },
		{ orderId: 1, itemId: 3, requestedQuantity: 1, retrievedQuantity: 1 },
	]);
	return { db };
});

describe('listWarnings', () => {
	it('derives one warning per problem, most severe first', async () => {
		const warnings = await listWarnings(TODAY);
		expect(warnings.map((w) => [w.severity, w.id])).toEqual([
			['urgent', 'return-overdue:order:1'],
			['warning', 'pickup-missed:order:3'],
			['warning', 'request-unreviewed:order:4'],
			['warning', 'out-of-service:item:1'],
			['warning', 'none-on-shelf'],
			['notice', 'handed-out-short:order:2'],
			['notice', 'member-status:order:4'],
			['notice', 'needs-product'],
			['notice', 'empty-product'],
			['notice', 'no-image:product:1'],
		]);
	});

	it('links every warning to where it gets fixed', async () => {
		const byId = new Map((await listWarnings(TODAY)).map((w) => [w.id, w]));
		expect(byId.get('return-overdue:order:1')).toMatchObject({ href: '/admin/orders/OVERDUE', title: 'Return overdue · OVERDUE', detail: 'Was due back 01/12 · Mia Member' });
		expect(byId.get('request-unreviewed:order:4')?.detail).toBe('Pick-up is today · Mia Member');
		expect(byId.get('member-status:order:4')?.detail).toBe('Mia Member: unpaid fees');
		expect(byId.get('handed-out-short:order:2')?.detail).toBe('1 piece fewer than requested · Mia Member');
		expect(byId.get('out-of-service:item:1')).toMatchObject({ href: '/admin/items/1/units', title: '1 unit out of service' });
		// Item 5 is archived, so only item 2 is counted with none on the shelf.
		expect(byId.get('none-on-shelf')).toMatchObject({ href: '/admin/items?show=empty', title: '1 item with none on the shelf' });
		expect(byId.get('needs-product')).toMatchObject({ href: '/admin/items?show=unassigned', title: '1 item needs a product' });
		expect(byId.get('empty-product')?.detail).toBe('Empty');
		expect(byId.get('no-image:product:1')?.href).toBe('/admin/products/1/edit');
	});

	it('gives moderators only the order rules, linked to the step that fixes each', async () => {
		const warnings = await listWarnings(TODAY, 'moderator');
		expect(warnings.map((w) => [w.id, w.href])).toEqual([
			['return-overdue:order:1', '/moderator/return/1'],
			['pickup-missed:order:3', '/moderator/retrieve/3'],
			['request-unreviewed:order:4', '/moderator/review/TODAY'],
			['handed-out-short:order:2', '/moderator/retrieve/2'],
			['member-status:order:4', '/moderator/review/TODAY'],
		]);
	});
});

describe('sortWarnings', () => {
	it('orders by severity, then area, keeping rule order within a tie', () => {
		const w = (id: string, severity: Warning['severity'], area: Warning['area']): Warning => ({ id, rule: id, severity, area, title: id, detail: '', href: '/' });
		expect(sortWarnings([w('a', 'notice', 'orders'), w('b', 'warning', 'products'), w('c', 'warning', 'orders'), w('d', 'warning', 'orders')]).map((x) => x.id)).toEqual(['c', 'd', 'b', 'a']);
	});
});
