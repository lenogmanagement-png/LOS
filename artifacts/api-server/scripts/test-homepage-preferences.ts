import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, mock, test } from "node:test";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import express from "express";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@workspace/db/schema";

if (!process.env.CLERK_SECRET_KEY?.startsWith("sk_test_") || !process.env.REPLIT_DEV_DOMAIN?.endsWith(".replit.dev")) throw new Error("Tests require development bindings.");
const require = createRequire(new URL("../../../lib/db/package.json", import.meta.url));
const { Pool } = require("pg");
const namespace = `los_pins_test_${randomUUID().replaceAll("-", "")}`;
const setup = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${namespace}`, max: 4 });
let server: ReturnType<typeof import("node:http").createServer> | undefined;
after(async () => {
  if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
  await pool.end();
  await setup.query(`DROP SCHEMA IF EXISTS "${namespace}" CASCADE`);
  await setup.end();
});
await setup.query(`CREATE SCHEMA "${namespace}"`);
for (const table of ["accounts", "systems", "system_access"]) {
  await setup.query(`CREATE TABLE "${namespace}"."${table}" (LIKE public."${table}" INCLUDING ALL)`);
}
const migration = await readFile(new URL("../../../lib/db/migrations/20261027_homepage_preferences.sql", import.meta.url), "utf8");
await pool.query(migration);
await pool.query(migration);
for (const id of ["alice", "bob", "carol", "deleted", "reset"]) {
  await pool.query("INSERT INTO accounts(id,email,full_name,deleted_at,password_reset_required) VALUES($1,$2,$1,$3,$4)", [id, `${id}@example.invalid`, id === "deleted" ? new Date() : null, id === "reset"]);
}
const names = ["HSEMS", "HRMS", "OPS", "PHS", "Task Management", "Ticketing Management"];
for (let i = 0; i < names.length; i++) {
  await pool.query("INSERT INTO systems(id,client_id,client_secret_hash,name,launch_url) VALUES($1,$2,'test',$3,$4)", [i + 1, `client-${i}`, names[i], `https://example.invalid/${i}/login`]);
  for (const account of ["alice", "bob"]) await pool.query("INSERT INTO system_access(account_id,system_id) VALUES($1,$2)", [account, i + 1]);
}
const snapshot = async () => (await pool.query("SELECT row_to_json(a) AS row FROM accounts a ORDER BY id")).rows.concat((await pool.query("SELECT row_to_json(s) AS row FROM systems s ORDER BY id")).rows, (await pool.query("SELECT row_to_json(g) AS row FROM system_access g ORDER BY account_id,system_id")).rows);
const before = await snapshot();
mock.module("@workspace/db", { namedExports: { ...schema, db: drizzle(pool, { schema }), pool } });
mock.module("@clerk/express", { namedExports: { getAuth: (req: any) => ({ userId: req.headers["x-test-user"] || null }) } });
mock.module(new URL("../src/lib/login-tracking.ts", import.meta.url).href, { namedExports: { recordLoginSession: async () => {} } });
const { default: router } = await import("../src/routes/homepage-preferences");
const app = express();
app.use(express.json()); app.use(router);
app.use(((error: any, _req: any, res: any, _next: any) => res.status(500).json({ error: error.message })) as express.ErrorRequestHandler);
server = app.listen(0, "127.0.0.1");
await new Promise<void>(resolve => server!.once("listening", resolve));
const address = server.address(); assert.ok(address && typeof address === "object");
const base = `http://127.0.0.1:${address.port}`;
async function request(path = "/account/homepage-preferences", method = "GET", data?: object, user: string | null = "alice", headers: Record<string, string> = {}) {
  const response = await fetch(base + path, { method, headers: { ...(user ? { "x-test-user": user } : {}), "content-type": "application/json", ...headers }, body: data ? JSON.stringify(data) : undefined });
  return { status: response.status, body: await response.json(), cache: response.headers.get("cache-control") };
}
const preferences = (user = "alice") => request(undefined, "GET", undefined, user);
const pin = (id: number | string, pinned: boolean, user = "alice") => request(`/account/system-pins/${id}`, "PUT", { pinned }, user);

test("Default preferences require no backfill; every endpoint requires an active authenticated account", async () => {
  assert.deepEqual((await preferences()).body, { tab: "all", pinnedSystemIds: [] });
  assert.equal((await preferences()).cache, "no-store");
  for (const [path, method, body] of [["/account/homepage-preferences", "GET", undefined], ["/account/homepage-preferences", "PUT", { tab: "pinned" }], ["/account/system-pins/1", "PUT", { pinned: true }]] as const) {
    for (const [user, status] of [[null, 401], ["missing", 403], ["deleted", 403], ["reset", 403]] as const) assert.equal((await request(path, method, body, user)).status, status);
    if (method === "PUT") assert.equal((await request(path, method, body, "alice", { "sec-fetch-site": "cross-site" })).status, 403);
  }
});
test("All six systems pin/unpin idempotently and restore from the database on subsequent requests", async () => {
  for (let id = 1; id <= 6; id++) {
    assert.equal((await pin(id, true)).status, 200);
    assert.equal((await pin(id, true)).status, 200);
  }
  assert.deepEqual((await preferences()).body.pinnedSystemIds, [1, 2, 3, 4, 5, 6]);
  for (let id = 1; id <= 6; id++) {
    assert.equal((await pin(id, false)).status, 200);
    assert.equal((await pin(id, false)).status, 200);
  }
  assert.deepEqual((await preferences()).body.pinnedSystemIds, []);
});
test("Users have independent pins and tabs; supplied identity fields are rejected", async () => {
  await pin(1, true); await pin(6, true); await pin(3, true, "bob"); await pin(4, true, "bob");
  assert.equal((await request(undefined, "PUT", { tab: "pinned" })).status, 200);
  assert.deepEqual((await preferences()).body, { tab: "pinned", pinnedSystemIds: [1, 6] });
  assert.deepEqual((await preferences("bob")).body, { tab: "all", pinnedSystemIds: [3, 4] });
  assert.deepEqual((await preferences("carol")).body, { tab: "all", pinnedSystemIds: [] });
  assert.equal((await request("/account/system-pins/2", "PUT", { pinned: true, accountId: "bob" })).status, 400);
  assert.equal((await request(undefined, "PUT", { tab: "all", accountId: "bob" })).status, 400);
  assert.deepEqual((await request("/account/homepage-preferences?accountId=bob")).body, (await preferences()).body);
});
test("Invalid inputs and unauthorized systems are rejected without changing existing accounts, systems or grants", async () => {
  for (const id of [0, -1, "nope", "1.5", "1e0", "2147483648"]) assert.equal((await pin(id, true)).status, 400);
  for (const body of [{}, { pinned: "true" }, { pinned: null }]) assert.equal((await request("/account/system-pins/1", "PUT", body)).status, 400);
  for (const body of [{}, { tab: "other" }, { tab: null }]) assert.equal((await request(undefined, "PUT", body)).status, 400);
  assert.equal((await pin(9999, true)).status, 403);
  assert.equal((await pin(1, true, "carol")).status, 403);
  assert.deepEqual(await snapshot(), before);
});
test("Revocation removes the pin, prevents repinning, and does not restore it after regrant", async () => {
  await pool.query("DELETE FROM system_access WHERE account_id='alice' AND system_id=1");
  assert.deepEqual((await preferences()).body.pinnedSystemIds, [6]);
  assert.equal((await pin(1, true)).status, 403);
  assert.equal((await pin(1, false)).status, 200);
  await pool.query("INSERT INTO system_access(account_id,system_id) VALUES('alice',1)");
  assert.deepEqual((await preferences()).body.pinnedSystemIds, [6]);
  await assert.rejects(pool.query("INSERT INTO system_pins VALUES('carol',1)"), (error: any) => error.code === "23503");
  await assert.rejects(pool.query("INSERT INTO homepage_preferences VALUES('carol','invalid')"), (error: any) => error.code === "23514");
});
