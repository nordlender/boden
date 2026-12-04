// Bulk admin-wizard operations shared by a product's two kinds of variant —
// items (wizard.ts) and kits (kitWizard.ts), both on /admin/products. Only
// the parts that really are identical live here; anything kind-specific
// (e.g. setItemsProduct's attribute fan-out) stays in its own file. The
// routes' URL/form wiring is in wizardRoutes.ts.
import { db, type Tx } from '../db/client';
import { items, kits } from '../db/schema';
import { and, eq, inArray } from 'drizzle-orm';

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

// Bulk archive ({ archived: true }) and bulk "Set image" ({ imageUrl }) —
// the same plain single-statement update on every selected row. Deliberately
// limited to these columns: productId has its own guarded paths
// (setItemsProduct/setKitsProduct).
export async function updateArticles(
	kind: ArticleKind,
	ids: number[],
	patch: { archived?: true; imageUrl?: string },
): Promise<void> {
	if (ids.length === 0) return;
	const table = tables[kind];
	await db.update(table).set(patch).where(inArray(table.id, ids));
}
