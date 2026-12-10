// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hiddenAttributeError, submitRequest } from '../submit-request';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
	vi.stubGlobal('fetch', fetchMock);
	fetchMock.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

function setup() {
	const button = document.createElement('button');
	const showError = vi.fn<(message: string | null) => void>();
	const onSuccess = vi.fn();
	return { button, showError, onSuccess };
}

describe('submitRequest', () => {
	it('sends JSON, runs onSuccess and leaves the button disabled on success', async () => {
		const { button, showError, onSuccess } = setup();
		fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

		const sent = await submitRequest({ url: '/api/x', method: 'PATCH', body: { a: 1 }, button, showError, errorMessage: 'nope', onSuccess });

		expect(sent).toBe(true);
		expect(fetchMock).toHaveBeenCalledWith('/api/x', { method: 'PATCH', body: '{"a":1}', headers: { 'Content-Type': 'application/json' } });
		expect(onSuccess).toHaveBeenCalledOnce();
		expect(button.disabled).toBe(true);
		expect(showError.mock.calls).toEqual([[null]]);
	});

	it('builds the message from the JSON body and re-enables the button on a non-ok response', async () => {
		const { button, showError, onSuccess } = setup();
		fetchMock.mockResolvedValue(Response.json({ error: 'unavailable' }, { status: 409 }));

		const sent = await submitRequest({ url: '/api/x', button, showError, errorMessage: (body) => `bad: ${body.error}`, onSuccess });

		expect(sent).toBe(false);
		expect(onSuccess).not.toHaveBeenCalled();
		expect(showError).toHaveBeenLastCalledWith('bad: unavailable');
		expect(button.disabled).toBe(false);
	});

	it('passes {} when the error response has no JSON body', async () => {
		const { showError } = setup();
		fetchMock.mockResolvedValue(new Response('boom', { status: 500 }));
		const errorMessage = vi.fn(() => 'failed');

		await submitRequest({ url: '/api/x', showError, errorMessage });

		expect(errorMessage).toHaveBeenCalledWith({}, expect.any(Response));
	});

	it('uses a fixed errorMessage for network errors too, unless networkError is given', async () => {
		fetchMock.mockRejectedValue(new TypeError('offline'));
		const a = setup();
		await submitRequest({ url: '/api/x', showError: a.showError, errorMessage: 'Could not save.' });
		expect(a.showError).toHaveBeenLastCalledWith('Could not save.');

		const b = setup();
		await submitRequest({ url: '/api/x', showError: b.showError, errorMessage: () => 'x', networkError: 'Offline.' });
		expect(b.showError).toHaveBeenLastCalledWith('Offline.');
	});

	it('keeps the button disabled and shows no error when onSuccess throws after the server accepted', async () => {
		const { button, showError } = setup();
		fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
		const onSuccess = () => {
			throw new Error('navigation failed');
		};

		await expect(submitRequest({ url: '/api/x', button, showError, errorMessage: 'nope', onSuccess })).rejects.toThrow('navigation failed');
		expect(button.disabled).toBe(true);
		expect(showError.mock.calls).toEqual([[null]]);
	});

	it('falls back to the network error and re-enables the button when errorMessage throws', async () => {
		const { button, showError } = setup();
		fetchMock.mockResolvedValue(new Response('boom', { status: 500 }));
		const errorMessage = (body: Record<string, unknown>) => (body.details as { reason: string }).reason;

		const sent = await submitRequest({ url: '/api/x', button, showError, errorMessage, networkError: 'Offline.' });

		expect(sent).toBe(false);
		expect(showError).toHaveBeenLastCalledWith('Offline.');
		expect(button.disabled).toBe(false);
	});

	it('sends FormData as-is, with no JSON content type', async () => {
		fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
		const form = new FormData();
		form.set('k', 'v');

		await submitRequest({ url: '/api/x', body: form, headers: { Accept: 'application/json' }, showError: vi.fn(), errorMessage: 'x', onSuccess: vi.fn() });

		expect(fetchMock).toHaveBeenCalledWith('/api/x', { method: 'POST', body: form, headers: { Accept: 'application/json' } });
	});
});

describe('hiddenAttributeError', () => {
	it('shows a message and hides the element again on null', () => {
		const el = document.createElement('p');
		el.hidden = true;
		const show = hiddenAttributeError(el);

		show('Oops');
		expect(el.textContent).toBe('Oops');
		expect(el.hasAttribute('hidden')).toBe(false);

		show(null);
		expect(el.hasAttribute('hidden')).toBe(true);
	});

	it('does nothing without an element', () => {
		expect(() => hiddenAttributeError(null)('Oops')).not.toThrow();
	});
});
