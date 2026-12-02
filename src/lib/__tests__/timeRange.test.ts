import { describe, it, expect } from 'vitest';
import { isValidTimeRange } from '../timeRange';

describe('isValidTimeRange', () => {
	it('accepts a same-day range with end after start', () => {
		expect(isValidTimeRange('18:00', '20:00')).toBe(true);
		expect(isValidTimeRange('00:00', '23:59')).toBe(true);
		expect(isValidTimeRange('09:59', '10:00')).toBe(true);
	});

	it('rejects overnight ranges and zero-length ranges (#390)', () => {
		expect(isValidTimeRange('22:00', '00:00')).toBe(false);
		expect(isValidTimeRange('23:00', '01:00')).toBe(false);
		expect(isValidTimeRange('18:00', '18:00')).toBe(false);
	});

	it('rejects malformed times', () => {
		expect(isValidTimeRange('9:00', '10:00')).toBe(false);
		expect(isValidTimeRange('18:00', '24:00')).toBe(false);
		expect(isValidTimeRange('', '10:00')).toBe(false);
	});
});
