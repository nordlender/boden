// Shared client-side flow behind an ActionPopover.astro plain-confirm
// (`data-action-popover-confirm`) that fires a fetch: hide the popover, then
// submit-request.ts's submitRequest (disable the confirm button, send, run
// the caller's success action or show an error and re-enable). Used by src/components/orders/MemberOrderActionButton.astro (delete
// or cancel an order) and src/components/pickup-days/PickupDayDeleteButton.astro
// (delete a pickup-days row), which differ only in endpoint, method,
// what happens on success and the error copy (#216).
import { hiddenAttributeError, submitRequest } from './submit-request';

export interface ActionPopoverConfirmOptions {
	endpoint: string;
	method?: 'DELETE' | 'POST';
	// Where the error message goes; shown/hidden via the `hidden` attribute.
	errorEl: HTMLElement | null;
	onSuccess: (res: Response) => void;
	// Message for a non-ok response. `body` is the parsed JSON body, or {}
	// when there isn't one.
	formatError: (body: Record<string, unknown>, res: Response) => string;
	// Message when the request itself fails (network error, etc).
	networkError?: string;
}

export function wireActionPopoverConfirm(container: HTMLElement, options: ActionPopoverConfirmOptions): void {
	const { endpoint, method = 'DELETE', errorEl, onSuccess, formatError, networkError } = options;
	const trigger = container.querySelector<HTMLButtonElement>('[data-action-popover-confirm]');
	if (!trigger) return;

	trigger.addEventListener('click', () => {
		trigger.closest<HTMLElement>('[popover]')?.hidePopover();
		submitRequest({
			url: endpoint,
			method,
			button: trigger,
			showError: hiddenAttributeError(errorEl),
			errorMessage: formatError,
			networkError,
			onSuccess,
		}).catch((error: unknown) => {
			// Only onSuccess can throw here, after the server accepted the
			// request: the button stays disabled so it can't be sent twice, but
			// log it rather than leave an unhandled rejection.
			console.error('Action confirmed, but its follow-up failed:', error);
		});
	});
}
