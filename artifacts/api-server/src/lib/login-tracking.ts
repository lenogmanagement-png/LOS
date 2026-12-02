import { clerkClient, getAuth } from "@clerk/express";
import type { Request } from "express";
import { db, loginSessions } from "@workspace/db";
import { findLoginSession, rememberLoginSession } from "./session-cache";

export async function recordLoginSession(req: Request, accountId: string) {
  const { sessionId } = getAuth(req);
  if (!sessionId) return;
  if (await findLoginSession(sessionId)) return;
  const session = await clerkClient.sessions.getSession(sessionId);
  // The provider's session creation time is the login time, not the latest heartbeat.
  const [inserted] = await db
    .insert(loginSessions)
    .values({ sessionId, accountId, signedInAt: new Date(session.createdAt) })
    .onConflictDoNothing()
    .returning({ accountId: loginSessions.accountId, signedInAt: loginSessions.signedInAt });
  // A concurrent request may have written it first; the database row is the one to remember.
  if (inserted) rememberLoginSession(sessionId, inserted);
  else await findLoginSession(sessionId);
}
