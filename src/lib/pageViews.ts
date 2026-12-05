// Cookieless page-view counting for /admin/stats, the way Plausible and
// Fathom count visitors: nothing is stored on or read from the visitor's
// device, and nothing kept identifies them.
//
// - `views`: every counted request for the page.
// - `visitors`: each visitor once per day. A visitor is sha256(daily salt +
//   path + IP + user agent). The salt is random, lives only in this process's
//   memory and is replaced when the Oslo day changes, so a hash can't be
//   recomputed or linked to the next day's. Hashes are kept only to dedupe
//   within the day; earlier days' rows are deleted on the first view of a new
//   day. A server restart draws a fresh salt, so a visitor seen before and
//   after a restart on the same day counts twice: a small overcount we accept.
//
// The shop grid records from its server island (components/shop/ShopGrid.astro),
// which the browser fetches with JavaScript, so crawlers that don't run JS
// are never counted. Known bots, prefetches and staff are skipped as well.
import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gte, lt, lte, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { pageViewVisitors, pageViews } from '../db/schema';
import { todayIsoInOslo } from './dates';

/** The paths we count. Only the shop grid for now. */
export const TRACKED_PATHS = { shopGrid: '/' } as const;

const BOT_PATTERN = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|curl|wget|python-requests|httpclient/i;

/** True for requests that shouldn't count: bots, prefetches, missing UA. */
export function isUncountedRequest(headers: Headers): boolean {
	const ua = headers.get('user-agent') ?? '';
	if (!ua || BOT_PATTERN.test(ua)) return true;
	const purpose = headers.get('sec-purpose') ?? headers.get('purpose') ?? '';
	return /prefetch|prerender/i.test(purpose);
}

/** The client's IP: the first X-Forwarded-For hop behind a proxy, else the socket address. */
export function clientIp(headers: Headers, socketAddress: string | undefined): string {
	const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
	return forwarded || socketAddress || '';
}

let salt: { day: string; value: string } | null = null;

/** Today's salt, drawn fresh when the day changes. Exported for tests. */
export function dailySalt(day: string): string {
	if (!salt || salt.day !== day) salt = { day, value: randomBytes(32).toString('hex') };
	return salt.value;
}

export function visitorHash(day: string, path: string, ip: string, userAgent: string): string {
	return createHash('sha256').update(`${dailySalt(day)}|${path}|${ip}|${userAgent}`).digest('hex');
}

export interface PageViewHit {
	path: string;
	ip: string;
	userAgent: string;
	/** Oslo YYYY-MM-DD; defaults to today. */
	day?: string;
}

/** Counts one view, and one visitor if this visitor hasn't been seen on this path today. */
export function recordPageView(hit: PageViewHit): void {
	const day = hit.day ?? todayIsoInOslo();
	const hash = visitorHash(day, hit.path, hit.ip, hit.userAgent);
	db.transaction((tx) => {
		tx.delete(pageViewVisitors).where(lt(pageViewVisitors.day, day)).run();
		const fresh = tx
			.insert(pageViewVisitors)
			.values({ day, path: hit.path, hash })
			.onConflictDoNothing()
			.run().changes > 0;
		tx.insert(pageViews)
			.values({ day, path: hit.path, views: 1, visitors: fresh ? 1 : 0 })
			.onConflictDoUpdate({
				target: [pageViews.day, pageViews.path],
				set: {
					views: sql`${pageViews.views} + 1`,
					visitors: sql`${pageViews.visitors} + ${fresh ? 1 : 0}`,
				},
			})
			.run();
	});
}

export interface DailyPageViews {
	day: string;
	views: number;
	visitors: number;
}

/** Per-day counts for `path` with day in [from, to] (inclusive); days with no views are absent. */
export function listDailyPageViews(path: string, from: string, to: string): DailyPageViews[] {
	return db
		.select({ day: pageViews.day, views: pageViews.views, visitors: pageViews.visitors })
		.from(pageViews)
		.where(and(eq(pageViews.path, path), gte(pageViews.day, from), lte(pageViews.day, to)))
		.orderBy(pageViews.day)
		.all();
}
