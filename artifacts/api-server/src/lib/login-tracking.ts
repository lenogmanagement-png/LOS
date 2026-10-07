import { clerkClient, getAuth } from "@clerk/express";
import type { Request } from "express";
import { db, loginSessions } from "@workspace/db";
import { eq } from "drizzle-orm";

export async function recordLoginSession(req: Request, accountId: string) {
  const { sessionId } = getAuth(req);
  if (!sessionId) return;
  const [existing] = await db
    .select({ id: loginSessions.sessionId })
    .from(loginSessions)
    .where(eq(loginSessions.sessionId, sessionId));
  if (existing) return;
  const session = await clerkClient.sessions.getSession(sessionId);
  // The provider's session creation time is the login time, not the latest heartbeat.
  await db
    .insert(loginSessions)
    .values({ sessionId, accountId, signedInAt: new Date(session.createdAt) })
    .onConflictDoNothing();
}
