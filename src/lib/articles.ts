// An article is an item or a kit: whatever a product offers and a member can
// put in the cart (see AGENTS.md's terminology; a kit is a bundle of items,
// docs/schema.md). This is the one vocabulary for "an item or a kit", shared
// by the cart, orders, shop, availability calendars and admin catalogue.
// No db or Astro imports, so browser scripts can use it too.

export type ArticleKind = 'item' | 'kit';

/** Which item or kit: the shape cart entries and posted forms use. */
export type ArticleRef = { itemId: number } | { kitId: number };

/** An article plus how many of it, e.g. a cart line. */
export type ArticleEntry = ArticleRef & { quantity: number };

export function articleRef(kind: ArticleKind, id: number): ArticleRef {
	return kind === 'item' ? { itemId: id } : { kitId: id };
}

export function articleKind(ref: ArticleRef): ArticleKind {
	return 'itemId' in ref ? 'item' : 'kit';
}

/**
 * `item:<id>` / `kit:<id>`: one string identity for an article, keeping an
 * item and a kit with the same numeric id apart. Used as map keys and in
 * data-* attributes (cart and reservation rows, the shop's variant picker and
 * availability calendars), so server and browser always agree on it.
 */
export function articleKey(ref: ArticleRef): string;
export function articleKey(kind: ArticleKind, id: number): string;
export function articleKey(refOrKind: ArticleRef | ArticleKind, id?: number): string {
	if (typeof refOrKind === 'string') return `${refOrKind}:${id}`;
	return 'itemId' in refOrKind ? `item:${refOrKind.itemId}` : `kit:${refOrKind.kitId}`;
}
