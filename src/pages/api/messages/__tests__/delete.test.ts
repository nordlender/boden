import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { APIContext } from 'astro';

const { getMessageById, deleteMessage } = vi.hoisted(() => ({ getMessageById: vi.fn(), deleteMessage: vi.fn() }));
vi.mock('../../../../lib/messages', async (importOriginal) => ({
	...(await importOriginal<typeof import('../../../../lib/messages')>()),
	getMessageById,
	deleteMessage,
}));

const { POST } = await import('../delete');

function redirect(path: string, status = 302): Response {
	return new Response(null, { status, headers: { Location: path } });
}

function post(user: { id: string; role: 'member' | 'moderator' | 'admin' } | null): Promise<Response> {
	const form = new FormData();
	form.set('id', '5');
	return POST({
		request: { formData: async () => form } as unknown as Request,
		locals: { user: user && { ...user, email: 'x@y.z', name: null } },
		redirect,
		url: new URL('https://shop.example.com/api/messages/delete'),
	} as unknown as APIContext) as Promise<Response>;
}

describe('POST /api/messages/delete', () => {
	beforeEach(() => {
		deleteMessage.mockReset();
		getMessageById.mockResolvedValue({ id: 5, authorId: 'mod-1' });
	});

	it.each([
		['an admin, any message', { id: 'admin-1', role: 'admin' }, true],
		['a moderator, their own message', { id: 'mod-1', role: 'moderator' }, true],
		["a moderator, someone else's message", { id: 'mod-2', role: 'moderator' }, false],
		['a member, even as the author', { id: 'mod-1', role: 'member' }, false],
		['anonymous', null, false],
	] as const)('%s → deleted: %s', async (_label, user, allowed) => {
		const res = await post(user);
		expect(res.status).toBe(allowed ? 302 : 403);
		expect(deleteMessage).toHaveBeenCalledTimes(allowed ? 1 : 0);
	});

	it("doesn't let a moderator delete a message without an author", async () => {
		getMessageById.mockResolvedValue({ id: 5, authorId: null });
		expect((await post({ id: 'mod-1', role: 'moderator' })).status).toBe(403);
	});
});
