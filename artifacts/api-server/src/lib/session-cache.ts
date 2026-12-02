import { eq } from "drizzle-orm";
import { db, loginSessions } from "@workspace/db";

// Every signed-in API call looks up its Clerk session's recorded login (to record new logins and to
// enforce sessions_invalid_before). A login_sessions row never changes once written and is only
// removed together with its account, which requireAccount refuses anyway, so known rows are kept
// in memory. Each server instance has its own copy; a miss simply reads the database.
type LoginSession = { accountId: string; signedInAt: Date };
const MAX_ENTRIES = 5_000;
const known = new Map<string, LoginSession>();

export function rememberLoginSession(sessionId: string, session: LoginSession) {
  known.delete(sessionId);
  known.set(sessionId, session);
  while (known.size > MAX_ENTRIES) known.delete(known.keys().next().value!);
}

// Absent sessions are not cached: the row may be written moments later.
export async function findLoginSession(sessionId: string): Promise<LoginSession | undefined> {
  const cached = known.get(sessionId);
  if (cached) return cached;
  const [row] = await db.select({ accountId: loginSessions.accountId, signedInAt: loginSessions.signedInAt })
    .from(loginSessions).where(eq(loginSessions.sessionId, sessionId));
  if (row) rememberLoginSession(sessionId, row);
  return row;
}
