import type { Accept, Invitation, NewAccount, Permissions, Person } from "@app/api-contract";
import { and, asc, eq, gt, isNotNull, isNull, lt, ne } from "drizzle-orm";
import type { Db, Transaction } from "../db/database.ts";
import { invitations, libraries, libraryAccess, users } from "../db/schema.ts";
import { createId } from "../ids.ts";
import { Refusal } from "../refusal.ts";
import { hashPassword, isPassword } from "./passwords.ts";
import { closeSessions, newToken } from "./sessions.ts";

const INVITATION_MS = 7 * 86_400_000;

/** Two names that look the same are the same. */
export const nameKeyOf = (name: string) => name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export const isSetUp = (db: Db) =>
  db.select({ id: users.id }).from(users).where(isNotNull(users.passwordHash)).get() !== undefined;

/** The first one administers, and gets what was read here before there were accounts. */
export async function createFirstAccount(db: Db, { name, password }: NewAccount): Promise<string> {
  const values = { ...(await credentials(password)), ...named(name), role: "admin" as const };
  return db.transaction((tx) => {
    if (tx.select().from(users).where(isNotNull(users.passwordHash)).get())
      throw new Refusal("account.alreadySetUp");
    const before = tx.select({ id: users.id }).from(users).where(isNull(users.passwordHash)).get();
    if (before) {
      tx.update(users).set(values).where(eq(users.id, before.id)).run();
      return before.id;
    }
    const id = createId();
    tx.insert(users)
      .values({ id, ...values, createdAt: new Date() })
      .run();
    return id;
  });
}

/** Null when the name or the password are wrong, without saying which. */
export async function whoIs(db: Db, name: string, password: string) {
  const user = db
    .select()
    .from(users)
    .where(eq(users.nameKey, nameKeyOf(name)))
    .get();
  return (await isPassword(user?.passwordHash, password)) ? user! : null;
}

export async function provePassword(db: Db, userId: string, password: string) {
  const user = db.select().from(users).where(eq(users.id, userId)).get();
  if (!(await isPassword(user?.passwordHash, password))) throw new Refusal("account.wrong");
  return user!;
}

/** The other devices have to come in again. */
export async function changePassword(db: Db, userId: string, password: string, sessionId?: string) {
  const values = await credentials(password);
  db.transaction((tx) => {
    tx.update(users).set(values).where(eq(users.id, userId)).run();
    closeSessions(tx, userId, sessionId);
  });
}

export function rename(db: Db, userId: string, name: string) {
  db.transaction((tx) => {
    mustBeFree(tx, name, userId);
    tx.update(users).set(named(name)).where(eq(users.id, userId)).run();
  });
}

export function listPeople(db: Db): Person[] {
  const access = Map.groupBy(db.select().from(libraryAccess).all(), ({ userId }) => userId);
  return db
    .select()
    .from(users)
    .where(isNotNull(users.passwordHash))
    .orderBy(asc(users.createdAt), asc(users.id))
    .all()
    .map(({ id, name, role, maxAge, lastSeenAt }) => ({
      id,
      name,
      role,
      maxAge,
      libraryIds: access.get(id)?.map(({ libraryId }) => libraryId) ?? [],
      lastSeenAt: lastSeenAt?.toISOString() ?? null,
    }));
}

export function setPermissions(db: Db, userId: string, permissions: Permissions) {
  db.transaction((tx) => {
    if (!tx.select().from(users).where(eq(users.id, userId)).get()) throw new Refusal("notFound");
    if (permissions.role !== "admin") mustBeAnotherAdmin(tx, userId);
    const { role } = permissions;
    tx.update(users)
      .set({ role, maxAge: ageFor(permissions) })
      .where(eq(users.id, userId))
      .run();
    giveLibraries(tx, userId, permissions.libraryIds);
  });
}

/** With everything that they read and noted. */
export function deletePerson(db: Db, userId: string) {
  db.transaction((tx) => {
    mustBeAnotherAdmin(tx, userId);
    if (tx.delete(users).where(eq(users.id, userId)).run().changes === 0) throw new Refusal("notFound");
  });
}

export function invite(db: Db, permissions: Permissions): Invitation {
  return makeInvitation(db, { ...permissions, maxAge: ageFor(permissions), userId: null });
}

/** A link for someone to choose another password. The one they had is good until then. */
export function inviteToReset(db: Db, userId: string): Invitation {
  const user = db.select().from(users).where(eq(users.id, userId)).get();
  if (!user?.passwordHash) throw new Refusal("notFound");
  db.delete(invitations).where(eq(invitations.userId, userId)).run();
  return makeInvitation(db, { role: user.role, maxAge: user.maxAge, libraryIds: [], userId });
}

export function listInvitations(db: Db, now = new Date()): Invitation[] {
  return db
    .select({ invitation: invitations, person: users.name })
    .from(invitations)
    .leftJoin(users, eq(users.id, invitations.userId))
    .where(gt(invitations.expiresAt, now))
    .orderBy(asc(invitations.createdAt))
    .all()
    .map(({ invitation: { userId: _, createdAt: __, expiresAt, ...invitation }, person }) => ({
      ...invitation,
      person,
      expiresAt: expiresAt.toISOString(),
    }));
}

export function cancelInvitation(db: Db, id: string) {
  if (db.delete(invitations).where(eq(invitations.id, id)).run().changes === 0) throw new Refusal("notFound");
}

export function findInvitation(db: Db, token: string): Invitation {
  const found = listInvitations(db).find((invitation) => invitation.token === token);
  if (!found) throw new Refusal("notFound");
  return found;
}

/** Makes the account, or changes its password. Returns whose it is. */
export async function acceptInvitation(
  db: Db,
  token: string,
  { name, password }: Accept,
): Promise<{ userId: string; isNew: boolean }> {
  findInvitation(db, token);
  const values = await credentials(password);
  return db.transaction((tx) => {
    // Someone else may have used it while the password was being prepared.
    const invitation = tx.delete(invitations).where(eq(invitations.token, token)).returning().get();
    if (!invitation) throw new Refusal("notFound");
    if (invitation.userId !== null) {
      tx.update(users).set(values).where(eq(users.id, invitation.userId)).run();
      closeSessions(tx, invitation.userId);
      return { userId: invitation.userId, isNew: false };
    }
    if (name === undefined) throw new Refusal("request.invalid");
    mustBeFree(tx, name);
    const userId = createId();
    const { role, maxAge } = invitation;
    tx.insert(users)
      .values({ id: userId, ...named(name), ...values, role, maxAge, createdAt: new Date() })
      .run();
    giveLibraries(tx, userId, invitation.libraryIds);
    return { userId, isNew: true };
  });
}

const named = (name: string) => ({ name: name.normalize("NFC").trim(), nameKey: nameKeyOf(name) });
const credentials = async (password: string) => ({
  passwordHash: await hashPassword(password),
  passwordChangedAt: new Date(),
});
const ageFor = ({ role, maxAge }: Permissions) => (role === "child" ? (maxAge ?? 0) : null);

function makeInvitation(
  db: Db,
  { userId, ...permissions }: Permissions & { userId: string | null },
): Invitation {
  const now = new Date();
  db.delete(invitations).where(lt(invitations.expiresAt, now)).run();
  const row = {
    id: createId(),
    userId,
    token: newToken(),
    ...permissions,
    createdAt: now,
    expiresAt: new Date(now.getTime() + INVITATION_MS),
  };
  db.insert(invitations).values(row).run();
  return listInvitations(db).find(({ id }) => id === row.id)!;
}

/** Only the ones that exist: a library may be gone since the link was made. */
function giveLibraries(tx: Transaction, userId: string, libraryIds: readonly string[]) {
  tx.delete(libraryAccess).where(eq(libraryAccess.userId, userId)).run();
  const known = new Set(
    tx
      .select({ id: libraries.id })
      .from(libraries)
      .all()
      .map(({ id }) => id),
  );
  for (const libraryId of new Set(libraryIds)) {
    if (known.has(libraryId)) tx.insert(libraryAccess).values({ libraryId, userId }).run();
  }
}

function mustBeFree(tx: Transaction, name: string, userId?: string) {
  const taken = tx
    .select()
    .from(users)
    .where(eq(users.nameKey, nameKeyOf(name)))
    .get();
  if (taken && taken.id !== userId) throw new Refusal("account.nameTaken");
}

/** Somebody always has to be able to administer. */
function mustBeAnotherAdmin(tx: Transaction, userId: string) {
  const other = tx
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "admin"), isNotNull(users.passwordHash), ne(users.id, userId)))
    .get();
  if (!other) throw new Refusal("account.lastAdmin");
}
