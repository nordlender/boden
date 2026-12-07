import { hasRole } from '../../../lib/auth';
import { canDeleteMessage, deleteMessage } from '../../../lib/messages';
import { withMessageIdAction } from '../../../lib/messages-http';

// Deleting needs at least moderator; then the same rule the UI uses to show
// the delete button (canDeleteMessage): an admin may delete any message, a
// moderator only their own (matched on authorId, not the display-name
// snapshot in authorName — see issue #225 and the messages.authorId comment
// in src/db/schema.ts).
const forbidden = () => new Response('Forbidden', { status: 403 });

export const POST = withMessageIdAction(deleteMessage, (locals, message) => {
	const role = locals.user?.role;
	if (!hasRole(role, 'moderator')) return forbidden();
	return canDeleteMessage(message, locals.user?.id ?? null, hasRole(role, 'admin')) ? null : forbidden();
});
