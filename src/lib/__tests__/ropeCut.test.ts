import { describe, it, expect, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client';
import { categories, itemAttributeValues, items, orderItems, orders, productAttributeKeys, products, units, users } from '../../db/schema';
import { insertItems } from '../../db/testDb';
import { getOverbookedOrders, getStockCounts } from '../availability';
import { listUnitNotes } from '../messages';
import { cutRope, getRopeLengths, nameForLength, parseMetres } from '../ropeCut';
import { listUnitsForItem } from '../units';

vi.mock('../../db/client', async () => {
	const { createTestDb } = await import('../../db/testDb');
	return { db: createTestDb() };
});

const ADMIN = { id: 'admin-1', name: 'Ada Admin' };

// A product in `categorySlug` with `keys`, and one item per entry in
// `itemValues` (key → value), each with `stock` active units.
async function seedProduct(slug: string, categorySlug: string, keys: string[], itemValues: Record<string, string>[], stock = 2) {
	const category =
		db.select().from(categories).where(eq(categories.slug, categorySlug)).get() ??
		db.insert(categories).values({ name: categorySlug, slug: categorySlug }).returning().get();
	const product = db.insert(products).values({ slug, title: slug, categoryId: category.id, status: 'published' }).returning().get();
	const keyRows = db
		.insert(productAttributeKeys)
		.values(keys.map((name, sortOrder) => ({ productId: product.id, name, sortOrder })))
		.returning()
		.all();
	const itemIds: number[] = [];
	for (const [i, values] of itemValues.entries()) {
		const [item] = await insertItems(db, { slug: `${slug}-${i}`, name: `${slug} ${values.Length ?? ''}`.trim(), productId: product.id, imageUrl: '/rope.svg', stockCount: stock });
		db.insert(itemAttributeValues)
			.values(keyRows.map((key) => ({ itemId: item.id, attributeId: key.id, value: values[key.name] ?? '' })))
			.run();
		itemIds.push(item.id);
	}
	return { productId: product.id, itemIds };
}

const valuesOf = (itemId: number) =>
	Object.fromEntries(
		db
			.select({ name: productAttributeKeys.name, value: itemAttributeValues.value })
			.from(itemAttributeValues)
			.innerJoin(productAttributeKeys, eq(itemAttributeValues.attributeId, productAttributeKeys.id))
			.where(eq(itemAttributeValues.itemId, itemId))
			.all()
			.map((row) => [row.name, row.value]),
	);

describe('parseMetres / nameForLength', () => {
	it('reads metres in the forms admins type, and nothing else', () => {
		expect(['58', '58 m', '58m', ' 58.5 M ', '58,5 m', '60 metres'].map(parseMetres)).toEqual([58, 58, 58, 58.5, 58.5, 60]);
		expect(['60 cm', 'long', '', '0', '-3'].map(parseMetres)).toEqual([null, null, null, null, null]);
	});

	it('swaps the old length in the name, or appends the new one', () => {
		expect(nameForLength('Dynamic Climbing Rope 60m', 60, 58)).toBe('Dynamic Climbing Rope 58m');
		expect(nameForLength('Boa 9.8 — 60 m', 60, 57.5)).toBe('Boa 9.8 — 57.5 m');
		expect(nameForLength('Boa (red)', 60, 58)).toBe('Boa (red) (58 m)');
	});
});

describe('getRopeLengths', () => {
	it('only counts items in the Ropes category with a Length in metres', async () => {
		const rope = await seedProduct('boa', 'ropes', ['Diameter', 'length'], [{ Diameter: '9.8 mm', length: '60 m' }]);
		const sling = await seedProduct('sling', 'slings', ['Length'], [{ Length: '60 cm' }]);
		const longSling = await seedProduct('long-sling', 'slings', ['Length'], [{ Length: '2 m' }]);
		const bag = await seedProduct('rope-bag', 'ropes', ['Color'], [{ Color: 'Red' }]);
		const ids = [rope, sling, longSling, bag].flatMap((p) => p.itemIds);
		expect(getRopeLengths(ids)).toEqual(new Map([[rope.itemIds[0], 60]]));
	});
});

describe('cutRope', () => {
	it('creates the item for the new length, moves the unit there and notes the cut', async () => {
		const { productId, itemIds } = await seedProduct('joker', 'ropes', ['Diameter', 'Length', 'Color'], [{ Diameter: '9.1 mm', Length: '60 m', Color: 'Blue' }]);
		const [from] = itemIds;
		const [unit] = await listUnitsForItem(from);

		const result = cutRope(unit.id, '58', ADMIN, 'Core damage near one end');
		expect(result).toMatchObject({ fromItemId: from, createdItem: true });
		const created = db.select().from(items).where(eq(items.id, result!.toItemId)).get()!;
		expect(created).toMatchObject({ productId, name: 'joker 58 m', imageUrl: '/rope.svg', archived: false });
		expect(valuesOf(created.id)).toEqual({ Diameter: '9.1 mm', Length: '58 m', Color: 'Blue' });

		expect(getStockCounts([from, created.id])).toEqual(new Map([[from, 1], [created.id, 1]]));
		const notes = (await listUnitNotes([unit.id])).get(unit.id)!;
		expect(notes[0]).toMatchObject({
			content: 'Cut 60 m → 58 m, moved from "joker 60 m" to "joker 58 m" — Core damage near one end',
			authorId: ADMIN.id,
		});
	});

	it('reuses the matching sibling, not one that differs in another attribute or is archived', async () => {
		const { itemIds } = await seedProduct('boa2', 'ropes', ['Diameter', 'Length'], [
			{ Diameter: '9.8 mm', Length: '60 m' },
			{ Diameter: '10.2 mm', Length: '58 m' }, // other diameter
			{ Diameter: '9.8 mm', Length: '58m' }, // the match, typed differently
			{ Diameter: '9.8 mm', Length: '58 m' }, // later duplicate: first match wins
		]);
		const [from, , match] = itemIds;
		const [unitA, unitB] = await listUnitsForItem(from);
		expect(cutRope(unitA.id, '58 m', ADMIN)).toEqual({ fromItemId: from, toItemId: match, createdItem: false });
		expect(getStockCounts([match]).get(match)).toBe(3);

		db.update(items).set({ archived: true }).where(eq(items.id, match)).run();
		expect(cutRope(unitB.id, '58', ADMIN)).toMatchObject({ toItemId: itemIds[3], createdItem: false });
	});

	it('cuts out-of-service ropes too, and a cut rope can be cut again', async () => {
		const { itemIds } = await seedProduct('edge', 'ropes', ['Length'], [{ Length: '70 m' }], 1);
		const [unit] = await listUnitsForItem(itemIds[0]);
		db.update(units).set({ status: 'out_of_service' }).where(eq(units.id, unit.id)).run();
		const first = cutRope(unit.id, '66', ADMIN)!;
		const second = cutRope(unit.id, '60', ADMIN)!;
		expect(second.fromItemId).toBe(first.toItemId);
		expect(db.select().from(units).where(eq(units.id, unit.id)).get()).toMatchObject({ itemId: second.toItemId, status: 'out_of_service' });
	});

	it('refuses anything but a shorter length on a rope unit that is not retired', async () => {
		const { productId, itemIds } = await seedProduct('sirius', 'ropes', ['Length'], [{ Length: '60 m' }], 2);
		const [unit, retired] = await listUnitsForItem(itemIds[0]);
		db.update(units).set({ status: 'retired' }).where(eq(units.id, retired.id)).run();
		const sling = await seedProduct('dyneema', 'slings', ['Length'], [{ Length: '120 cm' }], 1);
		const [slingUnit] = await listUnitsForItem(sling.itemIds[0]);

		expect(() => cutRope(unit.id, '60', ADMIN)).toThrow(/shorter than 60 m/);
		expect(() => cutRope(unit.id, '62', ADMIN)).toThrow(/shorter than 60 m/);
		expect(() => cutRope(unit.id, 'short', ADMIN)).toThrow(/in metres/);
		expect(() => cutRope(retired.id, '58', ADMIN)).toThrow(/retired/);
		expect(() => cutRope(slingUnit.id, '1', ADMIN)).toThrow(/Only ropes/);
		expect(cutRope(9999, '58', ADMIN)).toBeNull();
		// Nothing moved and nothing was created.
		expect(getStockCounts(itemIds).get(itemIds[0])).toBe(1);
		expect(db.select().from(items).where(eq(items.productId, productId)).all()).toHaveLength(1);
	});

	it("leaves the old item's bookings to the overbooking warning", async () => {
		const { itemIds } = await seedProduct('rocket', 'ropes', ['Length'], [{ Length: '50 m' }], 1);
		const [from] = itemIds;
		await db.insert(users).values({ id: 'member', email: 'm@example.com' });
		const order = db.insert(orders).values({ orderCode: '11AAM', userId: 'member', status: 'scheduled', fromDate: '2026-10-20', toDate: '2026-10-22' }).returning().get();
		db.insert(orderItems).values({ orderId: order.id, itemId: from, requestedQuantity: 1 }).run();

		const [unit] = await listUnitsForItem(from);
		cutRope(unit.id, '48', ADMIN);
		expect(getOverbookedOrders(from, 60, { today: '2026-10-12' }).map((o) => o.orderCode)).toEqual(['11AAM']);
	});
});
