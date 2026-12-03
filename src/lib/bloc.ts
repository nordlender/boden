// bloc (rest.bloc.net) is both the OAuth identity provider (src/auth.ts) and
// the source of member data (blocFeeStatus.ts, and blocDebug.ts's dev-only
// passthrough). Its address and the caller's bloc credentials live here once.
import { readSessionToken } from './auth';

export const BLOC_ORIGIN = 'https://rest.bloc.net';

/** Base for bloc REST methods: append the method path (e.g. `fee/GetMemberFeeStatus`). */
export const BLOC_API_BASE_URL = `${BLOC_ORIGIN}/api/`;

export interface BlocSession {
	/** bloc's userId — the JWT `sub`, set in src/auth.ts. */
	userId: string;
	accessToken: string;
}

/**
 * The signed-in caller's bloc user id and access token, decoded from their
 * session cookie, or `null` without a session. Server-side only: the access
 * token must never reach the client (see the Session type in src/auth.ts).
 */
export async function readBlocSession(request: Request): Promise<BlocSession | null> {
	const token = await readSessionToken(request);
	const accessToken = typeof token?.accessToken === 'string' ? token.accessToken : undefined;
	if (!token?.sub || !accessToken) return null;
	return { userId: token.sub, accessToken };
}
