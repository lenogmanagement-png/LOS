import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import express from "express";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@workspace/db/schema";

// Disposable schema in the development database; public tables and Clerk are never touched.
if (!process.env.CLERK_SECRET_KEY?.startsWith("sk_test_") || !process.env.REPLIT_DEV_DOMAIN?.endsWith(".replit.dev")) throw new Error("Tests require development bindings.");
const require = createRequire(new URL("../../../lib/db/package.json", import.meta.url));
const { Pool } = require("pg");
const namespace = `los_direct_launch_test_${randomUUID().replaceAll("-", "")}`;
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
for (const table of ["accounts", "systems", "system_access", "access_requests"]) {
  await setup.query(`CREATE TABLE "${namespace}"."${table}" (LIKE public."${table}" INCLUDING ALL)`);
}
for (const id of ["granted", "ungranted", "deleted", "reset"]) {
  await pool.query("INSERT INTO accounts(id,email,full_name,deleted_at,password_reset_required) VALUES($1,$2,$1,$3,$4)", [id, `${id}@example.invalid`, id === "deleted" ? new Date() : null, id === "reset"]);
}
const SOP = 1, OTHER = 2, UNSAFE = 3;
await pool.query("INSERT INTO systems(id,client_id,client_secret_hash,name,launch_url,redirect_uris) VALUES ($1,'sys_sop','x','SOP Creation & Development','https://sop.example.invalid/api/auth/lenog/login','{https://sop.example.invalid/api/auth/lenog/callback}'),($2,'sys_other','x','Other System','https://other.example.invalid/login','{https://other.example.invalid/cb}'),($3,'sys_unsafe','x','Unsafe','http://unsafe.example.invalid/login','{https://unsafe.example.invalid/cb}')", [SOP, OTHER, UNSAFE]);
for (const [account, system] of [["granted", SOP], ["granted", OTHER], ["granted", UNSAFE], ["deleted", SOP], ["reset", SOP], ["ungranted", OTHER]] as const) {
  await pool.query("INSERT INTO system_access(account_id,system_id) VALUES($1,$2)", [account, system]);
}
mock.module("@workspace/db", { namedExports: { ...schema, db: drizzle(pool, { schema }), pool } });
mock.module("@clerk/express", { namedExports: { getAuth: (req: any) => ({ userId: req.headers["x-test-user"] || null }) } });
mock.module(new URL("../src/lib/login-tracking.ts", import.meta.url).href, { namedExports: { recordLoginSession: async () => {} } });
const { default: router } = await import("../src/routes/access-requests");
const app = express();
app.use(express.json()); app.use(router);
server = app.listen(0, "127.0.0.1");
await new Promise<void>(resolve => server!.once("listening", resolve));
const address = server.address(); assert.ok(address && typeof address === "object");
const base = `http://127.0.0.1:${address.port}`;
async function get(path: string, user: string | null = "granted") {
  const response = await fetch(base + path, { headers: user ? { "x-test-user": user } : {} });
  return { status: response.status, body: await response.json(), cache: response.headers.get("cache-control") };
}

test("CRM is flagged by its exact registry name only", async () => {
  const { isDirectLaunchSystem } = await import("../src/lib/direct-launch");
  assert.equal(isDirectLaunchSystem("LENOG CRM"), true);
  assert.equal(isDirectLaunchSystem(" LENOG CRM "), true);
  for (const name of ["lenog crm", "CRM", "LENOG CRM Dev", "CRM Management System"]) assert.equal(isDirectLaunchSystem(name), false, name);
});
test("Only SOP is flagged for direct launch; the address is still sent only to users with access", async () => {
  const granted = (await get("/account/systems")).body as any[];
  assert.deepEqual(granted.map(s => [s.name, s.directLaunch]), [["Other System", false], ["SOP Creation & Development", true], ["Unsafe", false]]);
  assert.equal(granted.find(s => s.id === SOP).launchUrl, "https://sop.example.invalid/api/auth/lenog/login");
  const ungranted = (await get("/account/systems", "ungranted")).body as any[];
  const sop = ungranted.find(s => s.id === SOP);
  assert.equal(sop.hasAccess, false);
  assert.equal(sop.directLaunch, true);
  assert.equal("launchUrl" in sop, false);
});

test("Authorized user gets the registry login-start address, uncached", async () => {
  const result = await get(`/account/systems/${SOP}/launch`);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { redirectTo: "https://sop.example.invalid/api/auth/lenog/login" });
  assert.equal(result.cache, "no-store");
});

test("Unauthorized, signed-out, deleted and reset-required accounts get no address", async () => {
  const denied = await get(`/account/systems/${SOP}/launch`, "ungranted");
  assert.equal(denied.status, 403);
  assert.equal(denied.body.code, "no_access");
  assert.equal(JSON.stringify(denied.body).includes("sop.example.invalid"), false);
  assert.equal((await get(`/account/systems/${SOP}/launch`, null)).status, 401);
  assert.equal((await get(`/account/systems/${SOP}/launch`, "deleted")).status, 403);
  assert.equal((await get(`/account/systems/${SOP}/launch`, "reset")).status, 403);
});

test("Access removed after the page loaded is caught at click time", async () => {
  await pool.query("DELETE FROM system_access WHERE account_id='granted' AND system_id=$1", [SOP]);
  assert.equal((await get(`/account/systems/${SOP}/launch`)).status, 403);
  await pool.query("INSERT INTO system_access(account_id,system_id) VALUES('granted',$1)", [SOP]);
  assert.equal((await get(`/account/systems/${SOP}/launch`)).status, 200);
});

test("Invalid IDs, unknown systems and unsafe stored addresses are refused", async () => {
  for (const id of ["0", "-1", "abc", "1.5", "99999999999", "2147483648"]) assert.equal((await get(`/account/systems/${id}/launch`)).status, 400, id);
  assert.equal((await get("/account/systems/999/launch")).status, 403);
  assert.equal((await get(`/account/systems/${UNSAFE}/launch`)).status, 403);
});
