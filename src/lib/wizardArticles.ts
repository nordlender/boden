// Bulk admin-wizard operations shared by a product's two kinds of variant —
// items (wizard.ts) and kits (kitWizard.ts), both on /admin/products. Only
// the parts that really are identical live here; anything kind-specific
// (e.g. setItemsProduct's attribute fan-out) stays in its own file. The
// routes' URL/form wiring is in wizardRoutes.ts.
import { db, type Tx } from '../db/client';
import { items, kits } from '../db/schema';
import { and, eq, inArray } from 'drizzle-orm';
import { detachItemsFromKitsTx, enforcePublishRuleTx, noConsequences, type Consequences } from './productGuard';

import type { ArticleKind } from './articles';

const tables = { item: items, kit: kits } as const;
const otherKind = { item: 'kit', kit: 'item' } as const;

// Thrown by setItemsProduct/setKitsProduct when the target product already
// has non-archived variants of the *other* kind — a product's variants are
// assumed all items or all kits, never a mix (see
// src/components/shop/VariantPicker.astro's comment). `existing` is that
// other kind; `reason` is the code api/wizard/[kind]/set-product.ts hands
// back to the toolbar's AssignWarning popover.
export class ProductKindConflictError extends Error {
	readonly reason: `product_has_${ArticleKind}s`;

	constructor(readonly existing: ArticleKind) {
		super(`This product already has ${existing}s assigned — a product cannot mix item and kit variants.`);
		this.name = 'ProductKindConflictError';
		this.reason = `product_has_${existing}s`;
	}
}

// Takes the transaction doing the reassignment, so nothing of the other kind
// can be assigned between this check and the write.
export function assertProductAcceptsKind(tx: Tx, productId: number, kind: ArticleKind): void {
	const existing = otherKind[kind];
	const table = tables[existing];
	const conflict = tx
		.select({ id: table.id })
		.from(table)
		.where(and(eq(table.productId, productId), eq(table.archived, false)))
		.get();
	if (conflict) throw new ProductKindConflictError(existing);
}

// Bulk "Set image": a plain update on every selected row. A row's photo
// doesn't affect whether its product can be published.
export async function setArticlesImage(kind: ArticleKind, ids: number[], imageUrl: string): Promise<void> {
	if (ids.length === 0) return;
	const table = tables[kind];
	await db.update(table).set({ imageUrl }).where(inArray(table.id, ids));
}

// Delete (archive; past orders keep the rows). Deleted items also leave
// every kit that held them, and each product touched is held to the publish
// rule (productGuard.ts). Run as-is, or through preview() for the warning.
export function archiveArticlesTx(tx: Tx, kind: ArticleKind, ids: number[]): Consequences {
	if (ids.length === 0) return noConsequences();
	const table = tables[kind];
	const owners = tx.select({ productId: table.productId }).from(table).where(inArray(table.id, ids)).all();
	tx.update(table).set({ archived: true }).where(inArray(table.id, ids)).run();
	const changedKits = kind === 'item' ? detachItemsFromKitsTx(tx, ids) : [];
	const unpublished = enforcePublishRuleTx(tx, [...owners.map((row) => row.productId), ...changedKits.map((kit) => kit.productId)]);
	return { kits: changedKits.map(({ productId: _productId, ...kit }) => kit), unpublished };
}

export function archiveArticles(kind: ArticleKind, ids: number[]): Consequences {
	return db.transaction((tx) => archiveArticlesTx(tx, kind, ids));
}
