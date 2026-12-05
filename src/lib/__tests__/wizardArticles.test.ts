import { describe, it, expect, beforeEach, vi } from 'vitest';
import { inArray } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import * as schema from '../../db/schema';
import { createTestDb } from '../../db/testDb';

// Same fresh-in-memory-db-per-test setup as wizard.test.ts.
let testDb: BetterSQLite3Database<typeof schema>;

vi.mock('../../db/client', () => ({
	get db() {
		return testDb;
	},
}));

const { archiveArticles, setArticlesImage } = await import('../wizardArticles');
const { articleRoute } = await import('../wizardRoutes');

function seedRows(database: BetterSQLite3Database<typeof schema>) {
	const item = database.insert(schema.items).values({ slug: 'item-1', name: 'Item 1' }).returning({ id: schema.items.id }).get();
	const kit = database.insert(schema.kits).values({ slug: 'kit-1', name: 'Kit 1' }).returning({ id: schema.kits.id }).get();
	return { itemId: item.id, kitId: kit.id };
}

describe('wizardArticles', () => {
	beforeEach(() => {
		testDb = createTestDb();
	});

	describe('archiveArticles', () => {
		it('archives only rows of the given kind', () => {
			const { itemId, kitId } = seedRows(testDb);

			archiveArticles('kit', [kitId]);

			const [kit] = testDb.select({ archived: schema.kits.archived }).from(schema.kits).where(inArray(schema.kits.id, [kitId])).all();
			const [item] = testDb.select({ archived: schema.items.archived }).from(schema.items).where(inArray(schema.items.id, [itemId])).all();
			expect(kit.archived).toBe(true);
			expect(item.archived).toBe(false);
		});
	});

	describe('setArticlesImage', () => {
		it('sets the image only on rows of the given kind', async () => {
			const { itemId, kitId } = seedRows(testDb);

			await setArticlesImage('item', [itemId], '/img/a.jpg');

			const [item] = testDb.select({ imageUrl: schema.items.imageUrl }).from(schema.items).where(inArray(schema.items.id, [itemId])).all();
			const [kit] = testDb.select({ imageUrl: schema.kits.imageUrl }).from(schema.kits).where(inArray(schema.kits.id, [kitId])).all();
			expect(item.imageUrl).toBe('/img/a.jpg');
			expect(kit.imageUrl).toBeNull();
		});
	});

	describe('articleRoute', () => {
		it('maps the URL segment to its kind and rejects anything else', () => {
			expect(articleRoute('items')?.kind).toBe('item');
			expect(articleRoute('kits')?.kind).toBe('kit');
			expect(articleRoute('constructor')).toBeNull();
			expect(articleRoute(undefined)).toBeNull();
		});
	});
});
