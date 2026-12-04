// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wireActionPopoverConfirm } from '../action-popover-confirm';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
	vi.stubGlobal('fetch', fetchMock);
	fetchMock.mockReset();
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

function setup() {
	const container = document.createElement('div');
	const trigger = document.createElement('button');
	trigger.dataset.actionPopoverConfirm = '';
	container.append(trigger);
	const errorEl = document.createElement('p');
	errorEl.hidden = true;
	return { container, trigger, errorEl };
}

describe('wireActionPopoverConfirm', () => {
	it('logs a failing onSuccess and keeps the button disabled, with no error shown', async () => {
		const { container, trigger, errorEl } = setup();
		fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
		const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
		wireActionPopoverConfirm(container, {
			endpoint: '/api/x',
			errorEl,
			formatError: () => 'nope',
			onSuccess: () => {
				throw new Error('row gone');
			},
		});

		trigger.click();
		await vi.waitFor(() => expect(consoleError).toHaveBeenCalledOnce());

		expect(consoleError.mock.calls[0][1]).toEqual(new Error('row gone'));
		expect(trigger.disabled).toBe(true);
		expect(errorEl.hidden).toBe(true);
	});

	it('shows the formatted error and re-enables the button on a failed request', async () => {
		const { container, trigger, errorEl } = setup();
		fetchMock.mockResolvedValue(Response.json({ error: 'not_cancellable' }, { status: 409 }));
		wireActionPopoverConfirm(container, {
			endpoint: '/api/x',
			errorEl,
			formatError: (body) => `Failed: ${body.error}`,
			onSuccess: vi.fn(),
		});

		trigger.click();
		await vi.waitFor(() => expect(errorEl.hidden).toBe(false));

		expect(errorEl.textContent).toBe('Failed: not_cancellable');
		expect(trigger.disabled).toBe(false);
	});
});
