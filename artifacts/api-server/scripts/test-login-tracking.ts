import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db, accounts, loginSessions, systemVisits, pool } from "@workspace/db";
import { eq, inArray } from "drizzle-orm";
import router from "../src/routes/login-tracking";
import { requireAccount, requireAdmin } from "../src/middlewares/auth";
import {
  GetLoginTrackerResponse,
  ListSystemVisitsResponse,
} from "@workspace/api-zod";

const prefix = `tracker-test-${randomUUID()}`;
const ids = ["never", "historical", "active", "unknown"].map(
  (label) => `${prefix}-${label}`,
);
const routes = (router as any).stack
  .filter((layer: any) => layer.route)
  .map((layer: any) => layer.route);
async function call(path: string, query: object = {}) {
  const route = routes.find((route: any) => route.path === path);
  assert.equal(route.stack[0].handle, requireAccount);
  assert.equal(route.stack[1].handle, requireAdmin);
  let payload: any;
  let status = 200;
  const res = {
    set() {
      return this;
    },
    status(value: number) {
      status = value;
      return this;
    },
    json(value: any) {
      payload = value;
      return this;
    },
  };
  await route.stack[2].handle({ query }, res);
  return { payload, status };
}

try {
  for (const role of ["user", "sysadmin", "superadmin"]) {
    let advanced = false;
    let status: number | undefined;
    const res: any = {
      locals: { account: { role } },
      status(value: number) {
        status = value;
        return this;
      },
      json() {},
    };
    requireAdmin({} as any, res, () => {
      advanced = true;
    });
    assert.equal(advanced, role === "superadmin");
    if (role !== "superadmin") assert.equal(status, 403);
  }
  await db
    .insert(accounts)
    .values(
      ids.map((id, index) => ({
        id,
        fullName: id,
        email: `${id}@example.invalid`,
        loginHistoryCheckedAt: index === 3 ? null : new Date(),
        historicalLastLoginAt:
          index === 1 ? new Date("2025-01-01T00:00:00Z") : null,
      })),
    );
  const session = {
    sessionId: `${prefix}-session`,
    accountId: ids[2],
    signedInAt: new Date(),
  };
  await Promise.all(
    Array.from({ length: 4 }, () =>
      db.insert(loginSessions).values(session).onConflictDoNothing(),
    ),
  );
  const [visit1, visit2, visit3] = await db
    .insert(systemVisits)
    .values([
      { accountId: ids[2], systemId: `${prefix}-A`, systemName: "System A" },
      { accountId: ids[2], systemId: `${prefix}-A`, systemName: "System A" },
      { accountId: ids[1], systemId: `${prefix}-B`, systemName: "System B" },
    ])
    .returning();
  const tracker = (await call("/admin/login-tracker")).payload;
  GetLoginTrackerResponse.parse(tracker);
  const users = new Map(tracker.users.map((user: any) => [user.id, user]));
  assert.equal((users.get(ids[0]) as any).status, "never");
  assert.equal((users.get(ids[1]) as any).status, "logged_in");
  assert.equal((users.get(ids[1]) as any).loginCount, 0);
  assert.equal((users.get(ids[2]) as any).status, "logged_in");
  assert.equal(
    (users.get(ids[2]) as any).loginCount,
    1,
    "Concurrent requests must count one session",
  );
  assert.equal((users.get(ids[2]) as any).systems[0].visitCount, 2);
  assert.equal((users.get(ids[3]) as any).status, "unknown");
  const page1 = (
    await call("/admin/system-visits", { accountId: ids[2], limit: "1" })
  ).payload;
  ListSystemVisitsResponse.parse(page1);
  assert.equal(page1.entries[0].id, visit2.id);
  const page2 = (
    await call("/admin/system-visits", {
      accountId: ids[2],
      before: String(page1.nextCursor),
      limit: "1",
    })
  ).payload;
  assert.equal(page2.entries[0].id, visit1.id);
  assert.equal(page2.nextCursor, undefined);
  const filtered = (
    await call("/admin/system-visits", { systemId: `${prefix}-B` })
  ).payload;
  assert.deepEqual(
    filtered.entries.map((entry: any) => entry.id),
    [visit3.id],
  );
  assert.equal(
    (await call("/admin/system-visits", { limit: "101" })).status,
    400,
  );
  assert.equal(
    (await call("/admin/system-visits", { before: "invalid" })).status,
    400,
  );
  console.log(
    "Passed: superadmin guards, login classifications, session deduplication, system aggregation, filters, pagination, and invalid queries.",
  );
} finally {
  await db.delete(accounts).where(inArray(accounts.id, ids));
  await pool.end();
}
