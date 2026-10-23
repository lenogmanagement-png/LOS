import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { createHash, randomBytes } from "node:crypto";
import { exportJWK, generateKeyPair, createLocalJWKSet, jwtVerify } from "jose";
import pino from "pino";
import * as schema from "@workspace/db/schema";
import { oidcMemoryDatabase } from "./fixtures/oidc-memory-database";

// Real production app, routes, grant middleware, Drizzle SQL, token issuance,
// and JWT verification. Only external Clerk, database I/O and login tracking are
// fixtures. Never start src/index.ts (operator bootstrap) or use deployed keys.
delete process.env.DATABASE_URL; // A missed DB mock must fail before connecting.
process.env.OIDC_ISSUER = "https://los-release.example.invalid/api";
process.env.LOS_SWITCH_SYSTEM_ENABLED = "true";
delete process.env.LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS;
const issuer = process.env.OIDC_ISSUER;
const hash = (value: string) => createHash("sha256").update(value).digest("base64url");
const secret = randomBytes(32).toString("base64url");
const callback = "https://ticketing.example.invalid/api/auth/sso/callback";
const { privateKey, publicKey } = await generateKeyPair("ES256", { extractable: true });
const publicJwk = { ...await exportJWK(publicKey), kid: "release-fixture", alg: "ES256", use: "sig" };
const records: Record<string, Record<string, unknown>[]> = {
  accounts: ["alice", "bob", "root"].map(id => ({ id, email: `${id}@example.invalid`, full_name: id, role: id === "root" ? "superadmin" : "user", created_at: new Date().toISOString(), password_reset_required: false, auth_version: 0 })),
  systems: [
    { id: 41, client_id: "sys_ticketing_fixture", client_secret_hash: hash(secret), name: "Ticketing", launch_url: "https://ticketing.example.invalid/api/auth/sso/start", redirect_uris: [callback], description: "", details: "", modules: [], created_at: new Date().toISOString() },
    { id: 52, client_id: "sys_hrms_fixture", client_secret_hash: hash("different-fixture-secret"), name: "HRMS", launch_url: "https://hrms.example.invalid/api/auth/sso/start", redirect_uris: ["https://hrms.example.invalid/api/auth/sso/callback"], description: "", details: "", modules: [], created_at: new Date().toISOString() },
  ],
  system_access: [{ account_id: "alice", system_id: 41 }, { account_id: "alice", system_id: 52 }, { account_id: "bob", system_id: 52 }],
  sso_keys: [{ kid: "release-fixture", private_jwk: await exportJWK(privateKey), public_jwk: publicJwk, created_at: new Date().toISOString() }],
};
const database = oidcMemoryDatabase(records);
mock.module("@workspace/db", { namedExports: { ...schema, db: database.db } });
mock.module("@clerk/express", { namedExports: {
  clerkMiddleware: () => (req: any, _res: any, next: () => void) => { req.auth = { userId: req.headers["x-fixture-user"] || null }; next(); },
  getAuth: (req: any) => req.auth,
  clerkClient: new Proxy({}, { get() { throw new Error("Unexpected external Clerk call"); } }),
} });
mock.module(new URL("../src/lib/login-tracking.ts", import.meta.url).href, { namedExports: { recordLoginSession: async () => {} } });
mock.module(new URL("../src/lib/logger.ts", import.meta.url).href, { namedExports: { logger: pino({ enabled: false }) } });
const { default: app } = await import("../src/app");
const server = app.listen(0, "127.0.0.1");
await new Promise<void>(resolve => server.once("listening", resolve));
const address = server.address();
assert.ok(address && typeof address === "object");
const base = `http://127.0.0.1:${address.port}/api`;
after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));

async function request(path: string, options: { user?: string; data?: object; form?: object; headers?: Record<string, string>; method?: string } = {}) {
  const headers = { ...(options.user ? { "x-fixture-user": options.user } : {}), ...options.headers };
  const body = options.form ? new URLSearchParams(options.form as Record<string, string>).toString() : options.data ? JSON.stringify(options.data) : undefined;
  if (body) headers["content-type"] = options.form ? "application/x-www-form-urlencoded" : "application/json";
  const response = await fetch(`${base}${path}`, { method: options.method ?? (body ? "POST" : "GET"), headers, body, redirect: "manual" });
  const text = await response.text();
  return { status: response.status, headers: response.headers, body: response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : text };
}
function authorization(overrides: object = {}) {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, params: { client_id: "sys_ticketing_fixture", redirect_uri: callback, response_type: "code", scope: "openid email profile los:systems", state: "fixture-state", nonce: "fixture-nonce", code_challenge_method: "S256", code_challenge: hash(verifier), ...overrides } };
}
async function authorize(overrides: object = {}, user = "alice") {
  const transaction = authorization(overrides);
  const response = await request("/oidc/authorize/approve", { user, data: transaction.params });
  assert.equal(response.status, 200);
  const redirect = new URL(response.body.redirectTo);
  assert.equal(redirect.origin + redirect.pathname, callback);
  assert.equal(redirect.searchParams.get("iss"), issuer);
  assert.equal(redirect.searchParams.get("state"), "fixture-state");
  const code = redirect.searchParams.get("code");
  assert.ok(code, "Authorization must yield a code");
  return { ...transaction, code };
}
async function exchange(transaction: { verifier: string; code: string }, overrides: object = {}, basic = false) {
  const form = { grant_type: "authorization_code", code: transaction.code, redirect_uri: callback, code_verifier: transaction.verifier, ...(basic ? {} : { client_id: "sys_ticketing_fixture", client_secret: secret }), ...overrides };
  const headers = basic ? { authorization: `Basic ${Buffer.from(`${encodeURIComponent("sys_ticketing_fixture")}:${encodeURIComponent(secret)}`).toString("base64")}` } : undefined;
  return request("/oidc/token", { form, headers });
}

test("Production discovery exposes the catalog scope and unchanged OIDC endpoint/authentication contract", async () => {
  const response = await request("/.well-known/openid-configuration");
  assert.equal(response.status, 200);
  assert.equal(response.body.issuer, issuer);
  assert.ok(response.body.scopes_supported.includes("los:systems"));
  assert.deepEqual(response.body.grant_types_supported, ["authorization_code", "client_credentials"]);
  assert.ok(!response.body.scopes_supported.includes("los:integration"), "The data connection scope is never requested at authorize");
  assert.deepEqual(response.body.token_endpoint_auth_methods_supported, ["client_secret_basic", "client_secret_post"]);
  assert.equal(response.body.userinfo_endpoint, `${issuer}/oidc/userinfo`);
  assert.equal(response.body.authorization_endpoint, `${issuer}/oidc/authorize`);
  assert.equal(response.body.token_endpoint, `${issuer}/oidc/token`);
});

test("Production API mounts and actual account middleware protect navigation and preserve the legacy catalog", async () => {
  assert.equal((await request("/navigation/systems")).status, 401);
  assert.equal((await request("/navigation/systems/41/launch")).status, 401);
  assert.equal((await request("/navigation/systems", { user: "unknown" })).status, 403);
  const catalog = await request("/navigation/systems", { user: "alice" });
  assert.equal(catalog.status, 200);
  assert.deepEqual(catalog.body.map((row: any) => row.id), [52, 41]);
  assert.equal(catalog.headers.get("cache-control"), "no-store");
  assert.deepEqual((await request("/navigation/systems", { user: "root" })).body, []);
  assert.equal((await request("/navigation/systems/41/launch", { user: "bob" })).status, 403);
  assert.equal((await request("/navigation/systems/41/launch", { user: "alice" })).body.redirectTo, records.systems[0].launch_url);
  assert.equal((await request("/systems", { user: "alice" })).body.length, 2);
  assert.equal((await request("/account/systems", { user: "bob" })).body.find((row: any) => row.id === 41).launchUrl, undefined);
  assert.equal((await request("/me", { user: "alice" })).body.id, "alice");
});

test("Authorization protocol entry preserves state/nonce/PKCE and hands off to the existing Portal frontend", async () => {
  const { params } = authorization();
  const response = await request(`/oidc/authorize?${new URLSearchParams(params)}`);
  assert.equal(response.status, 303);
  const url = new URL(response.headers.get("location")!, base);
  assert.equal(url.pathname, "/authorize");
  for (const [key, value] of Object.entries(params)) assert.equal(url.searchParams.get(key), value);
});

test("Unregistered callbacks/clients never redirect and PKCE/openid requirements remain enforced", async () => {
  for (const overrides of [{ client_id: "unknown" }, { redirect_uri: callback + "/" }, { redirect_uri: "https://evil.example.invalid/callback" }]) {
    const { params } = authorization(overrides);
    const response = await request(`/oidc/authorize?${new URLSearchParams(params)}`);
    assert.equal(response.status, 400);
    assert.equal(response.headers.get("location"), null);
  }
  for (const overrides of [{ code_challenge_method: "plain" }, { code_challenge: "short" }, { scope: "email los:systems" }, { response_type: "token" }]) {
    const { params } = authorization(overrides);
    const response = await request("/oidc/authorize/approve", { user: "alice", data: params });
    assert.ok(new URL(response.body.redirectTo).searchParams.get("error"));
    assert.equal(new URL(response.body.redirectTo).searchParams.get("code"), null);
  }
});

test("Authorization requires current login and source grant, enforces prompt=none and cross-site write protection", async () => {
  const { params } = authorization();
  assert.equal((await request("/oidc/authorize/approve", { data: params })).body.loginRequired, true);
  const none = await request("/oidc/authorize/approve", { data: { ...params, prompt: "none" } });
  assert.equal(new URL(none.body.redirectTo).searchParams.get("error"), "login_required");
  for (const user of ["bob", "unknown", "root"]) {
    const denied = await request("/oidc/authorize/approve", { user, data: params });
    assert.equal(new URL(denied.body.redirectTo).searchParams.get("error"), "access_denied");
  }
  assert.equal((await request("/oidc/authorize/approve", { user: "alice", data: params, headers: { "sec-fetch-site": "cross-site" } })).status, 403);
});

test("Full opt-in code exchange issues verified audience-bound tokens and userinfo returns only granted navigation", async () => {
  const transaction = await authorize({ scope: "openid email profile los:systems unknown-scope" });
  const grant = records.oidc_codes.find(row => row.code_hash === hash(transaction.code))!;
  assert.equal(grant.scope, "openid email profile los:systems");
  const remainingMs = new Date(String(grant.expires_at)).getTime() - Date.now();
  assert.ok(remainingMs > 55_000 && remainingMs <= 60_000, "Codes must have the existing sixty-second deadline");
  const response = await exchange(transaction);
  assert.equal(response.status, 200);
  assert.equal(response.body.scope, "openid email profile los:systems");
  assert.equal(response.body.expires_in, 600);
  const keySet = createLocalJWKSet({ keys: [publicJwk] });
  const identity = (await jwtVerify(response.body.id_token, keySet, { issuer, audience: "sys_ticketing_fixture" })).payload;
  assert.equal(identity.sub, "alice");
  assert.equal(identity.nonce, "fixture-nonce");
  assert.equal(Number(identity.exp) - Number(identity.iat), 600);
  assert.equal(identity.authorized_systems, undefined);
  assert.equal(identity.role, undefined);
  const access = (await jwtVerify(response.body.access_token, keySet, { issuer, audience: `${issuer}/oidc/userinfo`, typ: "at+jwt" })).payload;
  assert.equal(access.scope, "openid email profile los:systems");
  assert.equal(access.client_id, "sys_ticketing_fixture");
  assert.equal(Number(access.exp) - Number(access.iat), 600);
  const info = await request("/oidc/userinfo", { headers: { authorization: `Bearer ${response.body.access_token}` } });
  assert.equal(info.status, 200);
  assert.equal(info.body.sub, "alice");
  assert.equal(info.body.current_system_id, 41);
  assert.deepEqual(info.body.authorized_systems.map((row: any) => row.id), [52, 41]);
  assert.equal(info.body.authorized_systems[0].clientSecretHash, undefined);
  assert.equal((await request("/oidc/userinfo", { headers: { authorization: `Bearer ${response.body.id_token}` } })).status, 401);
  assert.equal((await request("/navigation/systems", { headers: { authorization: `Bearer ${response.body.access_token}` } })).status, 401);
  assert.equal((await exchange(transaction)).body.error, "invalid_grant");
});

test("Legacy scope and client_secret_basic complete the real flow without navigation claims", async () => {
  const response = await exchange(await authorize({ scope: "openid email profile" }), {}, true);
  assert.equal(response.status, 200);
  const info = await request("/oidc/userinfo", { headers: { authorization: `Bearer ${response.body.access_token}` } });
  assert.deepEqual(info.body, { sub: "alice", email: "alice@example.invalid", email_verified: true, name: "alice" });
});

test("Code exchange rejects wrong secret, callback, PKCE, expired codes, and unsupported refresh grants", async () => {
  const credentials = await authorize();
  assert.equal((await exchange(credentials, { client_secret: "wrong-fixture-secret" })).body.error, "invalid_client");
  assert.equal((await exchange(credentials)).status, 200, "Invalid client authentication must not consume a legitimate code");
  for (const overrides of [{ redirect_uri: callback + "/" }, { code_verifier: randomBytes(32).toString("base64url") }]) {
    assert.equal((await exchange(await authorize(), overrides)).body.error, "invalid_grant");
  }
  const expired = await authorize();
  records.oidc_codes.find(row => row.code_hash === hash(expired.code))!.expires_at = new Date(Date.now() - 1000).toISOString();
  assert.equal((await exchange(expired)).body.error, "invalid_grant");
  assert.equal((await exchange(await authorize(), { grant_type: "refresh_token" })).body.error, "unsupported_grant_type");
});

test("Grant removal between authorization and redemption prevents tokens; removal after redemption invalidates userinfo", async () => {
  const saved = [...records.system_access];
  try {
    const transaction = await authorize();
    records.system_access = records.system_access.filter(row => !(row.account_id === "alice" && row.system_id === 41));
    assert.equal((await exchange(transaction)).body.error, "invalid_grant");
    records.system_access = [...saved];
    const success = await exchange(await authorize());
    records.system_access = records.system_access.filter(row => !(row.account_id === "alice" && row.system_id === 41));
    assert.equal((await request("/oidc/userinfo", { headers: { authorization: `Bearer ${success.body.access_token}` } })).status, 401);
  } finally { records.system_access = saved; }
});

test("Concurrent code redemption issues tokens exactly once and all fixture SQL stays in memory", async () => {
  const transaction = await authorize();
  const result = await Promise.all([exchange(transaction), exchange(transaction)]);
  assert.deepEqual(result.map(row => row.status).sort(), [200, 400]);
  assert.ok(database.statements.some(text => text.startsWith('delete from "oidc_codes"')));
  assert.ok(database.statements.some(text => text.startsWith('insert into "system_visits"')));
});

test("API-only pilot release advertises scope but defaults off for regular users without breaking normal sign-in/homepage access", async () => {
  delete process.env.LOS_SWITCH_SYSTEM_ENABLED;
  const existingRecords = JSON.stringify({ accounts: records.accounts, systems: records.systems, grants: records.system_access });
  try {
    assert.ok((await request("/.well-known/openid-configuration")).body.scopes_supported.includes("los:systems"));
    assert.equal((await request("/navigation/status")).status, 401);
    assert.deepEqual((await request("/navigation/status", { user: "alice" })).body, { enabled: false });
    assert.deepEqual((await request("/navigation/status", { user: "root" })).body, { enabled: true });
    assert.equal((await request("/navigation/systems", { user: "alice" })).body.code, "switch_system_disabled");
    assert.equal((await request("/navigation/systems/41/launch", { user: "alice" })).status, 403);
    assert.equal((await request("/systems", { user: "alice" })).body.length, 2);
    assert.equal((await request("/account/systems", { user: "alice" })).body.find((row: any) => row.id === 41).hasAccess, true);
    const issued = await exchange(await authorize());
    assert.equal(issued.status, 200);
    const info = await request("/oidc/userinfo", { headers: { authorization: `Bearer ${issued.body.access_token}` } });
    assert.deepEqual(info.body, { sub: "alice", email: "alice@example.invalid", email_verified: true, name: "alice" });
    process.env.LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS = "alice";
    assert.deepEqual((await request("/navigation/status", { user: "alice" })).body, { enabled: true });
    assert.equal((await request("/oidc/userinfo", { headers: { authorization: `Bearer ${issued.body.access_token}` } })).body.current_system_id, 41);
    assert.equal((await request("/navigation/systems/41/launch", { user: "bob" })).status, 403);
    delete process.env.LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS;
    assert.equal((await request("/oidc/userinfo", { headers: { authorization: `Bearer ${issued.body.access_token}` } })).body.authorized_systems, undefined);
    assert.equal(JSON.stringify({ accounts: records.accounts, systems: records.systems, grants: records.system_access }), existingRecords);
  } finally { process.env.LOS_SWITCH_SYSTEM_ENABLED = "true"; delete process.env.LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS; }
});

const integrationToken = (form: object = {}, clientSecret = secret) =>
  request("/oidc/token", { form: { grant_type: "client_credentials", client_id: "sys_ticketing_fixture", client_secret: clientSecret, ...form } });
const bearer = (token: string) => ({ headers: { authorization: `Bearer ${token}` } });

test("Data connection: client_credentials needs the connection on, and its token works only at /integration/v1", async () => {
  const ticketing = records.systems[0];
  try {
    assert.equal((await integrationToken()).body.error, "unauthorized_client", "Off by default");
    ticketing.integration_enabled = true;
    assert.equal((await integrationToken({}, "wrong-fixture-secret")).status, 401);
    assert.equal((await integrationToken({ scope: "openid" })).body.error, "invalid_scope");
    const issued = await integrationToken({ scope: "los:integration" });
    assert.equal(issued.status, 200);
    assert.equal(issued.body.scope, "los:integration");
    assert.equal(issued.body.id_token, undefined);
    const keySet = createLocalJWKSet({ keys: [publicJwk] });
    const claims = (await jwtVerify(issued.body.access_token, keySet, { issuer, audience: `${issuer}/integration`, typ: "at+jwt" })).payload;
    assert.equal(claims.sub, "sys_ticketing_fixture");

    const status = await request("/integration/v1/status", bearer(issued.body.access_token));
    assert.equal(status.status, 200);
    assert.deepEqual(status.body.system, { id: 41, name: "Ticketing" });
    assert.equal(status.headers.get("cache-control"), "no-store");
    assert.equal((await request("/integration/v1/status")).status, 401);
    assert.equal((await request("/oidc/userinfo", bearer(issued.body.access_token))).status, 401, "Integration tokens are not user tokens");
    const userTokens = await exchange(await authorize());
    for (const token of [userTokens.body.access_token, userTokens.body.id_token]) {
      assert.equal((await request("/integration/v1/status", bearer(token))).status, 401, "User tokens are not integration tokens");
    }

    ticketing.integration_enabled = false;
    assert.equal((await request("/integration/v1/status", bearer(issued.body.access_token))).status, 401, "Turning it off stops issued tokens");
  } finally { delete ticketing.integration_enabled; }
});

test("Data connection: Lenog's outbound tokens are short-lived and can't pass as ID tokens", async () => {
  const { signIntegrationRequest } = await import("../src/lib/sso");
  const token = await signIntegrationRequest("sys_ticketing_fixture");
  const keySet = createLocalJWKSet({ keys: [publicJwk] });
  const { payload } = await jwtVerify(token, keySet, { issuer, audience: "lenog-integration:sys_ticketing_fixture", typ: "los-integration+jwt" });
  assert.equal(payload.sub, "lenog");
  assert.equal(Number(payload.exp) - Number(payload.iat), 60);
  await assert.rejects(jwtVerify(token, keySet, { issuer, audience: "sys_ticketing_fixture" }));
});

test("Data connection settings are superadmin-only and accept only https addresses", async () => {
  assert.equal((await request("/admin/systems/41/integration", { method: "PUT", user: "alice", data: { enabled: true } })).status, 403);
  for (const url of ["http://ticketing.example.invalid/api", "not a url", "https://ticketing.example.invalid/#x"]) {
    assert.equal((await request("/admin/systems/41/integration", { method: "PUT", user: "root", data: { enabled: true, url } })).status, 400);
  }
  assert.equal((await request("/admin/systems/41/integration/test", { user: "alice", data: {} })).status, 403);
  assert.equal((await request("/admin/systems/41/integration/test", { user: "root", data: {} })).status, 400, "Nothing to call while off");
});
