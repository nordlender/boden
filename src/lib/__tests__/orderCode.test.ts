import { describe, it, expect } from 'vitest';
import { generateOrderCode, isOrderCodeFormat } from '../orderCode';

// Randomised, so each role draws a batch and every code in it is checked.
const SAMPLES = 50;

describe('generateOrderCode', () => {
	it.each([
		['member', 'M'],
		['admin', 'A'],
		['board', 'B'],
		['moderator', 'I'], // instructor
	] as const)('gives a %s a valid code ending in %s, with no 0/O or 1/I in its random part', (role, letter) => {
		for (let i = 0; i < SAMPLES; i++) {
			const code = generateOrderCode(role);
			expect(isOrderCodeFormat(code)).toBe(true);
			expect(code.at(-1)).toBe(letter);
			// The fixed 5th character legitimately can be 'I' (moderator); only
			// the two random digits and two random letters must avoid the pairs.
			expect(code.slice(0, 4)).not.toMatch(/[01IO]/);
		}
	});
});

describe('isOrderCodeFormat', () => {
	it.each(['23AB', '23ABMM', '23abm', '23ABX', '03ABM', '23OBM', 'AB23M', '#23ABM', ''])('rejects %j', (code) => {
		expect(isOrderCodeFormat(code)).toBe(false);
	});
});
