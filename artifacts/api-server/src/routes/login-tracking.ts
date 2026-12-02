import { Router } from "express";
import {
  db,
  accounts,
  loginSessions,
  presence,
  systemVisits,
  systemAccess,
} from "@workspace/db";
import {
  and,
  count,
  countDistinct,
  desc,
  eq,
  isNull,
  lt,
  max,
  min,
  sql,
} from "drizzle-orm";
import { requireAccount, requireAdmin } from "../middlewares/auth";
import { ListSystemVisitsQueryParams } from "@workspace/api-zod";

const router = Router();

// Daily charts count business days in Kuala Lumpur time (UTC+8), so a 7:30 AM sign-in lands on the day
// staff see on their clocks. The superadmin dashboard uses the same zone (artifacts/lenog/src/lib/login-dashboard.ts).
// Inlined rather than bound: GROUP BY needs the identical expression, not two bind parameters.
const zoneSql = sql.raw("'Asia/Kuala_Lumpur'");
// The daily chart only needs recent history; scanning every sign-in since day one on each poll doesn't scale.
const dailyWindowDays = (() => {
  const days = Number(process.env.LOS_LOGIN_TRACKER_DAYS ?? 90);
  return Number.isSafeInteger(days) && days > 0 ? days : 90;
})();
const dailySince = sql.raw(`now() - interval '${dailyWindowDays} days'`);

router.get(
  "/admin/login-tracker",
  requireAccount,
  requireAdmin,
  async (_req, res) => {
    const visitDay = sql<string>`to_char(${systemVisits.signedInAt} AT TIME ZONE ${zoneSql}, 'YYYY-MM-DD')`;
    const [people, logins, usage, grants, dailyActivity, dailySystems] =
      await Promise.all([
        db
          .select({ account: accounts, lastSeenAt: presence.lastSeenAt })
          .from(accounts)
          .leftJoin(presence, eq(presence.accountId, accounts.id))
          .where(isNull(accounts.deletedAt))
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
        db
          .select({
            accountId: systemAccess.accountId,
            onboardedAt: min(systemAccess.createdAt),
          })
          .from(systemAccess)
          .groupBy(systemAccess.accountId),
        db.execute<{ date: string; count: number; portalOnly: number }>(sql`
        WITH activity AS (
          SELECT account_id, to_char(signed_in_at AT TIME ZONE ${zoneSql}, 'YYYY-MM-DD') AS date, false AS used_system
          FROM ${loginSessions} WHERE signed_in_at <= now() AND signed_in_at >= ${dailySince}
          UNION ALL
          SELECT account_id, to_char(signed_in_at AT TIME ZONE ${zoneSql}, 'YYYY-MM-DD') AS date, true AS used_system
          FROM ${systemVisits} WHERE signed_in_at <= now() AND signed_in_at >= ${dailySince}
        ), user_days AS (
          SELECT activity.account_id, activity.date, bool_or(activity.used_system) AS used_system
          FROM activity INNER JOIN ${accounts} ON ${accounts.id} = activity.account_id
          WHERE ${accounts.deletedAt} IS NULL
          GROUP BY activity.account_id, activity.date
        )
        SELECT date, count(*)::int AS count,
          (count(*) FILTER (WHERE NOT used_system))::int AS "portalOnly"
        FROM user_days GROUP BY date ORDER BY date
      `),
        db
          .select({
            date: visitDay,
            systemId: systemVisits.systemId,
            systemName: sql<string>`(array_agg(${systemVisits.systemName} ORDER BY ${systemVisits.signedInAt} DESC, ${systemVisits.id} DESC))[1]`,
            count: countDistinct(systemVisits.accountId),
          })
          .from(systemVisits)
          .innerJoin(accounts, eq(accounts.id, systemVisits.accountId))
          .where(
            and(
              isNull(accounts.deletedAt),
              sql`${systemVisits.signedInAt} <= now()`,
              sql`${systemVisits.signedInAt} >= ${dailySince}`,
            ),
          )
          .groupBy(visitDay, systemVisits.systemId)
          .orderBy(visitDay, systemVisits.systemId),
      ]);
    const systemsByDay = new Map<string, typeof dailySystems>();
    for (const { date, ...system } of dailySystems) {
      const entries = systemsByDay.get(date) ?? [];
      entries.push({ date, ...system });
      systemsByDay.set(date, entries);
    }
    const dailyLogins = dailyActivity.rows.map((day) => ({
      ...day,
      systems: (systemsByDay.get(day.date) ?? []).map(
        ({ date: _, ...system }) => system,
      ),
    }));
    const onboardingByAccount = new Map(
      grants.map((row) => [row.accountId, row.onboardedAt]),
    );
    const byAccount = new Map(logins.map((row) => [row.accountId, row]));
    const users = people.map(({ account, lastSeenAt }) => {
      const login = byAccount.get(account.id);
      const dates = [account.historicalLastLoginAt, login?.lastLoginAt].filter(
        (date): date is Date => !!date,
      );
      const lastLoginAt = dates.length
        ? new Date(Math.max(...dates.map((date) => date.getTime())))
        : null;
      const firstDates = [
        account.historicalLastLoginAt,
        login?.firstLoginAt,
      ].filter((date): date is Date => !!date);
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
        onboardedAt: onboardingByAccount.get(account.id) ?? null,
        firstKnownLoginAt: firstDates.length
          ? new Date(Math.min(...firstDates.map((date) => date.getTime())))
          : null,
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
    res.set("Cache-Control", "no-store").json({ users, dailyLogins });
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
    res.set("Cache-Control", "no-store").json({
      entries: rows.slice(0, limit),
      ...(rows.length > limit && { nextCursor: rows[limit - 1].id }),
    });
  },
);

export default router;
