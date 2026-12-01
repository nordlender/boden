// Server-side parsing of the checkout form's mobile field (#421). The browser
// side (PhoneInput.astro, intl-tel-input) already validates and posts the
// picked country as `mobileCountry`, but the form can be posted without JS or
// forged, so /reservation/confirm and /api/orders/create both re-check here.
//
// libphonenumber-js's "max" metadata checks the number against each country's
// real numbering plan (not just its length), the same rules intl-tel-input's
// utils use in the browser, so the two agree on what's valid.
import { isSupportedCountry, parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';

// The picker's default — members are overwhelmingly on Norwegian numbers.
export const DEFAULT_PHONE_COUNTRY: CountryCode = 'NO';

export type MobileParseResult =
  // An empty field: mobile is optional on the order.
  | { ok: true; e164: null }
  | { ok: true; e164: string }
  | { ok: false };

// `raw` as typed (national like "912 34 567" or international like
// "+46 70 123 45 67"); `country` is the picker's ISO 3166-1 alpha-2 code,
// used only when the number has no +prefix. Unknown/missing countries fall
// back to DEFAULT_PHONE_COUNTRY.
export function parseMobile(raw: string | null | undefined, country?: string | null): MobileParseResult {
  const value = raw?.trim() ?? '';
  if (value === '') return { ok: true, e164: null };

  const code = country?.trim().toUpperCase() ?? '';
  const defaultCountry = isSupportedCountry(code) ? code : DEFAULT_PHONE_COUNTRY;
  const phone = parsePhoneNumberFromString(value, defaultCountry);
  if (!phone?.isValid() || phone.ext) return { ok: false };
  // Same as intl-tel-input's default allowedNumberTypes (MOBILE, FIXED_LINE —
  // which also covers numbers that could be either): no toll-free, premium,
  // pager etc. numbers, which a moderator can't reach a member on.
  const type = phone.getType();
  if (type && !ALLOWED_TYPES.has(type)) return { ok: false };
  return { ok: true, e164: phone.number };
}

const ALLOWED_TYPES = new Set(['MOBILE', 'FIXED_LINE', 'FIXED_LINE_OR_MOBILE']);

// An E.164 number in international format for display ("+47 912 34 567");
// anything unparseable is shown as stored.
export function formatMobile(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}
