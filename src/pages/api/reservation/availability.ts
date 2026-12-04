import type { APIRoute } from 'astro';
import { isPositiveInteger, json, jsonError, readJson, requireUser } from '../../../lib/http';
import { getCartLineAvailability, isValidDateRange, type ReservationLine } from '../../../lib/reservation';
import { getKitChildrenBulk, getValidKitIds, type KitChild } from '../../../lib/kits';


type LineInput = { key: string; itemId: number; quantity: number } | { key: string; kitId: number; quantity: number };

function isPositiveInt(value: unknown): value is number {
	return typeof value === 'number' && isPositiveInteger(value);
}

// The body is untrusted JSON, so a `lines` entry has to be proven to be one
// of the two shapes before anything dereferences it.
function isLineInput(line: unknown): line is LineInput {
	if (typeof line !== 'object' || line === null) return false;
	const { key, quantity, itemId, kitId } = line as Record<string, unknown>;
	if (typeof key !== 'string' || !isPositiveInt(quantity)) return false;
	return isPositiveInt(itemId) !== isPositiveInt(kitId);
}

// An archived kit, or one with an archived component, resolves to no
// requirements at all — getCartLineAvailability already reports an
// empty-requirements line as unavailable, matching what checkout would
// actually do with it (orders.ts's resolveOrderableEntries drops the same
// kit for the same reason via this same getValidKitIds check), rather than
// showing "available" here off stale/incomplete data.
function resolveItemRequirements(
	line: LineInput,
	childrenByKit: Map<number, KitChild[]>,
	validKitIds: Set<number>,
): { itemId: number; quantity: number }[] {
	if ('itemId' in line) {
		return [{ itemId: line.itemId, quantity: line.quantity }];
	}
	if (!validKitIds.has(line.kitId)) {
		return [];
	}
	return (childrenByKit.get(line.kitId) ?? []).map((child) => ({
		itemId: child.itemId,
		quantity: child.quantity * line.quantity,
	}));
}

// Per-cart-line (item or kit), date- and quantity-aware availability for a
// chosen [from, to] range — see src/lib/reservation.ts's
// getCartLineAvailability. Requires auth: this queries other members'
// orders (indirectly, via aggregated quantities only — no order details are
// returned).
export const POST: APIRoute = async ({ request, locals }) => {
	const authError = requireUser(locals);
	if (authError) return authError;

	const body = await readJson(request);
	if (!body) return jsonError('invalid_json', 400);

	const { from, to } = body;
	const rawLines = Array.isArray(body.lines) ? body.lines : [];
	const lineInputs = rawLines.filter(isLineInput);
	// Any malformed entry rejects the whole request, rather than being
	// dropped — a silently shorter result would misalign with the caller's lines.
	if (
		typeof from !== 'string' ||
		typeof to !== 'string' ||
		!isValidDateRange({ from, to }) ||
		lineInputs.length === 0 ||
		lineInputs.length !== rawLines.length
	) {
		return jsonError('invalid_request', 400);
	}

	const kitIds = lineInputs
		.filter((line): line is { key: string; kitId: number; quantity: number } => 'kitId' in line)
		.map((line) => line.kitId);
	const [childrenByKit, validKitIds] = await Promise.all([getKitChildrenBulk(kitIds), getValidKitIds(kitIds)]);

	const lines: ReservationLine[] = lineInputs.map((line) => ({
		key: line.key,
		itemRequirements: resolveItemRequirements(line, childrenByKit, validKitIds),
	}));

	const availabilities = getCartLineAvailability({ from, to }, lines);

	return json({ availabilities });
};
