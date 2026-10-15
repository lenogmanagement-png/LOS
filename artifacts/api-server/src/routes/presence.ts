import { Router } from "express";
import { db, accounts, presence, systems } from "@workspace/db";
import { and, eq, gte, isNull, or } from "drizzle-orm";
import { requireAccount, writeGuard } from "../middlewares/auth";

const router = Router();
// Signed-in pages send a heartbeat every 30 seconds, so two minutes allows for a missed beat.
const ONLINE_MS = 2 * 60 * 1000;
const RECENT_SYSTEM_MS = 60 * 60 * 1000;

router.post("/presence/heartbeat", writeGuard, requireAccount, async (_req, res) => {
  const now = new Date();
  await db.insert(presence).values({ accountId: res.locals.account.id, lastSeenAt: now })
    .onConflictDoUpdate({ target: presence.accountId, set: { lastSeenAt: now } });
  res.status(204).end();
});

// Every signed-in user can see who is online and which system each person last opened through Lenog.
router.get("/presence", requireAccount, async (_req, res) => {
  const onlineSince = new Date(Date.now() - ONLINE_MS);
  const systemSince = new Date(Date.now() - RECENT_SYSTEM_MS);
  const rows = await db.select({
    accountId: presence.accountId,
    fullName: accounts.fullName,
    lastSeenAt: presence.lastSeenAt,
    systemId: presence.lastSystemId,
    systemName: systems.name,
    systemOpenedAt: presence.lastSystemAt,
  }).from(presence)
    .innerJoin(accounts, eq(accounts.id, presence.accountId))
    .leftJoin(systems, eq(systems.id, presence.lastSystemId))
    .where(and(isNull(accounts.deletedAt), or(gte(presence.lastSeenAt, onlineSince), gte(presence.lastSystemAt, systemSince))));

  const latest = (time: Date | null | undefined) => time?.getTime() ?? 0;
  const people = rows
    .map(row => {
      const online = !!row.lastSeenAt && row.lastSeenAt >= onlineSince;
      const inSystem = row.systemId !== null && row.systemName !== null && !!row.systemOpenedAt && row.systemOpenedAt >= systemSince;
      return {
        accountId: row.accountId,
        fullName: row.fullName,
        online,
        ...(row.lastSeenAt && { lastSeenAt: row.lastSeenAt }),
        ...(inSystem && { systemId: row.systemId, systemName: row.systemName, systemOpenedAt: row.systemOpenedAt }),
        sortTime: Math.max(latest(row.lastSeenAt), inSystem ? latest(row.systemOpenedAt) : 0),
      };
    })
    .filter(person => person.online || person.systemName)
    .sort((a, b) => Number(b.online) - Number(a.online) || b.sortTime - a.sortTime)
    .map(({ sortTime: _, ...person }) => person);

  res.set("Cache-Control", "no-store").json(people);
});

export default router;
