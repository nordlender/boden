// HH:MM (24h) time ranges for pick-up windows. Client-safe (no db import), so
// the pick-up day forms and the API routes share one rule.
//
// A range never runs past midnight (#390): end must be strictly after start.
// getUpcomingPickupWindows hides a window once today's clock passes its
// endTime, so a 22:00-00:00 row would be hidden all day. The DB enforces the
// same rule with pickup_days_time_range_valid / pickup_recurring_rules_time_range_valid.

const TIME_FORMAT = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeString(value: string): boolean {
	return TIME_FORMAT.test(value);
}

export function isValidTimeRange(startTime: string, endTime: string): boolean {
	return isValidTimeString(startTime) && isValidTimeString(endTime) && endTime > startTime;
}

export const TIME_RANGE_ERROR = "End time must be after the start time — pick-up windows can't run past midnight.";

// Live inline feedback for a start/end <input type="time"> pair: once both
// are filled in and the end isn't after the start, the end input is marked
// invalid (customValidity + aria-invalid) and `message` is shown. Returns a
// check function for submit handlers; true when the range is fine *or* still
// incomplete (the inputs' own `required` covers empty fields).
export function bindTimeRangeValidation(start: HTMLInputElement, end: HTMLInputElement, message: HTMLElement | null): () => boolean {
	if (message) {
		message.id ||= `time-range-error-${Math.random().toString(36).slice(2)}`;
		end.setAttribute('aria-describedby', message.id);
	}
	const check = () => {
		const bad = Boolean(start.value && end.value) && !isValidTimeRange(start.value, end.value);
		end.setCustomValidity(bad ? TIME_RANGE_ERROR : '');
		if (bad) end.setAttribute('aria-invalid', 'true');
		else end.removeAttribute('aria-invalid');
		if (message) {
			message.textContent = bad ? TIME_RANGE_ERROR : '';
			message.toggleAttribute('hidden', !bad);
		}
		return !bad;
	};
	for (const input of [start, end]) {
		input.addEventListener('input', check);
		input.addEventListener('change', check);
	}
	check();
	return check;
}
