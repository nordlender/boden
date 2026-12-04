import { beforeEach, describe, expect, it, vi } from 'vitest';

const { readSessionToken } = vi.hoisted(() => ({ readSessionToken: vi.fn() }));
vi.mock('../auth', () => ({ readSessionToken }));

const { readBlocSession } = await import('../bloc');

const request = new Request('https://shop.example.com/');

describe('readBlocSession', () => {
	beforeEach(() => readSessionToken.mockReset());

	it('returns the bloc user id and access token from the session', async () => {
		readSessionToken.mockResolvedValue({ sub: '1234', accessToken: 'tok' });
		expect(await readBlocSession(request)).toEqual({ userId: '1234', accessToken: 'tok' });
	});

	it('is null without a session', async () => {
		readSessionToken.mockResolvedValue(null);
		expect(await readBlocSession(request)).toBeNull();
	});

	it('is null when the session has no access token or no user id', async () => {
		readSessionToken.mockResolvedValue({ sub: '1234' });
		expect(await readBlocSession(request)).toBeNull();
		readSessionToken.mockResolvedValue({ accessToken: 'tok' });
		expect(await readBlocSession(request)).toBeNull();
		readSessionToken.mockResolvedValue({ sub: '1234', accessToken: 42 });
		expect(await readBlocSession(request)).toBeNull();
	});

	it('is null for a dev user this build does not know, as validateSession is', async () => {
		// Tests run without DEV_MODE, so every dev- id is stale.
		readSessionToken.mockResolvedValue({ sub: 'dev-amitda', accessToken: 'tok' });
		expect(await readBlocSession(request)).toBeNull();
	});
});
