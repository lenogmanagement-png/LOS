import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import express from "express";
import { createLocalJWKSet, jwtVerify } from "jose";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@workspace/db/schema";

// "My TMS tasks": service rules with injected fakes, then the real route, real signing key and a
// disposable database schema against a fake TMS that verifies Lenog's token the way TMS does.
// Clerk is mocked; public tables are never touched.
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
process.env.OIDC_ISSUER = "https://lenog.test.invalid/api";
const require = createRequire(new URL("../../../lib/db/package.json", import.meta.url));
const { Pool } = require("pg");
const namespace = `los_tms_tasks_test_${randomUUID().replaceAll("-", "")}`;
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
for (const table of ["accounts", "systems", "system_access", "sso_keys"]) {
  await setup.query(`CREATE TABLE "${namespace}"."${table}" (LIKE public."${table}" INCLUDING ALL)`);
}
mock.module("@workspace/db", { namedExports: { ...schema, db: drizzle(pool, { schema }), pool } });
mock.module("@clerk/express", { namedExports: { getAuth: (req: any) => ({ userId: req.headers["x-test-user"] || null }) } });
mock.module(new URL("../src/lib/login-tracking.ts", import.meta.url).href, { namedExports: { recordLoginSession: async () => {} } });

const { createTmsTasksService, parseTmsResponse, taskUrl, tmsClientIds, openTasksPath, FRESH_MS, STALE_MS } = await import("../src/lib/tms-tasks");
const { getJwks } = await import("../src/lib/sso");

async function listen(app: express.Express) {
  const server = app.listen(0, "127.0.0.1");
  servers.push(server);
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address(); assert.ok(address && typeof address === "object");
  return `http://127.0.0.1:${address.port}`;
}

// ---- Setup for the route tests ----
// Every await finishes before the first test() call: once tests are registered, the runner may finish
// them and run after() (closing the pool) while a slow remote database is still inside top-level setup.

const fakeTms = { calls: [] as { url: string; claims: any }[], reply: (_url: string): { status: number; body: unknown } => ({ status: 200, body: { linked: true, total: 1, items: [TASK] } }) };
const tmsApp = express();
tmsApp.use(async (req, res) => {
  // Verifies exactly what TMS verifies: signature, iss, aud, typ, sub, and htu = the received path.
  const token = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  try {
    const { payload } = await jwtVerify(token, createLocalJWKSet(await getJwks() as any), {
      issuer: process.env.OIDC_ISSUER, audience: "lenog-integration:sys_tms", typ: "los-integration+jwt", algorithms: ["ES256"],
    });
    const received = req.originalUrl.slice("/api/lenog-integration/v1".length);
    assert.equal(payload.sub, "lenog");
    assert.equal(payload.htu, received);
    fakeTms.calls.push({ url: received, claims: payload });
    const answer = fakeTms.reply(received);
    res.status(answer.status).json(answer.body);
  } catch (error) {
    res.status(401).json({ error: "invalid_token", detail: String(error) });
  }
});
const tmsBase = await listen(tmsApp);

process.env.LOS_TMS_CLIENT_ID = "sys_dev_tms, sys_tms";
const { default: router } = await import("../src/routes/tms-tasks");
const app = express();
app.use((req, _res, next) => { (req as any).log = { warn() {}, info() {}, error() {} }; next(); });
app.use(router);
const losBase = await listen(app);
const get = async (user: string | null, query = "") => {
  const response = await fetch(`${losBase}/account/tms-tasks${query}`, { headers: user ? { "x-test-user": user } : {} });
  return { status: response.status, body: await response.json() as any, cache: response.headers.get("cache-control") };
};

for (const id of ["alice", "bob", "carol", "deleted"]) {
  await pool.query("INSERT INTO accounts(id,email,full_name,deleted_at) VALUES($1,$2,$1,$3)", [id, `${id}@example.com`, id === "deleted" ? new Date() : null]);
}
await pool.query(`INSERT INTO systems(id,client_id,client_secret_hash,name,launch_url,redirect_uris,integration_enabled,integration_url) VALUES
  (1,'sys_tms','x','Task Management System','https://tms.example.invalid/api/auth/lenog/login','{}',true,$1),
  (2,'sys_other','x','Other','https://other.example.invalid/login','{}',true,$1)`, [`${tmsBase}/api/lenog-integration/v1`]);
await pool.query("INSERT INTO system_access(account_id,system_id) VALUES('alice',1),('bob',2),('carol',1),('deleted',1)");

// ---- Service rules (no network, no database) ----

const SYSTEM = { clientId: "sys_tms", integrationUrl: "https://tms.example.invalid/api/lenog-integration/v1", launchUrl: "https://tms.example.invalid/api/auth/lenog/login" };
const ALICE = { id: "acc_alice", email: "alice@example.com" };
const TASK = { id: "t1", title: "Survey", status: "todo", currentStatus: null, priority: "high", dueDate: "2026-01-05T00:00:00.000Z", department: "Ops", parentTitle: null };

test("client IDs come from LOS_TMS_CLIENT_ID, comma separated", () => {
  assert.deepEqual(tmsClientIds(" sys_dev , sys_prod,,"), ["sys_dev", "sys_prod"]);
  assert.deepEqual(tmsClientIds(""), []);
});

test("task links go through TMS sign-in with a task returnTo; non-https launch addresses are left alone", () => {
  assert.equal(taskUrl(SYSTEM.launchUrl, "t-1"), "https://tms.example.invalid/api/auth/lenog/login?returnTo=%2Ftasks%2Ft-1");
  assert.equal(taskUrl("http://insecure.invalid/login", "t-1"), "http://insecure.invalid/login");
});

test("the TMS path names the session's account and normalised email only", () => {
  assert.equal(openTasksPath({ id: "user_2x/../y", email: " Alice@Example.com " }), "/people/user_2x%2F..%2Fy/open-tasks?email=alice%40example.com");
});

test("TMS answers are re-validated field by field; extra fields never pass through", () => {
  const parsed = parseTmsResponse({ linked: true, total: 3, items: [
    { ...TASK, description: "secret", remarks: "secret", owner: { email: "x@y" } },
    { id: "bad id!", title: "x" },
    { id: "t3" },
    "junk",
  ] }) as any;
  assert.equal(parsed.linked, true);
  assert.deepEqual(parsed.items, [TASK]);
  assert.equal(parsed.total, 3);
  assert.deepEqual(parseTmsResponse({ linked: false, items: [{ id: "leak" }] }), { linked: false });
  for (const bad of [null, "x", { linked: true }, { linked: true, items: [], total: -1 }, { linked: "yes" }]) assert.equal(parseTmsResponse(bad), null);
});

test("hidden when there is no TMS system the person can reach", async () => {
  const service = createTmsTasksService({ findSystem: async () => null, fetchTasks: async () => { throw new Error("must not call TMS"); } });
  assert.deepEqual(await service.get(ALICE), { state: "hidden" });
});

test("fresh cache for 60 s, stale copy for up to 15 min when TMS fails, then unavailable", async () => {
  let now = 1_000_000, calls = 0, fail = false;
  const service = createTmsTasksService({
    findSystem: async () => SYSTEM,
    fetchTasks: async () => { calls++; if (fail) throw new Error("down"); return { linked: true, total: 1, items: [TASK] }; },
    now: () => now,
  });
  const first = await service.get(ALICE) as any;
  assert.equal(first.state, "ok"); assert.equal(first.stale, false); assert.equal(first.total, 1);
  assert.equal(first.items[0].url, taskUrl(SYSTEM.launchUrl, "t1"));
  now += FRESH_MS - 1; await service.get(ALICE); assert.equal(calls, 1);
  now += 2; fail = true;
  const stale = await service.get(ALICE) as any;
  assert.equal(calls, 2); assert.equal(stale.state, "ok"); assert.equal(stale.stale, true);
  now += STALE_MS;
  assert.deepEqual(await service.get(ALICE), { state: "unavailable", openUrl: SYSTEM.launchUrl });
});

test("refresh skips the fresh cache; concurrent requests share one TMS call", async () => {
  let calls = 0;
  const service = createTmsTasksService({
    findSystem: async () => SYSTEM,
    fetchTasks: async () => { calls++; await new Promise(r => setTimeout(r, 20)); return { linked: true, total: 0, items: [] }; },
  });
  await Promise.all([service.get(ALICE), service.get(ALICE), service.get(ALICE)]);
  assert.equal(calls, 1);
  await service.get(ALICE); assert.equal(calls, 1);
  await service.get(ALICE, { refresh: true }); assert.equal(calls, 2);
});

test("a cached answer is never reused for a different email or TMS system", async () => {
  const seen: string[] = [];
  let system = SYSTEM;
  const service = createTmsTasksService({ findSystem: async () => system, fetchTasks: async (_s, account) => { seen.push(account.email); return { linked: false }; } });
  assert.deepEqual(await service.get(ALICE), { state: "unlinked", openUrl: SYSTEM.launchUrl });
  await service.get({ ...ALICE, email: "alice.new@example.com" });
  system = { ...SYSTEM, clientId: "sys_other" };
  await service.get({ ...ALICE, email: "alice.new@example.com" });
  assert.equal(seen.length, 3);
});


// ---- Route, access checks and the signed request ----

test("signed-in person with TMS access gets their tasks; token binds resource, method and exact path", async () => {
  fakeTms.calls.length = 0;
  const res = await get("alice");
  assert.equal(res.status, 200);
  assert.equal(res.cache, "no-store");
  assert.equal(res.body.state, "ok");
  assert.deepEqual(res.body.items, [{ ...TASK, url: "https://tms.example.invalid/api/auth/lenog/login?returnTo=%2Ftasks%2Ft1" }]);
  assert.equal(fakeTms.calls.length, 1);
  const { url, claims } = fakeTms.calls[0];
  assert.equal(url, "/people/alice/open-tasks?email=alice%40example.com");
  assert.equal(claims.resource, "open-tasks"); assert.equal(claims.htm, "GET"); assert.equal(typeof claims.jti, "string");
  assert.equal(claims.caller, undefined);
  assert.ok(claims.exp - claims.iat <= 60);
});

test("the person is always the session's account: query parameters can't choose someone else", async () => {
  fakeTms.calls.length = 0;
  await get("carol", "?refresh=1&lenogSub=alice&email=alice%40example.com&id=alice");
  assert.deepEqual(fakeTms.calls.map(c => c.url), ["/people/carol/open-tasks?email=carol%40example.com"]);
});

test("no TMS grant, connection off, or not configured: hidden and TMS is never called", async () => {
  fakeTms.calls.length = 0;
  assert.deepEqual((await get("bob")).body, { state: "hidden" });
  await pool.query("UPDATE systems SET integration_enabled=false WHERE id=1");
  assert.deepEqual((await get("alice", "?refresh=1")).body, { state: "hidden" });
  await pool.query("UPDATE systems SET integration_enabled=true WHERE id=1");
  const saved = process.env.LOS_TMS_CLIENT_ID;
  process.env.LOS_TMS_CLIENT_ID = "";
  assert.deepEqual((await get("alice", "?refresh=1")).body, { state: "hidden" });
  process.env.LOS_TMS_CLIENT_ID = saved;
  assert.equal(fakeTms.calls.length, 0);
});

test("superadmins see why the card is hidden; other staff never do", async () => {
  await pool.query("INSERT INTO accounts(id,email,full_name,role) VALUES('boss','boss@example.com','boss','superadmin')");
  const reason = async () => { const { body } = await get("boss", "?refresh=1"); return [body.state, body.reason, body.configuredClientIds]; };
  assert.deepEqual(await reason(), ["hidden", "no_access", ["sys_dev_tms", "sys_tms"]]);
  await pool.query("UPDATE systems SET integration_url=NULL WHERE id=1");
  assert.deepEqual((await reason())[1], "no_api_address");
  await pool.query("UPDATE systems SET integration_enabled=false WHERE id=1");
  assert.deepEqual((await reason())[1], "connection_off");
  await pool.query("UPDATE systems SET integration_enabled=true, integration_url=$1 WHERE id=1", [`${tmsBase}/api/lenog-integration/v1`]);
  const saved = process.env.LOS_TMS_CLIENT_ID;
  process.env.LOS_TMS_CLIENT_ID = "sys_typo";
  assert.deepEqual(await reason(), ["hidden", "system_not_found", ["sys_typo"]]);
  process.env.LOS_TMS_CLIENT_ID = "";
  assert.deepEqual(await reason(), ["hidden", "not_configured", []]);
  process.env.LOS_TMS_CLIENT_ID = saved;
  // Ordinary staff get only the state.
  assert.deepEqual((await get("bob", "?refresh=1")).body, { state: "hidden" });
});

test("signed out and deleted accounts are refused", async () => {
  assert.equal((await get(null)).status, 401);
  assert.equal((await get("deleted")).status, 403);
});

test("TMS errors and bad bodies show unavailable (or the last good copy), never TMS's body", async () => {
  fakeTms.reply = () => ({ status: 500, body: { error: "boom", leaked: "secret" } });
  const stale = await get("alice", "?refresh=1");
  assert.equal(stale.body.state, "ok"); assert.equal(stale.body.stale, true);
  await pool.query("INSERT INTO accounts(id,email,full_name) VALUES('dina','dina@example.com','dina')");
  await pool.query("INSERT INTO system_access(account_id,system_id) VALUES('dina',1)");
  assert.deepEqual((await get("dina")).body, { state: "unavailable", openUrl: "https://tms.example.invalid/api/auth/lenog/login" });
  fakeTms.reply = () => ({ status: 200, body: { linked: true, items: "nope" } });
  assert.equal((await get("dina", "?refresh=1")).body.state, "unavailable");
  fakeTms.reply = () => ({ status: 200, body: { linked: false } });
  assert.equal((await get("dina", "?refresh=1")).body.state, "unlinked");
});

test("rate limited to 30 requests a minute per person", async () => {
  fakeTms.reply = () => ({ status: 200, body: { linked: true, total: 0, items: [] } });
  let limited = 0;
  for (let i = 0; i < 31; i++) if ((await get("carol")).status === 429) limited++;
  assert.ok(limited >= 1);
});
