import { describe, it, expect } from 'vitest';
import { formatMobile, parseMobile } from '../phone';

describe('parseMobile', () => {
	it('treats an empty or missing field as no mobile', () => {
		expect(parseMobile('')).toEqual({ ok: true, e164: null });
		expect(parseMobile('   ')).toEqual({ ok: true, e164: null });
		expect(parseMobile(null)).toEqual({ ok: true, e164: null });
		expect(parseMobile(undefined, 'se')).toEqual({ ok: true, e164: null });
	});

	it('reads a national number as Norwegian by default', () => {
		expect(parseMobile('912 34 567')).toEqual({ ok: true, e164: '+4791234567' });
		expect(parseMobile('91234567', '')).toEqual({ ok: true, e164: '+4791234567' });
	});

	it('reads a national number in the picked country', () => {
		expect(parseMobile('070-123 45 67', 'se')).toEqual({ ok: true, e164: '+46701234567' });
		expect(parseMobile('07400 123456', 'GB')).toEqual({ ok: true, e164: '+447400123456' });
	});

	it('lets a +prefix win over the picked country', () => {
		expect(parseMobile('+47 912 34 567', 'se')).toEqual({ ok: true, e164: '+4791234567' });
	});

	it('falls back to Norway for an unknown country code', () => {
		expect(parseMobile('91234567', 'xx')).toEqual({ ok: true, e164: '+4791234567' });
	});

	it('rejects numbers that are not valid in their country', () => {
		expect(parseMobile('123')).toEqual({ ok: false });
		expect(parseMobile('9123456789012')).toEqual({ ok: false });
		expect(parseMobile('not a number')).toEqual({ ok: false });
		// Right length for Norway, but no Norwegian numbers start with 0.
		expect(parseMobile('01234567')).toEqual({ ok: false });
	});

	it('accepts landlines but not toll-free numbers or extensions', () => {
		expect(parseMobile('22 12 34 56')).toEqual({ ok: true, e164: '+4722123456' });
		expect(parseMobile('800 12 345')).toEqual({ ok: false });
		expect(parseMobile('22 12 34 56 ext. 12')).toEqual({ ok: false });
	});
});

describe('formatMobile', () => {
	it('formats E.164 internationally', () => {
		expect(formatMobile('+4791234567')).toBe('+47 912 34 567');
	});

	it('shows an unparseable value as stored', () => {
		expect(formatMobile('garbage')).toBe('garbage');
	});
});
