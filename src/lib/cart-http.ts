// Shared helpers for src/pages/api/cart/{add,update,remove}.ts — each of
// those routes was independently re-parsing "which of itemId/kitId did this
// request name" and re-checking "is that item/kit actually addable right
// now", which had already drifted once between add.ts and update.ts. One
// shared implementation instead.
import { db } from '../db/client';
import type { ArticleKind, ArticleRef } from './articles';

// A product's variant picker (or a route's own hidden inputs) submits
// exactly one of itemId/kitId. Returns null when neither is present; pair
// the kind with its id via articles.ts's articleRef.
export function parseCartEntryKind(rawItemId: FormDataEntryValue | null, rawKitId: FormDataEntryValue | null): ArticleKind | null {
	if (rawItemId !== null) return 'item';
	if (rawKitId !== null) return 'kit';
	return null;
}

// True when the given item/kit is a live row belonging to a published
// product, not archived — i.e. actually addable to a cart right now. Used
// by add.ts unconditionally, and by update.ts only for a quantity > 0
// (removing a line, or zeroing it out, is always allowed regardless — see
// update.ts's own comment on why).
export async function isCartEntryAvailable(ref: ArticleRef): Promise<boolean> {
	if ('itemId' in ref) {
		const item = await db.query.items.findFirst({ where: (t, { eq }) => eq(t.id, ref.itemId), with: { product: true } });
		if (!item) return false;
		return !item.archived && item.product?.status === 'published';
	}
	const kit = await db.query.kits.findFirst({ where: (t, { eq }) => eq(t.id, ref.kitId), with: { product: true } });
	if (!kit) return false;
	return !kit.archived && kit.product?.status === 'published';
}
