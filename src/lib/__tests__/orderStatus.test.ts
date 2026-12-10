import { describe, expect, it } from 'vitest';
import { ORDER_STATUSES, RESERVING_STATUSES, isOrderStatus, isPickupPending, memberOrderAction } from '../orderStatus';
import { orders } from '../../db/schema';

describe('order status constants', () => {
	it('ORDER_STATUSES matches the schema enum', () => {
		expect([...ORDER_STATUSES]).toEqual([...orders.status.enumValues]);
	});
	it('only requested, scheduled and active orders hold stock (a cancelled one frees it)', () => {
		expect([...RESERVING_STATUSES]).toEqual(['requested', 'scheduled', 'active']);
	});
	it('isOrderStatus validates', () => {
		expect(isOrderStatus('scheduled')).toBe(true);
		expect(isOrderStatus('nope')).toBe(false);
		expect(isOrderStatus(null)).toBe(false);
	});
});

// One row per status: what a member may do with their own order, and whether
// the order page still shows pick-up time & place.
const STATUS_TABLE = [
	['requested', 'delete', true],
	['scheduled', 'cancel', true],
	['active', null, false],
	['returned', null, false],
	['rejected', null, false],
	['cancelled', null, false],
] as const;

describe.each(STATUS_TABLE)('a %s order', (status, action, pickupPending) => {
	it(`offers the member: ${action}`, () => {
		expect(memberOrderAction(status)).toBe(action);
	});
	it(`pick-up pending: ${pickupPending}`, () => {
		expect(isPickupPending(status)).toBe(pickupPending);
	});
});

it('the status table covers every order status', () => {
	expect(STATUS_TABLE.map(([status]) => status)).toEqual([...ORDER_STATUSES]);
});
