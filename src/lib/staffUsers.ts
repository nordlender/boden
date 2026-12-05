// Users who can cover a pick-up day: everyone at least a moderator (see
// getRole/hasRole — roles aren't stored in the db, so this filters the users
// table in memory). Only people who have signed in at least once have a
// users row, so someone who never logged in can't be picked yet.
// Feeds the "For" select on /moderator/pickup-days and /admin/pickup-days,
// and the API's check that a submitted forUserId is one of them.
import { asc, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { users } from '../db/schema';
import { getRole, hasRole } from './auth';

export interface StaffUser {
	id: string;
	name: string;
}

export async function listStaffUsers(): Promise<StaffUser[]> {
	const rows = await db.select({ id: users.id, name: users.name, email: users.email }).from(users).orderBy(asc(users.name));
	return rows
		.filter((row) => hasRole(getRole(row.id), 'moderator'))
		.map((row) => ({ id: row.id, name: row.name || row.email }))
		.sort((a, b) => a.name.localeCompare(b.name));
}

export function isStaffUser(userId: string): boolean {
	if (!hasRole(getRole(userId), 'moderator')) return false;
	return db.select({ id: users.id }).from(users).where(eq(users.id, userId)).get() !== undefined;
}
