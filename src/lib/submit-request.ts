// The one client-side "send, then reload or show the error" flow used by
// fetch-backed forms and buttons: disable the button, clear the old error,
// send, then on success run `onSuccess` (default: reload the page) and
// leave the button disabled, so it can't be sent twice while the page
// reloads or navigates. On failure, show the error and re-enable the button.
// Callers: unit-forms.ts, action-popover-confirm.ts, ChangeOrderLink,
// RecurringPickupDayForm and SelectedPickupDaysForm.

/** Shows `message`, or clears the error when it's null. */
export type ShowError = (message: string | null) => void;

/** ShowError for an element that's hidden via the `hidden` attribute when there's no error. */
export function hiddenAttributeError(el: HTMLElement | null): ShowError {
	return (message) => {
		if (!el) return;
		if (message === null) {
			el.setAttribute('hidden', '');
			return;
		}
		el.textContent = message;
		el.removeAttribute('hidden');
	};
}

export interface SubmitRequestOptions {
	url: string;
	method?: 'POST' | 'PATCH' | 'DELETE';
	/** FormData is sent as-is; anything else is sent as JSON. Omit for no body. */
	body?: unknown;
	headers?: Record<string, string>;
	button?: HTMLButtonElement | null;
	showError: ShowError;
	/** Message for a non-ok response: fixed, or built from the parsed JSON body ({} when there isn't one). */
	errorMessage: string | ((body: Record<string, unknown>, res: Response) => string);
	/** Message when the request itself fails. Defaults to errorMessage when that's a string. */
	networkError?: string;
	onSuccess?: (res: Response) => void;
}

const GENERIC_NETWORK_ERROR = 'Something went wrong. Please try again.';

/** Resolves true when the request succeeded (and onSuccess ran). */
export async function submitRequest(options: SubmitRequestOptions): Promise<boolean> {
	const { url, method = 'POST', body, button, showError, errorMessage, onSuccess = () => window.location.reload() } = options;
	const networkError = options.networkError ?? (typeof errorMessage === 'string' ? errorMessage : GENERIC_NETWORK_ERROR);

	if (button) button.disabled = true;
	showError(null);

	const init: RequestInit = { method, headers: { ...options.headers } };
	if (body instanceof FormData) {
		init.body = body;
	} else if (body !== undefined) {
		init.body = JSON.stringify(body);
		init.headers = { 'Content-Type': 'application/json', ...options.headers };
	}

	let res: Response;
	try {
		res = await fetch(url, init);
	} catch {
		showError(networkError);
		if (button) button.disabled = false;
		return false;
	}

	if (res.ok) {
		// Outside the try: the server has already accepted the request, so if
		// onSuccess throws, the button must stay disabled rather than invite a
		// duplicate send under a misleading network error.
		onSuccess(res);
		return true;
	}
	const parsed = ((await res.json().catch(() => null)) ?? {}) as Record<string, unknown>;
	let message = networkError;
	try {
		message = typeof errorMessage === 'string' ? errorMessage : errorMessage(parsed, res);
	} catch {
		// A formatter that chokes on an unexpected body still leaves the user a
		// message and a usable button; the request did fail.
	}
	showError(message);
	if (button) button.disabled = false;
	return false;
}
