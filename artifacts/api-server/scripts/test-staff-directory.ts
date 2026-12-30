import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import express from "express";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@workspace/db/schema";

// The staff list for HRMS: real token endpoint, routes and signing key on a disposable database schema.
// Clerk is mocked; public tables are never touched.
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
process.env.OIDC_ISSUER = "https://lenog.test.invalid/api";
process.env.LOS_STAFF_DIRECTORY_CLIENT_IDS = "sys_dev_hrms, sys_hrms";
const require = createRequire(new URL("../../../lib/db/package.json", import.meta.url));
const { Pool } = require("pg");
const namespace = `los_staff_test_${randomUUID().replaceAll("-", "")}`;
const setup = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const pool = new Pool({ connectionString: process.env.DATABASE_URL, options: `-c search_path=${namespace}`, max: 4 });
let server: import("node:http").Server;
after(async () => {
  await new Promise<void>(resolve => { server.close(() => resolve()); server.closeAllConnections(); });
  await pool.end();
  await setup.query(`DROP SCHEMA IF EXISTS "${namespace}" CASCADE`);
  await setup.end();
});
await setup.query(`CREATE SCHEMA "${namespace}"`);
for (const table of ["departments", "accounts", "systems", "system_access", "sso_keys"]) {
  await setup.query(`CREATE TABLE "${namespace}"."${table}" (LIKE public."${table}" INCLUDING ALL)`);
}
mock.module("@workspace/db", { namedExports: { ...schema, db: drizzle(pool, { schema }), pool } });
mock.module("@clerk/express", { namedExports: { getAuth: () => ({ userId: null }), clerkClient: {} } });
mock.module(new URL("../src/lib/login-tracking.ts", import.meta.url).href, { namedExports: { recordLoginSession: async () => {} } });

const { default: integration } = await import("../src/routes/integration");
const { default: oidc } = await import("../src/routes/oidc");
const { parseStaffQuery, staffDirectoryClientIds } = await import("../src/lib/staff-directory");
const app = express();
app.use(express.json(), express.urlencoded({ extended: false }));
app.use((req, _res, next) => { (req as any).log = { warn() {}, info() {}, error() {} }; next(); });
app.use(oidc, integration);
server = app.listen(0, "127.0.0.1");
await new Promise<void>(resolve => server.once("listening", resolve));
const base = `http://127.0.0.1:${(server.address() as import("node:net").AddressInfo).port}`;

const SECRET = "fixture-secret";
await pool.query("INSERT INTO departments(id,name) VALUES(1,'Finance')");
for (const [id, department, deleted] of [["a_alice", 1, null], ["b_bob", null, null], ["c_carol", null, null], ["d_gone", 1, new Date()]] as const) {
  await pool.query("INSERT INTO accounts(id,email,full_name,department_id,deleted_at,role) VALUES($1,$2,$3,$4,$5,'user')", [id, `${id}@example.com`, `${id} Name`, department, deleted]);
}
for (const [id, clientId] of [[1, "sys_hrms"], [2, "sys_tms"]] as const) {
  await pool.query("INSERT INTO systems(id,client_id,client_secret_hash,name,launch_url,integration_enabled) VALUES($1,$2,$3,$2,'https://x.example.invalid',true)",
    [id, clientId, createHash("sha256").update(SECRET).digest("base64url")]);
}
await pool.query("INSERT INTO system_access(account_id,system_id) VALUES('a_alice',1),('b_bob',2),('d_gone',1)");

async function token(clientId: string) {
  const response = await fetch(`${base}/oidc/token`, {
    method: "POST",
    headers: { authorization: `Basic ${Buffer.from(`${clientId}:${SECRET}`).toString("base64")}`, "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials&scope=los:integration",
  });
  assert.equal(response.status, 200);
  return (await response.json() as { access_token: string }).access_token;
}
async function staff(bearer: string | null, query = "") {
  const response = await fetch(`${base}/integration/v1/staff${query}`, { headers: bearer ? { authorization: `Bearer ${bearer}` } : {} });
  return { status: response.status, cache: response.headers.get("cache-control"), body: await response.json() as any };
}

test("client IDs come from the setting, and nothing is allowed when it is empty", () => {
  assert.deepEqual(staffDirectoryClientIds(" a , b,,"), ["a", "b"]);
  assert.deepEqual(staffDirectoryClientIds(""), []);
});

test("query limits", () => {
  assert.deepEqual(parseStaffQuery({}), { limit: 100, cursor: null });
  assert.deepEqual(parseStaffQuery({ limit: "500", cursor: "x" }), { limit: 500, cursor: "x" });
  for (const bad of [{ limit: "0" }, { limit: "501" }, { limit: "-1" }, { limit: ["1"] }, { cursor: "" }, { cursor: ["x"] }]) assert.equal(parseStaffQuery(bad), null);
});

test("HRMS gets every registered person, whether or not they may open HRMS, and only these fields", async () => {
  const result = await staff(await token("sys_hrms"));
  assert.equal(result.status, 200);
  assert.equal(result.cache, "no-store");
  assert.deepEqual(result.body, {
    items: [
      { id: "a_alice", email: "a_alice@example.com", fullName: "a_alice Name", department: "Finance", hasAccess: true },
      { id: "b_bob", email: "b_bob@example.com", fullName: "b_bob Name", department: null, hasAccess: false },
      { id: "c_carol", email: "c_carol@example.com", fullName: "c_carol Name", department: null, hasAccess: false },
    ],
    nextCursor: null,
  });
});

test("pages follow the cursor without gaps or repeats", async () => {
  const bearer = await token("sys_hrms");
  const first = await staff(bearer, "?limit=2");
  assert.equal(first.body.nextCursor, "b_bob");
  const second = await staff(bearer, `?limit=2&cursor=${first.body.nextCursor}`);
  assert.deepEqual([...first.body.items, ...second.body.items].map((p: any) => p.id), ["a_alice", "b_bob", "c_carol"]);
  assert.equal(second.body.nextCursor, null);
  assert.equal((await staff(bearer, "?limit=999")).status, 400);
});

test("other connected systems, missing tokens and a connection turned off are refused", async () => {
  assert.deepEqual(await staff(await token("sys_tms")).then(r => [r.status, r.body]), [403, { error: "forbidden_resource" }]);
  assert.equal((await staff(null)).status, 401);
  const bearer = await token("sys_hrms");
  await pool.query("UPDATE systems SET integration_enabled=false WHERE id=1");
  assert.equal((await staff(bearer)).status, 401);
  await pool.query("UPDATE systems SET integration_enabled=true WHERE id=1");
});
