// Warnings for the admin hub's "Needs attention" panel
// (src/pages/admin/index.astro). Every warning is *derived on read* from
// data that already exists — nothing is stored, acknowledged or snoozed
// yet. This is the first slice of the warning system proposed in the GitHub
// issue linked from the admin hub PR: the `Warning` shape is meant to stay
// when rules move to a stored/evaluated model, so the panel won't change.
//
// Rules, by area:
//   orders   return-overdue    urgent   active, return date passed
//            pickup-missed     warning  scheduled, pick-up date passed
//            request-unreviewed warning requested, pick-up day reached
//            handed-out-short  notice   active, fewer handed out than requested
//            member-status     notice   requested, unpaid fees / not a member
//   units    out-of-service    warning  per item with out-of-service units
//   items    none-on-shelf     warning  items with no active unit (aggregated)
//            needs-product     notice   items not assigned to a product (aggregated)
//   products empty-product     notice   products with no items or sets (aggregated)
//            no-image          notice   published product without a thumbnail
import { and, asc, count, eq, inArray, isNull, lte } from 'drizzle-orm';
import { db } from '../db/client';
import { items, orders, products, sets, units } from '../db/schema';
import { activeUnitCount } from './units';
import { formatDateShort, todayIsoInOslo } from './dates';

export const WARNING_SEVERITIES = ['urgent', 'warning', 'notice'] as const;
export type WarningSeverity = (typeof WARNING_SEVERITIES)[number];

export const WARNING_AREAS = ['orders', 'units', 'items', 'products'] as const;
export type WarningArea = (typeof WARNING_AREAS)[number];

export const WARNING_AREA_LABELS: Record<WarningArea, string> = {
	orders: 'Order',
	units: 'Units',
	items: 'Items',
	products: 'Products',
};

export const WARNING_SEVERITY_LABELS: Record<WarningSeverity, string> = {
	urgent: 'Urgent',
	warning: 'Warning',
	notice: 'Notice',
};

export interface Warning {
	/** Stable per subject, e.g. "return-overdue:order:12" — the future ack/snooze key. */
	id: string;
	rule: string;
	severity: WarningSeverity;
	area: WarningArea;
	title: string;
	detail: string;
	/** Where the reader fixes it — admin or moderator pages, per `WarningAudience`. */
	href: string;
}

/**
 * Who the list is for. Admins get every rule, linked to /admin pages.
 * Moderators get only the order rules (pick-up, return and review problems
 * are theirs to act on), linked to the /moderator flow; see issue #445.
 */
export type WarningAudience = 'admin' | 'moderator';

type OrderRef = { id: number; orderCode: string };

// Where an order rule's warning gets fixed. Moderators land on the step
// that fixes it: review a request, take back an overdue rental, or the
// order page (/moderator/retrieve/[id]) for a missed pick-up or a rental
// handed out short, which isn't due back yet. Admins always get the order
// detail.
function orderHref(rule: string, order: OrderRef, audience: WarningAudience): string {
	if (audience === 'admin') return `/admin/orders/${order.orderCode}`;
	switch (rule) {
		case 'pickup-missed':
		case 'handed-out-short':
			return `/moderator/retrieve/${order.id}`;
		case 'return-overdue':
			return `/moderator/return/${order.id}`;
		default:
			return `/moderator/review/${order.orderCode}`;
	}
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function orderWarnings(today: string, audience: WarningAudience): Promise<Warning[]> {
	const rows = await db.query.orders.findMany({
		where: inArray(orders.status, ['requested', 'scheduled', 'active']),
		// Earliest pick-up first, so within a severity the longest-standing
		// problem leads; id breaks ties deterministically.
		orderBy: [asc(orders.fromDate), asc(orders.id)],
		columns: {
			id: true,
			orderCode: true,
			status: true,
			fromDate: true,
			toDate: true,
			contactName: true,
			hasUnpaidFees: true,
			userIsMember: true,
		},
		with: {
			user: { columns: { name: true } },
			orderItems: { columns: { requestedQuantity: true, retrievedQuantity: true } },
		},
	});

	const warnings: Warning[] = [];
	for (const order of rows) {
		const who = order.user?.name || order.contactName || 'Unknown member';
		const base = (rule: string) => ({ id: `${rule}:order:${order.id}`, rule, area: 'orders' as const, href: orderHref(rule, order, audience) });

		if (order.status === 'active' && order.toDate < today) {
			warnings.push({
				...base('return-overdue'),
				severity: 'urgent',
				title: `Return overdue · ${order.orderCode}`,
				detail: `Was due back ${formatDateShort(order.toDate)} · ${who}`,
			});
		}
		if (order.status === 'active') {
			const short = order.orderItems.reduce(
				(sum, line) => sum + (line.retrievedQuantity !== null && line.retrievedQuantity < line.requestedQuantity ? line.requestedQuantity - line.retrievedQuantity : 0),
				0,
			);
			if (short > 0) {
				warnings.push({
					...base('handed-out-short'),
					severity: 'notice',
					title: `Handed out short · ${order.orderCode}`,
					detail: `${plural(short, 'piece')} fewer than requested · ${who}`,
				});
			}
		}
		if (order.status === 'scheduled' && order.fromDate < today) {
			warnings.push({
				...base('pickup-missed'),
				severity: 'warning',
				title: `Not picked up · ${order.orderCode}`,
				detail: `Pick-up was ${formatDateShort(order.fromDate)} · ${who}`,
			});
		}
		if (order.status === 'requested' && order.fromDate <= today) {
			warnings.push({
				...base('request-unreviewed'),
				severity: 'warning',
				title: `Not reviewed · ${order.orderCode}`,
				detail: `${order.fromDate === today ? 'Pick-up is today' : `Pick-up was ${formatDateShort(order.fromDate)}`} · ${who}`,
			});
		}
		if (order.status === 'requested' && (order.hasUnpaidFees === true || order.userIsMember === false)) {
			const reasons = [order.userIsMember === false && 'not a member', order.hasUnpaidFees === true && 'unpaid fees'].filter(Boolean).join(', ');
			warnings.push({
				...base('member-status'),
				severity: 'notice',
				title: `Check membership · ${order.orderCode}`,
				detail: `${who}: ${reasons}`,
			});
		}
	}
	return warnings;
}

async function unitWarnings(): Promise<Warning[]> {
	const rows = await db
		.select({ itemId: units.itemId, itemName: items.name, n: count() })
		.from(units)
		.innerJoin(items, eq(items.id, units.itemId))
		.where(and(eq(units.status, 'out_of_service'), eq(items.archived, false)))
		.groupBy(units.itemId, items.name);

	return rows.map((row) => ({
		id: `out-of-service:item:${row.itemId}`,
		rule: 'out-of-service',
		severity: 'warning',
		area: 'units',
		title: `${plural(row.n, 'unit')} out of service`,
		detail: `${row.itemName} · inspect, then return to service or retire`,
		href: `/admin/items/${row.itemId}/units`,
	}));
}

async function itemWarnings(): Promise<Warning[]> {
	const live = eq(items.archived, false);
	const [emptyShelf] = await db
		.select({ n: count() })
		.from(items)
		.where(and(live, lte(activeUnitCount(items.id), 0)));
	const [unassigned] = await db
		.select({ n: count() })
		.from(items)
		.where(and(live, isNull(items.productId)));

	const warnings: Warning[] = [];
	if (emptyShelf && emptyShelf.n > 0) {
		warnings.push({
			id: 'none-on-shelf',
			rule: 'none-on-shelf',
			severity: 'warning',
			area: 'items',
			title: `${plural(emptyShelf.n, 'item')} with none on the shelf`,
			detail: 'No active units, so members see them as unavailable',
			href: '/admin/items?show=empty',
		});
	}
	if (unassigned && unassigned.n > 0) {
		warnings.push({
			id: 'needs-product',
			rule: 'needs-product',
			severity: 'notice',
			area: 'items',
			title: `${plural(unassigned.n, 'item')} ${unassigned.n === 1 ? 'needs' : 'need'} a product`,
			detail: 'Not shown in the shop until assigned',
			href: '/admin/items?show=unassigned',
		});
	}
	return warnings;
}

async function productWarnings(): Promise<Warning[]> {
	const all = await db
		.select({ id: products.id, title: products.title, status: products.status, thumbnail: products.thumbnailImageUrl })
		.from(products);
	const withItems = new Set(
		(await db.selectDistinct({ id: items.productId }).from(items).where(eq(items.archived, false))).map((r) => r.id),
	);
	const withSets = new Set(
		(await db.selectDistinct({ id: sets.productId }).from(sets).where(eq(sets.archived, false))).map((r) => r.id),
	);

	const warnings: Warning[] = [];
	const empty = all.filter((p) => !withItems.has(p.id) && !withSets.has(p.id));
	if (empty.length > 0) {
		warnings.push({
			id: 'empty-product',
			rule: 'empty-product',
			severity: 'notice',
			area: 'products',
			title: `${plural(empty.length, 'product')} with nothing in ${empty.length === 1 ? 'it' : 'them'}`,
			detail: empty.length <= 3 ? empty.map((p) => p.title).join(', ') : `${empty.slice(0, 2).map((p) => p.title).join(', ')} and ${empty.length - 2} more`,
			href: '/admin/products',
		});
	}
	for (const product of all) {
		if (product.status === 'published' && !product.thumbnail) {
			warnings.push({
				id: `no-image:product:${product.id}`,
				rule: 'no-image',
				severity: 'notice',
				area: 'products',
				title: `No image · ${product.title}`,
				detail: 'Published, but shows a blank tile in the shop',
				href: `/admin/products/${product.id}/edit`,
			});
		}
	}
	return warnings;
}

/** Most severe first, then by area (orders, units, items, products), keeping each rule's own order. */
export function sortWarnings(warnings: Warning[]): Warning[] {
	return warnings
		.map((warning, index) => ({ warning, index }))
		.sort(
			(a, b) =>
				WARNING_SEVERITIES.indexOf(a.warning.severity) - WARNING_SEVERITIES.indexOf(b.warning.severity) ||
				WARNING_AREAS.indexOf(a.warning.area) - WARNING_AREAS.indexOf(b.warning.area) ||
				a.index - b.index,
		)
		.map(({ warning }) => warning);
}

export function countBySeverity(warnings: Warning[]): Record<WarningSeverity, number> {
	const counts: Record<WarningSeverity, number> = { urgent: 0, warning: 0, notice: 0 };
	for (const warning of warnings) counts[warning.severity] += 1;
	return counts;
}

export async function listWarnings(today: string = todayIsoInOslo(), audience: WarningAudience = 'admin'): Promise<Warning[]> {
	if (audience === 'moderator') return sortWarnings(await orderWarnings(today, 'moderator'));
	const groups = await Promise.all([orderWarnings(today, 'admin'), unitWarnings(), itemWarnings(), productWarnings()]);
	return sortWarnings(groups.flat());
}

