import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import express from "express";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@workspace/db/schema";

// Shared chat: the real routes against a disposable database schema. Clerk is mocked; public tables are never touched.
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const require = createRequire(new URL("../../../lib/db/package.json", import.meta.url));
const { Pool } = require("pg");
const namespace = `los_portal_messages_test_${randomUUID().replaceAll("-", "")}`;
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
for (const table of ["accounts", "portal_messages", "audit_log", "login_sessions"]) {
  await setup.query(`CREATE TABLE "${namespace}"."${table}" (LIKE public."${table}" INCLUDING ALL)`);
}
mock.module("@workspace/db", { namedExports: { ...schema, db: drizzle(pool, { schema }), pool } });
mock.module("@clerk/express", { namedExports: { getAuth: (req: any) => ({ userId: req.headers["x-test-user"] || null, sessionId: req.headers["x-test-session"] || null }) } });
mock.module(new URL("../src/lib/login-tracking.ts", import.meta.url).href, { namedExports: { recordLoginSession: async () => {} } });

const { default: router } = await import("../src/routes/portal-messages");
const app = express();
app.use(express.json());
app.use((req, _res, next) => { (req as any).log = { warn() {}, info() {}, error() {} }; next(); });
app.use(router);
const server = app.listen(0, "127.0.0.1");
servers.push(server);
await new Promise(resolve => server.once("listening", resolve));
const base = `http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}`;

for (const [id, role] of [["alice", "user"], ["bob", "user"], ["admin", "sysadmin"]]) {
  await pool.query("INSERT INTO accounts(id,email,full_name,role) VALUES($1,$2,$1,$3)", [id, `${id}@example.com`, role]);
}

const send = async (user: string, body: string, clientMessageId = randomUUID()) => {
  const response = await fetch(`${base}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-test-user": user },
    body: JSON.stringify({ body, clientMessageId }),
  });
  return { status: response.status, body: response.status === 204 ? undefined : await response.json() as any };
};

test("a retry with the same client ID returns the original message instead of a duplicate", async () => {
  const id = randomUUID();
  const first = await send("bob", "hello", id);
  const retry = await send("bob", "hello", id);
  assert.equal(first.status, 201);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.id, first.body.id);
  const { rows } = await pool.query("SELECT count(*)::int AS n FROM portal_messages WHERE sender_id = 'bob'");
  assert.equal(rows[0].n, 1);
});

test("only administrators can remove a message", async () => {
  const sent = await send("bob", "remove me");
  const asUser = await fetch(`${base}/manage/messages/${sent.body.id}`, { method: "DELETE", headers: { "x-test-user": "bob" } });
  assert.equal(asUser.status, 403);
  const asAdmin = await fetch(`${base}/manage/messages/${sent.body.id}`, { method: "DELETE", headers: { "x-test-user": "admin" } });
  assert.equal(asAdmin.status, 204);
});

test("one person can send at most 20 messages a minute; others are unaffected", async () => {
  const statuses: number[] = [];
  for (let i = 0; i < 21; i++) statuses.push((await send("alice", `message ${i}`)).status);
  assert.deepEqual(statuses.slice(0, 20), Array(20).fill(201));
  assert.equal(statuses[20], 429);
  assert.equal((await send("bob", "still fine")).status, 201);
});

test("sessions from before a forced sign-out are refused, and known sessions are served from memory", async () => {
  await pool.query("INSERT INTO accounts(id,email,full_name,role,sessions_invalid_before) VALUES('carol','carol@example.com','carol','user',now() - interval '1 hour')");
  await pool.query(`INSERT INTO login_sessions(session_id,account_id,signed_in_at) VALUES
    ('carol-new','carol',now()), ('carol-old','carol',now() - interval '2 hours')`);
  const list = (session: string) => fetch(`${base}/messages`, { headers: { "x-test-user": "carol", "x-test-session": session } });
  assert.equal((await list("carol-new")).status, 200);
  assert.equal((await list("carol-old")).status, 401);
  assert.equal((await list("carol-unknown")).status, 401);
  // Login rows never change once written, so a known session no longer needs a database read.
  await pool.query("DELETE FROM login_sessions WHERE session_id = 'carol-new'");
  assert.equal((await list("carol-new")).status, 200);
});
