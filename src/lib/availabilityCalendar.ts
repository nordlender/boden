// Data for <AvailabilityCalendar>: how many of each of a product's variants
// are available on each of the next CALENDAR_DAYS days, from
// src/lib/availability.ts's per-day model.
import { db } from '../db/client';
import { getDailyAvailability, getStockCounts, setDailyAvailability } from './availability';
import { getKitChildrenBulk } from './kits';
import { todayIsoInOslo } from './dates';
import { articleKey, type ArticleKind } from './articles';

// Four weeks, starting today.
export const CALENDAR_DAYS = 28;

export interface ArticleCalendar {
	kind: ArticleKind;
	// articleKey ("item:<id>" / "kit:<id>") — matches VariantPicker's data-selected-variant.
	key: string;
	// Units (or whole kits) available per day, index 0 = `start`. Never negative.
	daily: number[];
	// The most that could ever be available (stockCount, or whole kits).
	total: number;
}

/** Calendars for every non-archived variant of a product, starting today. */
export async function getProductArticleCalendars(productId: number): Promise<{ start: string; calendars: ArticleCalendar[] }> {
	const start = todayIsoInOslo();
	const [itemRows, kitRows] = await Promise.all([
		db.query.items.findMany({ where: (t, { and, eq }) => and(eq(t.productId, productId), eq(t.archived, false)), columns: { id: true } }),
		db.query.kits.findMany({ where: (t, { and, eq }) => and(eq(t.productId, productId), eq(t.archived, false)), columns: { id: true } }),
	]);

	const componentsByKit = await getKitChildrenBulk(kitRows.map((s) => s.id));
	const allItemIds = [...itemRows.map((i) => i.id), ...[...componentsByKit.values()].flat().map((c) => c.itemId)];
	const daily = getDailyAvailability(allItemIds, start, CALENDAR_DAYS, { today: start });
	const stock = getStockCounts(allItemIds);

	const calendars: ArticleCalendar[] = [
		...itemRows.map((item) => ({
			kind: 'item' as const,
			key: articleKey('item', item.id),
			daily: (daily.get(item.id) ?? []).map((n) => Math.max(0, n)),
			total: stock.get(item.id) ?? 0,
		})),
		...kitRows.map((kit) => {
			const components = componentsByKit.get(kit.id) ?? [];
			const totalDaily = new Map(components.map((c) => [c.itemId, new Array<number>(CALENDAR_DAYS).fill(stock.get(c.itemId) ?? 0)]));
			return {
				kind: 'kit' as const,
				key: articleKey('kit', kit.id),
				daily: setDailyAvailability(components, daily, CALENDAR_DAYS),
				total: setDailyAvailability(components, totalDaily, 1)[0],
			};
		}),
	];
	return { start, calendars };
}
