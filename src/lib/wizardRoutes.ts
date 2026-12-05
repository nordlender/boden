// Request wiring for the /api/wizard/[kind]/* routes (archive, set-image,
// set-product) — kept out of wizardArticles.ts so that file stays a pure
// data layer with no URL segments, form field names or page paths.
import type { APIContext } from 'astro';
import type { ArticleKind } from './wizardArticles';
import { requireAdmin, isPositiveInteger } from './http';

interface ArticleRoute {
	kind: ArticleKind;
	// The selection form's checkbox field — ItemRow/KitRow name theirs
	// differently, and attributes/bulk.ts reads `itemIds` too.
	idsField: 'itemIds' | 'kitIds';
	// Where to land when the form carries no usable `redirectTo`.
	fallback: string;
}

const routes: Record<'items' | 'kits', ArticleRoute> = {
	items: { kind: 'item', idsField: 'itemIds', fallback: '/admin/products' },
	kits: { kind: 'kit', idsField: 'kitIds', fallback: '/admin/products' },
};

// Explicit comparison rather than `segment in routes` — a segment like
// "constructor" would otherwise resolve through Object.prototype.
export function articleRoute(segment: string | undefined): ArticleRoute | null {
	return segment === 'items' || segment === 'kits' ? routes[segment] : null;
}

/**
 * The shared preamble of every /api/wizard/[kind]/* route: admin gate, `kind`
 * segment lookup (404 for anything else), form body, and the selected ids.
 * Returns a Response to hand straight back, or what the route needs to go
 * on. `ids` may be empty — each route words its own 400, since it also
 * checks its own other fields.
 *
 * isPositiveInteger, not bare Number.isInteger, on the ids: Number(null) and
 * Number('') from a missing/blank entry coerce to 0, which isn't a real id —
 * see isPositiveInteger's doc comment.
 */
export async function readArticleRequest({
	locals,
	params,
	request,
}: Pick<APIContext, 'locals' | 'params' | 'request'>): Promise<Response | { route: ArticleRoute; form: FormData; ids: number[] }> {
	const forbidden = requireAdmin(locals);
	if (forbidden) return forbidden;

	const route = articleRoute(params.kind);
	if (!route) return new Response('Not found', { status: 404 });

	const form = await request.formData();
	const ids = form.getAll(route.idsField).map(Number).filter(isPositiveInteger);
	return { route, form, ids };
}

// Where to land after a write the publish rule had to act on: the same
// target plus ?unpublished=<ids>, which the catalogue turns into a notice
// naming each product and what blocks it (lib/productGuard.ts).
export function withUnpublishedNotice(target: string, origin: string, unpublished: { id: number }[]): string {
	if (unpublished.length === 0) return target;
	const url = new URL(target, origin);
	url.searchParams.set('unpublished', unpublished.map((product) => product.id).join(','));
	return url.pathname + url.search + url.hash;
}
