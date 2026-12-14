// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { wireUnitForms } from '../unit-forms';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
	vi.stubGlobal('fetch', fetchMock);
	fetchMock.mockReset();
	fetchMock.mockResolvedValue(Response.json({ error: 'Purchase date is in the future.' }, { status: 400 }));
});
afterEach(() => {
	vi.unstubAllGlobals();
	document.body.innerHTML = '';
});

describe('wireUnitForms', () => {
	// Every unit form has a hidden `action` field (create/update/status), which
	// shadows the form's own `action` property — so the URL must come from the
	// attribute, not `form.action`.
	it('posts to the form\'s action attribute even with a field named "action"', async () => {
		document.body.innerHTML = `
			<form method="post" action="/api/wizard/units">
				<input type="hidden" name="action" value="update" />
				<button type="submit">Save details</button>
			</form>`;
		const form = document.querySelector('form')!;
		// Browsers let a named control override a built-in form property
		// (HTMLFormElement is [LegacyOverrideBuiltIns]); happy-dom doesn't, so
		// mirror it here: `form.action` is the <input>, not the URL.
		Object.defineProperty(form, 'action', { get: () => form.elements.namedItem('action') });
		wireUnitForms();

		form.dispatchEvent(new Event('submit', { cancelable: true }));
		await vi.waitFor(() => expect(form.querySelector('[data-unit-form-error]')).not.toBeNull());

		expect(fetchMock).toHaveBeenCalledOnce();
		expect(fetchMock.mock.calls[0][0]).toBe('/api/wizard/units');
		expect((fetchMock.mock.calls[0][1]?.body as FormData).get('action')).toBe('update');
		expect(form.querySelector('[data-unit-form-error]')!.textContent).toBe('Purchase date is in the future.');
	});
});
