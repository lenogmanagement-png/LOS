import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import express from "express";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@workspace/db/schema";

// Portal tutorial, server side: the write guard that backs up the browser sandbox, and the
// learner's own progress. The real routes run against a disposable database schema built from the
// migration file itself; Clerk is mocked and public tables are never touched.
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const require = createRequire(new URL("../../../lib/db/package.json", import.meta.url));
const { Pool } = require("pg");
const namespace = `los_tutorial_test_${randomUUID().replaceAll("-", "")}`;
const setup = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${namespace}`, max: 4 });
const servers: import("node:http").Server[] = [];
after(async () => {
  await Promise.all(servers.map(server => new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); })));
  await pool.end();
  await setup.query(`DROP SCHEMA IF EXISTS "${namespace}" CASCADE`);
  await setup.end();
});
await setup.query(`CREATE SCHEMA "${namespace}"`);
for (const table of ["accounts", "login_sessions"]) {
  await setup.query(`CREATE TABLE "${namespace}"."${table}" (LIKE public."${table}" INCLUDING ALL)`);
}
// The table comes from the migration that production will run, not from the Drizzle schema.
const migration = await readFile(new URL("../../../lib/db/migrations/20261211_tutorial_progress.sql", import.meta.url), "utf8");
const migrate = await pool.connect();
try {
  await migrate.query(migration);
  await migrate.query(migration); // Safe to run twice.
} finally { migrate.release(); }

mock.module("@workspace/db", { namedExports: { ...schema, db: drizzle(pool, { schema }), pool } });
mock.module("@clerk/express", { namedExports: { getAuth: (req: any) => ({ userId: req.headers["x-test-user"] || null, sessionId: null }) } });
mock.module(new URL("../src/lib/login-tracking.ts", import.meta.url).href, { namedExports: { recordLoginSession: async () => {} } });

const { tutorialWriteGuard, TUTORIAL_REFUSAL } = await import("../src/middlewares/tutorial");
const { default: tutorialRouter } = await import("../src/routes/tutorial");

// The guard in front of stand-in routes that would save something, mounted the way app.ts mounts it.
const app = express();
app.use(express.json());
app.use((req, _res, next) => { (req as any).log = { warn() {}, info() {}, error() {} }; next(); });
app.use("/api", tutorialWriteGuard);
app.use("/api", tutorialRouter);
const saved: string[] = [];
app.all(/^\/api\/.*/, (req, res) => { saved.push(`${req.method} ${req.path}`); res.json({ ok: true }); });
const server = app.listen(0, "127.0.0.1");
servers.push(server);
await new Promise(resolve => server.once("listening", resolve));
const base = `http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}`;

for (const id of ["alice", "bob"]) {
  await pool.query("INSERT INTO accounts(id,email,full_name,role) VALUES($1,$2,$1,'user')", [id, `${id}@example.com`]);
}

const call = (method: string, path: string, { cookie, user = "alice", body }: { cookie?: string; user?: string; body?: unknown } = {}) =>
  fetch(`${base}${path}`, {
    method,
    headers: { "content-type": "application/json", "x-test-user": user, ...(cookie ? { cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const LESSON = "lenog_tutorial=1";

test("with the tutorial cookie, every write that could save a record is refused before any route runs", async () => {
  saved.length = 0;
  const writes: [string, string][] = [
    ["POST", "/api/messages"],
    ["POST", "/api/access-requests"],
    ["PUT", "/api/manage/announcements/5"],
    ["DELETE", "/api/manage/notices/3"],
    ["POST", "/api/account/password"],
    ["PUT", "/api/account/system-pins/2"],
    ["PATCH", "/api/users/abc"],
    ["POST", "/api/admin/import-users"],
  ];
  for (const [method, path] of writes) {
    const response = await call(method, path, { cookie: `other=1; ${LESSON}`, body: {} });
    assert.equal(response.status, 403, `${method} ${path}`);
    const body = await response.json() as { error: string; code: string };
    assert.equal(body.error, TUTORIAL_REFUSAL);
    assert.equal(body.code, "tutorial_running");
  }
  assert.deepEqual(saved, [], "No route may run for a refused write");
});

test("reads, sign-in, single sign-on, the heartbeat and tutorial progress still work during a lesson", async () => {
  saved.length = 0;
  for (const [method, path] of [
    ["GET", "/api/messages"],
    ["POST", "/api/auth/password-sign-in"],
    ["POST", "/api/oidc/authorize/approve"],
    ["POST", "/api/presence/heartbeat"],
  ] as const) {
    const response = await call(method, path, { cookie: LESSON, body: method === "GET" ? undefined : {} });
    assert.equal(response.status, 200, `${method} ${path}`);
  }
  assert.deepEqual(saved, ["GET /api/messages", "POST /api/auth/password-sign-in", "POST /api/oidc/authorize/approve", "POST /api/presence/heartbeat"]);
  const progress = await call("POST", "/api/tutorial/progress", { cookie: LESSON, body: { lessonId: "basics" } });
  assert.equal(progress.status, 200);
});

test("without the cookie, or with any other value, writes are untouched", async () => {
  saved.length = 0;
  assert.equal((await call("POST", "/api/messages", { body: {} })).status, 200);
  assert.equal((await call("POST", "/api/messages", { cookie: "lenog_tutorial=0", body: {} })).status, 200);
  assert.equal((await call("POST", "/api/messages", { cookie: "xlenog_tutorial=1", body: {} })).status, 200);
  assert.deepEqual(saved, ["POST /api/messages", "POST /api/messages", "POST /api/messages"]);
});

test("progress is saved per person, once per lesson, and each person sees only their own", async () => {
  await pool.query("DELETE FROM tutorial_progress");
  const first = await (await call("POST", "/api/tutorial/progress", { body: { lessonId: "systems" } })).json() as { lessonId: string; completedAt: string };
  await new Promise(resolve => setTimeout(resolve, 20));
  const again = await (await call("POST", "/api/tutorial/progress", { body: { lessonId: "systems" } })).json() as { completedAt: string };
  assert.equal(first.lessonId, "systems");
  assert.ok(new Date(again.completedAt) > new Date(first.completedAt), "Taking a lesson again updates the date");
  await call("POST", "/api/tutorial/progress", { user: "bob", body: { lessonId: "calendar" } });

  const alice = await (await call("GET", "/api/tutorial/progress")).json() as { lessonId: string }[];
  const bob = await (await call("GET", "/api/tutorial/progress", { user: "bob" })).json() as { lessonId: string }[];
  assert.deepEqual(alice.map(row => row.lessonId), ["systems"]);
  assert.deepEqual(bob.map(row => row.lessonId), ["calendar"]);
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM tutorial_progress");
  assert.equal(rows[0].n, 2);
});

test("progress needs a signed-in, registered account and a plain lesson id", async () => {
  assert.equal((await call("GET", "/api/tutorial/progress", { user: "" })).status, 401);
  assert.equal((await call("GET", "/api/tutorial/progress", { user: "stranger" })).status, 403);
  for (const lessonId of ["", "Basics", "../etc", "a".repeat(65), 42]) {
    assert.equal((await call("POST", "/api/tutorial/progress", { body: { lessonId } })).status, 400, String(lessonId));
  }
});

test("removing an account removes its progress", async () => {
  await call("POST", "/api/tutorial/progress", { user: "bob", body: { lessonId: "message" } });
  await pool.query("DELETE FROM accounts WHERE id = 'bob'");
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM tutorial_progress WHERE account_id = 'bob'");
  assert.equal(rows[0].n, 0);
});
