// The row state behind SelectedPickupDaysForm.astro, kept apart from its DOM
// work so it can be tested (like reservationFormState.ts). The rows, not the
// calendar's `.value`, are what gets submitted: a moderator can offer more
// than one time window on a day, so a date can have several rows, while the
// calendar only knows selected/unselected. The calendar is a derived view of
// "does this date still have at least one row": see syncDates and remove.

export interface PickupDayFields {
	date: string;
	startTime: string;
	endTime: string;
	where: string;
}

export interface SelectedRow extends PickupDayFields {
	key: string;
}

/** A row is ready to submit once both times are set (end after start) and "Where" isn't blank. */
export function isCompleteDay(day: PickupDayFields): boolean {
	return Boolean(day.startTime && day.endTime && day.where.trim() && day.endTime > day.startTime);
}

export class SelectedPickupDays {
	// Insertion order; `rows` sorts by date on read.
	#rows: SelectedRow[] = [];
	#nextKey = 0;

	/** By date; rows sharing a date keep the order they were added in. */
	get rows(): readonly SelectedRow[] {
		return [...this.#rows].sort((a, b) => a.date.localeCompare(b.date));
	}

	/** The distinct dates that have rows, sorted: what the calendar should show selected. */
	dates(): string[] {
		return [...new Set(this.#rows.map((row) => row.date))].sort((a, b) => a.localeCompare(b));
	}

	/**
	 * Follow a user's click on the calendar: a newly selected date gets its
	 * first (blank) row, and a deselected date loses every row, including
	 * extra time windows added with addTime.
	 */
	syncDates(selected: Iterable<string>): void {
		const wanted = new Set(selected);
		const current = new Set(this.#rows.map((row) => row.date));
		for (const date of wanted) {
			if (!current.has(date)) this.#add(date);
		}
		this.#rows = this.#rows.filter((row) => wanted.has(row.date));
	}

	/** "Add another time for this day": a second (blank) row on the same date. */
	addTime(date: string): void {
		this.#add(date);
	}

	/** Removes one row. True when that was its date's last row, so the calendar should deselect it. */
	remove(key: string): boolean {
		const removed = this.#rows.find((row) => row.key === key);
		this.#rows = this.#rows.filter((row) => row.key !== key);
		return removed !== undefined && !this.#rows.some((row) => row.date === removed.date);
	}

	/** Store what's typed in a row's inputs. */
	update(key: string, fields: Pick<PickupDayFields, 'startTime' | 'endTime' | 'where'>): void {
		const row = this.#rows.find((r) => r.key === key);
		if (row) Object.assign(row, fields);
	}

	/** The rows as POST /api/moderator/pickup-days takes them, or null if any isn't complete. */
	toSubmission(): PickupDayFields[] | null {
		const days = this.rows.map(({ date, startTime, endTime, where }) => ({ date, startTime, endTime, where }));
		return days.every(isCompleteDay) ? days : null;
	}

	#add(date: string): void {
		this.#rows.push({ key: `row-${this.#nextKey++}`, date, startTime: '', endTime: '', where: '' });
	}
}
