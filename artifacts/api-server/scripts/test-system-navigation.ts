import assert from "node:assert/strict";
import { after, test } from "node:test";
import express, { type RequestHandler } from "express";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { drizzle } from "drizzle-orm/node-postgres";
import { createUserinfoHandler } from "../src/lib/oidc-userinfo";
import { verifyUserinfoAccessToken } from "../src/lib/oidc-access-token";
import { userClaims } from "../src/lib/oidc-claims";
import { supportedOidcScope } from "../src/lib/oidc-scopes";
import { createSystemNavigationRouter } from "../src/routes/system-navigation";
import { navigationSystemsQuery } from "../src/lib/system-navigation-query";
import {
  GetOidcUserinfoResponse, ListNavigationSystemsResponse, ResolveSystemLaunchResponse,
} from "@workspace/api-zod";
import { canUseSwitchSystem } from "../src/lib/switch-system-rollout";

// Existing navigation cases exercise the fully enabled mode explicitly.
process.env.LOS_SWITCH_SYSTEM_ENABLED = "true";
delete process.env.LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS;

// No database connection, Clerk calls, persistent signing keys, or credentials.
const issuer = "https://los.example.invalid/api";
const { privateKey, publicKey } = await generateKeyPair("ES256", { extractable: true });
const keys = createLocalJWKSet({ keys: [{ ...await exportJWK(publicKey), kid: "test", alg: "ES256", use: "sig" }] });
const people = new Map(["alice", "bob", "root"].map(id => [id, {
  id, email: `${id.toUpperCase()}@EXAMPLE.INVALID`, fullName: id,
  role: id === "root" ? "superadmin" as const : "user" as const,
  historicalLastLoginAt: null, loginHistoryCheckedAt: null, deletedAt: null, deletedBy: null, passwordResetRequired: false, temporaryPasswordHash: null, temporaryPasswordExpiresAt: null, resetChallengeHash: null, resetChallengeExpiresAt: null, passwordResetBy: null, sessionsInvalidBefore: null, authVersion: 0, createdAt: new Date(),
}]));
const registry = new Map([
  [1, { id: 1, name: "Ticketing", launchUrl: "https://ticketing.example.invalid/api/auth/sso/start" }],
  [2, { id: 2, name: "HRMS", launchUrl: "https://hrms.example.invalid/api/auth/sso/start" }],
  [3, { id: 3, name: "OPS", launchUrl: "https://ops.example.invalid/api/auth/sso/start" }],
  [4, { id: 4, name: "Unsafe", launchUrl: "javascript:alert(1)" }],
]);
const grants = new Map([ ["alice", new Set([1, 2, 4])], ["bob", new Set([3])], ["root", new Set<number>()] ]);
let clientPresent = true;
let storeUnavailable = false;
let catalogCalls = 0;
const loadSystems = async (accountId: string, systemId?: number) => {
  catalogCalls++;
  if (storeUnavailable) throw new Error("Do not leak database details");
  return [...registry.values()].filter(row => grants.get(accountId)?.has(row.id) && (systemId === undefined || row.id === systemId))
    .map(row => ({ ...row, clientSecretHash: "never-expose", accountIds: [accountId], redirectUris: ["never-expose"] }));
};

// Simulate a verified Clerk identity at the existing middleware boundary. The
// production router receives requireAccount, never this test middleware.
const authenticatedAccount: RequestHandler = (req, res, next) => {
  const id = req.get("x-test-clerk-user");
  if (!id) { res.status(401).json({ error: "Please sign in." }); return; }
  const account = people.get(id);
  if (!account) { res.status(403).json({ error: "Not registered." }); return; }
  res.locals.account = account;
  next();
};
const app = express();
app.use("/api", createSystemNavigationRouter({ requireAccount: authenticatedAccount, loadSystems }));
app.all("/api/oidc/userinfo", createUserinfoHandler({
  verifyToken: token => verifyUserinfoAccessToken(token, issuer, keys),
  loadClient: async clientId => clientPresent && clientId === "ticketing-client" ? { id: 1 } : undefined,
  loadGrantedAccount: async (id, systemId) => grants.get(id)?.has(systemId) ? people.get(id) : undefined,
  userClaims,
  loadSystems,
}));
app.use((_error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(500).json({ error: "Unable to load systems." });
});
const server = app.listen(0, "127.0.0.1");
await new Promise<void>(resolve => server.once("listening", resolve));
const address = server.address();
assert.ok(address && typeof address === "object");
const base = `http://127.0.0.1:${address.port}/api`;
after(() => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())));

async function token(options: {
  scope?: unknown; sub?: string; clientId?: unknown; iss?: string; aud?: string;
  typ?: string; expired?: boolean; omitExp?: boolean; omitClient?: boolean;
} = {}) {
  const claims = { scope: options.scope ?? "openid email profile los:systems", ...(options.omitClient ? {} : { client_id: options.clientId ?? "ticketing-client" }) };
  const jwt = new SignJWT(claims).setProtectedHeader({ alg: "ES256", kid: "test", typ: options.typ ?? "at+jwt" })
    .setIssuer(options.iss ?? issuer).setAudience(options.aud ?? `${issuer}/oidc/userinfo`)
    .setSubject(options.sub ?? "alice").setIssuedAt();
  if (!options.omitExp) jwt.setExpirationTime(options.expired ? Math.floor(Date.now() / 1000) - 1 : "600s");
  return jwt.sign(privateKey);
}
async function request(path: string, options: { user?: string; bearer?: string; method?: string } = {}) {
  const headers: Record<string, string> = {};
  if (options.user) headers["x-test-clerk-user"] = options.user;
  if (options.bearer) headers.authorization = `Bearer ${options.bearer}`;
  const response = await fetch(`${base}${path}`, { method: options.method ?? "GET", headers });
  const body = await response.text();
  return { status: response.status, headers: response.headers, body: body ? JSON.parse(body) : undefined };
}

test("Production database query restricts catalog and launch to the authenticated user's grants and selects only navigation fields", () => {
  const database = drizzle.mock();
  const catalog = navigationSystemsQuery(database, "alice").toSQL();
  assert.deepEqual(catalog.params, ["alice"]);
  assert.match(catalog.sql, /inner join "system_access" on "system_access"\."system_id" = "systems"\."id"/);
  assert.match(catalog.sql, /where "system_access"\."account_id" = \$1/);
  assert.doesNotMatch(catalog.sql, /client_secret|redirect_uris|role|granted_by|insert|update|delete/i);
  const launch = navigationSystemsQuery(database, "bob", 2).toSQL();
  assert.deepEqual(launch.params, ["bob", 2]);
  assert.match(launch.sql, /"systems"\."id" = \$2/);
});

test("Rollout defaults to pilots/admins only, treats malformed flags as off, and matches exact verified account IDs", () => {
  for (const value of [undefined, "false", "1", "TRUE", " true "]) {
    const env = { LOS_SWITCH_SYSTEM_ENABLED: value, LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS: " alice , ,pilot-2 " };
    assert.equal(canUseSwitchSystem({ id: "bob", role: "user" }, env), false);
    assert.equal(canUseSwitchSystem({ id: "bob", role: "sysadmin" }, env), false);
    assert.equal(canUseSwitchSystem({ id: "alice", role: "user" }, env), true);
    assert.equal(canUseSwitchSystem({ id: "Alice", role: "user" }, env), false);
    assert.equal(canUseSwitchSystem({ id: "alice-extra", role: "user" }, env), false);
    assert.equal(canUseSwitchSystem({ id: "root", role: "superadmin" }, env), true);
  }
  assert.equal(canUseSwitchSystem({ id: "bob", role: "user" }, { LOS_SWITCH_SYSTEM_ENABLED: "true" }), true);
});

test("Disabled rollout keeps mounted APIs authenticated, blocks ordinary users including direct launch, and leaks no pilot IDs", async () => {
  delete process.env.LOS_SWITCH_SYSTEM_ENABLED;
  try {
    assert.equal((await request("/navigation/status")).status, 401);
    const status = await request("/navigation/status", { user: "alice" });
    assert.deepEqual(status.body, { enabled: false });
    assert.equal(status.headers.get("cache-control"), "no-store");
    const before = catalogCalls;
    for (const path of ["/navigation/systems?role=superadmin", "/navigation/systems/2/launch"]) {
      const response = await request(path, { user: "alice" });
      assert.equal(response.status, 403);
      assert.equal(response.body.code, "switch_system_disabled");
    }
    assert.equal(catalogCalls, before);
    assert.deepEqual((await request("/navigation/status", { user: "root" })).body, { enabled: true });
    assert.deepEqual((await request("/navigation/systems", { user: "root" })).body, []);
    assert.equal((await request("/navigation/systems/2/launch", { user: "root" })).status, 403);
  } finally { process.env.LOS_SWITCH_SYSTEM_ENABLED = "true"; }
});

test("Pilot rollout does not change system grants and disabled userinfo still returns the existing identity response", async () => {
  process.env.LOS_SWITCH_SYSTEM_ENABLED = "false";
  try {
    const bearer = await token();
    const before = catalogCalls;
    assert.deepEqual((await request("/oidc/userinfo", { bearer })).body, { sub: "alice", email: "alice@example.invalid", email_verified: true, name: "alice" });
    assert.equal(catalogCalls, before);
    process.env.LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS = "alice";
    assert.deepEqual((await request("/navigation/status", { user: "alice" })).body, { enabled: true });
    assert.deepEqual((await request("/navigation/status", { user: "bob" })).body, { enabled: false });
    assert.equal((await request("/navigation/systems/3/launch", { user: "alice" })).status, 403);
    assert.equal((await request("/oidc/userinfo", { bearer })).body.current_system_id, 1);
    delete process.env.LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS;
    assert.equal((await request("/oidc/userinfo", { bearer })).body.authorized_systems, undefined);
    assert.equal((await request("/navigation/systems/2/launch", { user: "alice" })).status, 403);
  } finally { process.env.LOS_SWITCH_SYSTEM_ENABLED = "true"; delete process.env.LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS; }
});

test("Portal catalog requires a registered authenticated account and never accepts OIDC tokens as Clerk sessions", async () => {
  for (const path of ["/navigation/systems", "/navigation/systems/2/launch"]) {
    const unauthenticated = await request(path);
    assert.equal(unauthenticated.status, 401);
    assert.equal(unauthenticated.headers.get("cache-control"), "no-store");
    assert.equal((await request(path, { bearer: await token() })).status, 401);
    assert.equal((await request(path, { user: "unregistered" })).status, 403);
  }
});

test("Catalog uses the authenticated identity, omits unsafe entries and secrets, and gives superadmins no implicit grants", async () => {
  const alice = await request("/navigation/systems?accountId=bob&role=superadmin", { user: "alice" });
  assert.equal(alice.status, 200);
  ListNavigationSystemsResponse.parse(alice.body);
  assert.deepEqual(alice.body, [registry.get(1), registry.get(2)]);
  assert.deepEqual((await request("/navigation/systems", { user: "bob" })).body, [registry.get(3)]);
  assert.deepEqual((await request("/navigation/systems", { user: "root" })).body, []);
});

test("Launch rechecks grants and latest registry URL; caller-supplied redirect URLs cannot override it", async () => {
  const launch = await request("/navigation/systems/2/launch?redirectTo=https://evil.example.invalid", { user: "alice" });
  ResolveSystemLaunchResponse.parse(launch.body);
  assert.equal(launch.body.redirectTo, registry.get(2)!.launchUrl);
  const old = registry.get(2)!.launchUrl;
  try {
    registry.get(2)!.launchUrl = "https://new-hrms.example.invalid/sso/start";
    assert.equal((await request("/navigation/systems/2/launch", { user: "alice" })).body.redirectTo, registry.get(2)!.launchUrl);
    grants.get("alice")!.delete(2);
    assert.equal((await request("/navigation/systems/2/launch", { user: "alice" })).status, 403);
    assert.deepEqual((await request("/navigation/systems", { user: "alice" })).body.map((row: any) => row.id), [1]);
  } finally { registry.get(2)!.launchUrl = old; grants.get("alice")!.add(2); }
  for (const id of [3, 4, 99]) assert.equal((await request(`/navigation/systems/${id}/launch`, { user: "alice" })).status, 403);
});

test("Launch rejects malformed IDs and unsafe registered URLs without modifying the registry", async () => {
  for (const id of ["0", "-1", "1.5", "2e0", "02", "NaN", "2147483648", "9007199254740992"]) {
    assert.equal((await request(`/navigation/systems/${id}/launch`, { user: "alice" })).status, 400, id);
  }
  const old = registry.get(2)!.launchUrl;
  try {
    for (const url of ["http://hrms.example.invalid", "//hrms.example.invalid", "https://user:password@hrms.example.invalid", "https://hrms.example.invalid/#token", "https://hrms.example.invalid/\nstart"]) {
      registry.get(2)!.launchUrl = url;
      assert.equal((await request("/navigation/systems/2/launch", { user: "alice" })).status, 403, url);
      assert.equal(registry.get(2)!.launchUrl, url);
    }
  } finally { registry.get(2)!.launchUrl = old; }
});

test("Legacy userinfo remains identity-only; navigation claims are opt-in, scope-exact, and absent from ID-token claims", async () => {
  for (const scope of ["openid email profile", "openid email profile los:systems-extra"]) {
    const before = catalogCalls;
    const response = await request("/oidc/userinfo", { bearer: await token({ scope }) });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { sub: "alice", email: "alice@example.invalid", email_verified: true, name: "alice" });
    assert.equal(catalogCalls, before);
  }
  assert.deepEqual(userClaims(people.get("root")!, "openid email profile los:systems"), { email: "root@example.invalid", email_verified: true, name: "root" });
  assert.equal(supportedOidcScope(["openid", "profile", "los:systems", "unknown", "los:systems"]), "openid profile los:systems");
});

test("Opt-in userinfo exposes only current grants, with stable source client identity and no query-selected user", async () => {
  for (const method of ["GET", "POST"]) {
    const response = await request("/oidc/userinfo?sub=bob&accountId=bob", { method, bearer: await token() });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    GetOidcUserinfoResponse.parse(response.body);
    assert.deepEqual(response.body.authorized_systems, [registry.get(1), registry.get(2)]);
    assert.equal(response.body.current_system_id, 1);
    assert.equal(response.body.sub, "alice");
    assert.equal(response.body.role, undefined);
  }
  try {
    grants.get("alice")!.delete(2);
    assert.deepEqual((await request("/oidc/userinfo", { bearer: await token() })).body.authorized_systems, [registry.get(1)]);
  } finally { grants.get("alice")!.add(2); }
});

test("Userinfo rejects expired, tampered, wrong-issuer/audience/type, malformed-claims, and unregistered-client tokens", async () => {
  const valid = await token();
  const parts = valid.split(".");
  parts[1] = Buffer.from(JSON.stringify({ sub: "bob" })).toString("base64url");
  const invalid = [undefined, "not-a-jwt", parts.join("."),
    await token({ expired: true }), await token({ iss: "https://other.example.invalid/api" }),
    await token({ aud: "hrms-client" }), await token({ typ: "JWT" }),
    await token({ omitExp: true }), await token({ omitClient: true }),
    await token({ clientId: 123 }), await token({ scope: ["openid", "los:systems"] }),
    await token({ clientId: "unregistered-client" }), await token({ sub: "unregistered" }),
  ];
  for (const bearer of invalid) {
    const before = catalogCalls;
    const response = await request("/oidc/userinfo", { bearer });
    assert.equal(response.status, 401);
    assert.deepEqual(response.body, { error: "invalid_token" });
    assert.equal(response.headers.get("www-authenticate"), 'Bearer error="invalid_token"');
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(catalogCalls, before);
  }
});

test("Revoked source access and deleted clients invalidate userinfo even before token expiry", async () => {
  const bearer = await token();
  try {
    grants.get("alice")!.delete(1);
    assert.equal((await request("/oidc/userinfo", { bearer })).status, 401);
    grants.get("alice")!.add(1);
    clientPresent = false;
    assert.equal((await request("/oidc/userinfo", { bearer })).status, 401);
  } finally { grants.get("alice")!.add(1); clientPresent = true; }
  assert.equal((await request("/oidc/userinfo", { method: "PUT", bearer })).status, 405);
});

test("Expired module token cannot fetch userinfo; central switching still requires and uses an independently valid Portal session", async () => {
  const expired = await token({ expired: true });
  assert.equal((await request("/oidc/userinfo", { bearer: expired })).status, 401);
  assert.equal((await request("/navigation/systems/2/launch", { bearer: expired })).status, 401);
  const launch = await request("/navigation/systems/2/launch", { user: "alice", bearer: expired });
  assert.equal(launch.status, 200);
  assert.equal(launch.body.redirectTo, registry.get(2)!.launchUrl);
});

test("Data-source errors fail closed and never expose cached destinations or internal errors", async () => {
  await request("/navigation/systems", { user: "alice" });
  storeUnavailable = true;
  try {
    assert.equal((await request("/navigation/systems", { user: "alice" })).status, 500);
    assert.equal((await request("/navigation/systems/2/launch", { user: "alice" })).status, 500);
    assert.deepEqual((await request("/oidc/userinfo", { bearer: await token() })).body, { error: "invalid_token" });
  } finally { storeUnavailable = false; }
});
