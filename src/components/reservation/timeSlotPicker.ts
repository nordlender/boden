// Client logic for TimeSlotPicker.astro: the member's pick-up and return
// times for the chosen dates. Each section lists that day's pick-up windows
// (time + place) with their 15-minute slots as radio chips; the member picks
// one per section. Slots that already started today aren't offered, and on a
// same-day rental return slots at or before the pick-up time are disabled.
// After every change the root dispatches a bubbling `time-slots-change`
// event, so the surrounding form (the /reservation checkout form, or the
// reschedule modal) can copy the times into its request and gate its submit
// button on `valid`.
import { formatDateDisplay, timeNowOslo } from '../../lib/dates';
import { formatPickupWindow, type PickupWindowDisplay } from '../../lib/pickupWindowFormat';
import { chipBaseClasses } from '../../lib/button-styles';
import { hasSlotPassed, orderSlotErrorMessage, slotsInWindow, validateOrderSlots, type SlotKind } from '../../lib/timeSlots';

export interface TimeSlotsChangeDetail {
	valid: boolean;
	pickup: string | null;
	return: string | null;
	// Why `valid` is false once both times are chosen; empty otherwise.
	message: string;
}

interface InitialSlots {
	fromDate: string;
	toDate: string;
	pickup: string;
	return: string;
}

// A visually hidden radio plus a shared pill chip (chipBaseClasses) as its
// visible face; only the selected/focus/disabled states (peer-*) are added.
const chipClasses = `${chipBaseClasses} tabular cursor-pointer justify-center border-border-strong text-text hover:border-border-interactive hover:bg-bg-subtle peer-checked:border-selected peer-checked:bg-selected peer-checked:text-on-selected peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus-ring peer-disabled:cursor-not-allowed peer-disabled:border-border peer-disabled:text-disabled-text peer-disabled:hover:bg-transparent motion-reduce:transition-none`;

let pickerCount = 0;

export function initTimeSlotPicker(root: HTMLElement): void {
	const windowsByDate: Record<string, PickupWindowDisplay[]> = JSON.parse(root.dataset.windows ?? '{}');
	const initial: InitialSlots | null = root.dataset.initial ? JSON.parse(root.dataset.initial) : null;
	// The calendar's `reservation-range-change` bubbles up to this scope.
	const scope: HTMLElement | Document = root.closest<HTMLElement>('[data-time-slots-scope]') ?? document;
	const messageEl = root.querySelector<HTMLElement>('[data-time-slots-message]');
	// Unique per picker, so two pickers on a page don't share radio groups.
	const id = ++pickerCount;
	const names: Record<SlotKind, string> = { pickup: `time-slot-${id}-pickup`, return: `time-slot-${id}-return` };

	const dates: Record<SlotKind, string | undefined> = { pickup: undefined, return: undefined };
	const section = (kind: SlotKind) => root.querySelector<HTMLElement>(`[data-time-slots-section="${kind}"]`)!;
	const radios = (kind: SlotKind) => [...section(kind).querySelectorAll<HTMLInputElement>('input[type="radio"]')];
	const selected = (kind: SlotKind) => radios(kind).find((radio) => radio.checked)?.value ?? null;

	// Same-day rental: the return time must come after the pick-up time.
	function syncReturnLimits() {
		const pickup = selected('pickup');
		const sameDay = dates.pickup !== undefined && dates.pickup === dates.return;
		for (const radio of radios('return')) {
			radio.disabled = sameDay && pickup !== null && radio.value <= pickup;
			if (radio.disabled) radio.checked = false;
		}
	}

	function emit() {
		syncReturnLimits();
		const pickup = selected('pickup');
		const ret = selected('return');
		let detail: TimeSlotsChangeDetail = { valid: false, pickup, return: ret, message: '' };
		if (dates.pickup && dates.return && pickup && ret) {
			const result = validateOrderSlots(
				{ pickup, return: ret },
				{ fromDate: dates.pickup, toDate: dates.return },
				{ pickup: windowsByDate[dates.pickup] ?? [], return: windowsByDate[dates.return] ?? [] },
				timeNowOslo(),
			);
			detail = result.ok ? { ...detail, valid: true } : { ...detail, message: orderSlotErrorMessage(result.detail) };
		}
		if (messageEl) {
			messageEl.textContent = detail.message;
			messageEl.hidden = detail.message === '';
		}
		root.dispatchEvent(new CustomEvent<TimeSlotsChangeDetail>('time-slots-change', { bubbles: true, detail }));
	}

	function chip(kind: SlotKind, time: string, checked: boolean): HTMLLabelElement {
		const label = document.createElement('label');
		const radio = document.createElement('input');
		radio.type = 'radio';
		radio.name = names[kind];
		radio.value = time;
		radio.checked = checked;
		radio.className = 'peer sr-only';
		const face = document.createElement('span');
		face.className = chipClasses;
		face.textContent = time;
		label.append(radio, face);
		return label;
	}

	// One group per window: its time + place, then its slots not yet passed.
	// A slot two windows share is listed under the first only.
	function renderSection(kind: SlotKind, date: string, preselect: string | null) {
		const el = section(kind);
		el.querySelector<HTMLElement>('[data-time-slots-date]')!.textContent = `· ${formatDateDisplay(date, { weekday: true })}`;
		const now = timeNowOslo();
		const shown = new Set<string>();
		const groups = (windowsByDate[date] ?? []).flatMap((window) => {
			const slots = slotsInWindow(window).filter((time) => !shown.has(time) && !hasSlotPassed(date, time, now));
			if (slots.length === 0) return [];
			slots.forEach((time) => shown.add(time));
			const group = document.createElement('div');
			group.className = 'flex flex-col gap-snug';
			const caption = document.createElement('p');
			caption.className = 'tabular text-xs text-text-muted';
			caption.textContent = formatPickupWindow(window);
			const chips = document.createElement('div');
			chips.className = 'flex flex-wrap gap-snug';
			chips.append(...slots.map((time) => chip(kind, time, time === preselect)));
			group.append(caption, chips);
			return [group];
		});
		el.querySelector<HTMLElement>('[data-time-slots-windows]')!.replaceChildren(...groups);
		const empty = el.querySelector<HTMLElement>('[data-time-slots-empty]')!;
		empty.hidden = groups.length > 0;
		empty.textContent = 'No times are left on this day. Choose another date.';
	}

	function setDates(from: string | undefined, to: string | undefined) {
		if (!from || !to) {
			dates.pickup = undefined;
			dates.return = undefined;
			root.hidden = true;
			emit();
			return;
		}
		// A chosen time belongs to its date: keep a section while its date is
		// unchanged, start it over when the date changes.
		for (const [kind, date] of [['pickup', from], ['return', to]] as const) {
			if (dates[kind] === date) continue;
			dates[kind] = date;
			const initialDate = kind === 'pickup' ? initial?.fromDate : initial?.toDate;
			renderSection(kind, date, initial && initialDate === date ? initial[kind] : null);
		}
		root.hidden = false;
		emit();
	}

	root.addEventListener('change', emit);
	scope.addEventListener('reservation-range-change', (event) => {
		const { from, to } = (event as CustomEvent<{ from?: string; to?: string }>).detail;
		setDates(from, to);
	});

	// Deferred so listeners registered by later scripts (the reschedule
	// modal's) see the initial state.
	if (initial) setTimeout(() => setDates(initial.fromDate, initial.toDate), 0);
}
