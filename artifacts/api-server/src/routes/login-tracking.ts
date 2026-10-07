import { Router } from "express";
import {
  db,
  accounts,
  loginSessions,
  presence,
  systemVisits,
} from "@workspace/db";
import { and, count, desc, eq, lt, max, min } from "drizzle-orm";
import { requireAccount, requireAdmin } from "../middlewares/auth";
import { ListSystemVisitsQueryParams } from "@workspace/api-zod";

const router = Router();

router.get(
  "/admin/login-tracker",
  requireAccount,
  requireAdmin,
  async (_req, res) => {
    const [people, logins, usage] = await Promise.all([
      db
        .select({ account: accounts, lastSeenAt: presence.lastSeenAt })
        .from(accounts)
        .leftJoin(presence, eq(presence.accountId, accounts.id))
        .orderBy(accounts.fullName),
      db
        .select({
          accountId: loginSessions.accountId,
          loginCount: count(),
          firstLoginAt: min(loginSessions.signedInAt),
          lastLoginAt: max(loginSessions.signedInAt),
        })
        .from(loginSessions)
        .groupBy(loginSessions.accountId),
      db
        .select({
          accountId: systemVisits.accountId,
          systemId: systemVisits.systemId,
          systemName: systemVisits.systemName,
          visitCount: count(),
          lastVisitAt: max(systemVisits.signedInAt),
        })
        .from(systemVisits)
        .groupBy(
          systemVisits.accountId,
          systemVisits.systemId,
          systemVisits.systemName,
        ),
    ]);
    const byAccount = new Map(logins.map((row) => [row.accountId, row]));
    const users = people.map(({ account, lastSeenAt }) => {
      const login = byAccount.get(account.id);
      const dates = [account.historicalLastLoginAt, login?.lastLoginAt].filter(
        (date): date is Date => !!date,
      );
      const lastLoginAt = dates.length
        ? new Date(Math.max(...dates.map((date) => date.getTime())))
        : null;
      return {
        id: account.id,
        fullName: account.fullName,
        email: account.email,
        role: account.role,
        createdAt: account.createdAt,
        lastSeenAt,
        status: lastLoginAt
          ? "logged_in"
          : account.loginHistoryCheckedAt
            ? "never"
            : "unknown",
        firstRecordedLoginAt: login?.firstLoginAt ?? null,
        lastLoginAt,
        loginCount: login?.loginCount ?? 0,
        systems: usage
          .filter((row) => row.accountId === account.id)
          .map(({ accountId: _, ...row }) => row)
          .sort(
            (a, b) =>
              (b.lastVisitAt?.getTime() ?? 0) - (a.lastVisitAt?.getTime() ?? 0),
          ),
      };
    });
    res.set("Cache-Control", "no-store").json({ users });
  },
);

router.get(
  "/admin/system-visits",
  requireAccount,
  requireAdmin,
  async (req, res) => {
    const parsed = ListSystemVisitsQueryParams.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid system history filters." });
      return;
    }
    const { before, accountId, systemId, limit = 50 } = parsed.data;
    const rows = await db
      .select({
        id: systemVisits.id,
        accountId: systemVisits.accountId,
        fullName: accounts.fullName,
        email: accounts.email,
        systemId: systemVisits.systemId,
        systemName: systemVisits.systemName,
        signedInAt: systemVisits.signedInAt,
      })
      .from(systemVisits)
      .innerJoin(accounts, eq(accounts.id, systemVisits.accountId))
      .where(
        and(
          before === undefined ? undefined : lt(systemVisits.id, before),
          accountId ? eq(systemVisits.accountId, accountId) : undefined,
          systemId ? eq(systemVisits.systemId, systemId) : undefined,
        ),
      )
      .orderBy(desc(systemVisits.id))
      .limit(limit + 1);
    res
      .set("Cache-Control", "no-store")
      .json({
        entries: rows.slice(0, limit),
        ...(rows.length > limit && { nextCursor: rows[limit - 1].id }),
      });
  },
);

export default router;
