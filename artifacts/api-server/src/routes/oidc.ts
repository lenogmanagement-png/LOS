import { Router, type Request, type Response } from "express";
import { getAuth } from "@clerk/express";
import { rateLimit } from "express-rate-limit";
import { randomBytes } from "node:crypto";
import { db, accounts, oidcCodes, presence, systemVisits, systems, systemAccess } from "@workspace/db";
import { and, eq, isNull, lt } from "drizzle-orm";
import { recordLoginSession } from "../lib/login-tracking";
import { isCurrentAccountSession, writeGuard } from "../middlewares/auth";
import { getIssuer, getOidcConfiguration, issueIntegrationToken, issueTokens, matchesHash, sha256, userClaims, verifyAccessToken } from "../lib/sso";
import { INTEGRATION_SCOPE, supportedOidcScope } from "../lib/oidc-scopes";
import { createUserinfoHandler } from "../lib/oidc-userinfo";
import { loadNavigationSystems } from "../lib/system-navigation-store";

const router = Router();
const CODE_TTL_MS = 60_000;

type Params = Record<string, unknown>;
const param = (params: Params | undefined, name: string) => {
  const value = params?.[name];
  return typeof value === "string" && value.length <= 2000 ? value : undefined;
};

const loadGrantedAccount = async (accountId: string, systemId: number) => {
  const [row] = await db.select({ account: accounts }).from(accounts)
    .innerJoin(systemAccess, and(eq(systemAccess.accountId, accounts.id), eq(systemAccess.systemId, systemId)))
    .where(and(eq(accounts.id, accountId), isNull(accounts.deletedAt), eq(accounts.passwordResetRequired, false)));
  return row?.account;
};

// Until the client and redirect URI are confirmed, errors must not redirect anywhere,
// or Lenog could be used to bounce users to arbitrary sites.
async function checkAuthorizationRequest(params: Params) {
  const clientId = param(params, "client_id"), redirectUri = param(params, "redirect_uri");
  const [system] = clientId ? await db.select().from(systems).where(eq(systems.clientId, clientId)) : [];
  if (!system || !redirectUri || !system.redirectUris.includes(redirectUri)) {
    return { fatal: "This sign-in request did not come from a system registered with Lenog." } as const;
  }
  const state = param(params, "state");
  const redirect = (values: Record<string, string>) => {
    const url = new URL(redirectUri);
    for (const [key, value] of Object.entries({ ...values, ...(state && { state }), iss: getIssuer() })) url.searchParams.set(key, value);
    return url.href;
  };
  const fail = (error: string, description?: string) => ({ redirectTo: redirect({ error, ...(description && { error_description: description }) }) });

  const requested = (param(params, "scope") ?? "").split(" ");
  const codeChallenge = param(params, "code_challenge");
  if (param(params, "response_type") !== "code") return fail("unsupported_response_type");
  if ((param(params, "response_mode") ?? "query") !== "query") return fail("invalid_request", "Only response_mode=query is supported.");
  if (params.request !== undefined || params.request_uri !== undefined) return fail("request_not_supported");
  if (!requested.includes("openid")) return fail("invalid_scope", "The openid scope is required.");
  if (param(params, "code_challenge_method") !== "S256" || !codeChallenge || !/^[A-Za-z0-9_-]{43}$/.test(codeChallenge)) {
    return fail("invalid_request", "PKCE with code_challenge_method=S256 is required.");
  }
  return {
    system, redirect, fail, codeChallenge,
    // Unrecognised scopes are ignored rather than rejected.
    scope: supportedOidcScope(requested),
    nonce: param(params, "nonce") ?? null,
    promptNone: (param(params, "prompt") ?? "").split(" ").includes("none"),
  } as const;
}

router.get("/.well-known/openid-configuration", (_req, res) => {
  res.set("Cache-Control", "public, max-age=300").json(getOidcConfiguration());
});

// Protocol entry point. Sign-in state lives in the browser (Clerk), so the app page finishes the request.
router.all("/oidc/authorize", async (req, res) => {
  if (req.method !== "GET" && req.method !== "POST") { res.status(405).end(); return; }
  const params: Params = req.method === "POST" ? (req.body ?? {}) : req.query;
  const check = await checkAuthorizationRequest(params);
  if ("fatal" in check) { res.status(400).type("text/plain").send(check.fatal); return; }
  if ("redirectTo" in check) { res.redirect(302, check.redirectTo!); return; }
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (typeof value === "string") query.set(key, value);
  res.redirect(303, `/authorize?${query}`);
});

router.post("/oidc/authorize/approve", writeGuard, async (req, res) => {
  const check = await checkAuthorizationRequest(req.body ?? {});
  if ("fatal" in check) { res.status(400).json({ error: check.fatal }); return; }
  if ("redirectTo" in check) { res.json({ redirectTo: check.redirectTo }); return; }

  const userId = getAuth(req).userId;
  if (!userId) {
    res.json(check.promptNone ? check.fail("login_required") : { loginRequired: true }); return;
  }
  const account = await loadGrantedAccount(userId, check.system.id);
  if (!account) {
    res.json(check.fail("access_denied", "Your Lenog account has not been given access to this system.")); return;
  }

  await recordLoginSession(req, account.id);
  if (!await isCurrentAccountSession(req, account)) { res.json(check.promptNone ? check.fail("login_required") : { loginRequired: true }); return; }
  const code = randomBytes(32).toString("base64url");
  await db.delete(oidcCodes).where(lt(oidcCodes.expiresAt, new Date()));
  await db.insert(oidcCodes).values({
    codeHash: sha256(code),
    authVersion: account.authVersion ?? 0,
    systemId: check.system.id,
    accountId: account.id,
    redirectUri: String(req.body.redirect_uri),
    scope: check.scope,
    nonce: check.nonce,
    codeChallenge: check.codeChallenge,
    expiresAt: new Date(Date.now() + CODE_TTL_MS),
  });
  // Shown in the home page's online panel as the system this person last opened.
  const openedAt = new Date();
  await db.insert(presence).values({ accountId: account.id, lastSeenAt: openedAt, lastSystemId: check.system.id, lastSystemAt: openedAt })
    .onConflictDoUpdate({ target: presence.accountId, set: { lastSystemId: check.system.id, lastSystemAt: openedAt } });
  req.log.info({ systemId: check.system.id }, "OIDC authorization code issued");
  res.set("Cache-Control", "no-store").json({ redirectTo: check.redirect({ code }) });
});

const tokenLimiter = rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: "draft-8", legacyHeaders: false });
const tokenError = (res: Response, status: number, error: string, description?: string) => {
  res.status(status).json({ error, ...(description && { error_description: description }) });
};

// client_secret_basic values are form-urlencoded before base64 (RFC 6749 section 2.3.1).
function clientCredentials(req: Request) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Basic ")) {
    return { id: param(req.body, "client_id"), secret: param(req.body, "client_secret"), basic: false };
  }
  const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
  const split = decoded.indexOf(":");
  const formDecode = (value: string) => { try { return decodeURIComponent(value.replace(/\+/g, " ")); } catch { return undefined; } };
  return split < 0 ? { basic: true } : { id: formDecode(decoded.slice(0, split)), secret: formDecode(decoded.slice(split + 1)), basic: true };
}

router.post("/oidc/token", tokenLimiter, async (req, res) => {
  res.set({ "Cache-Control": "no-store", Pragma: "no-cache" });
  const credentials = clientCredentials(req);
  const [system] = credentials.id ? await db.select().from(systems).where(eq(systems.clientId, credentials.id)) : [];
  if (!system || !credentials.secret || !matchesHash(credentials.secret, system.clientSecretHash)) {
    if (credentials.basic) res.set("WWW-Authenticate", 'Basic realm="lenog"');
    tokenError(res, 401, "invalid_client"); return;
  }
  const grantType = param(req.body, "grant_type");
  if (grantType === "client_credentials") {
    // Server-to-server data connection. No user is involved, so the system must have it turned on.
    if (!system.integrationEnabled) { tokenError(res, 400, "unauthorized_client", "The data connection is not turned on for this system."); return; }
    const scope = param(req.body, "scope");
    if (scope !== undefined && scope !== INTEGRATION_SCOPE) { tokenError(res, 400, "invalid_scope", `Only ${INTEGRATION_SCOPE} can be requested.`); return; }
    req.log.info({ systemId: system.id }, "Integration token issued");
    res.json(await issueIntegrationToken(system.clientId));
    return;
  }
  if (grantType !== "authorization_code") { tokenError(res, 400, "unsupported_grant_type"); return; }
  const code = param(req.body, "code"), redirectUri = param(req.body, "redirect_uri"), verifier = param(req.body, "code_verifier");
  if (!code || !redirectUri || !verifier || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) {
    tokenError(res, 400, "invalid_request", "code, redirect_uri and code_verifier are required."); return;
  }

  // Deleting on read makes each code single-use even under concurrent redemption.
  const [grant] = await db.delete(oidcCodes).where(eq(oidcCodes.codeHash, sha256(code))).returning();
  if (!grant || grant.systemId !== system.id || grant.expiresAt < new Date() || grant.redirectUri !== redirectUri || sha256(verifier) !== grant.codeChallenge) {
    tokenError(res, 400, "invalid_grant"); return;
  }
  // Access may have been removed in the seconds since the code was issued.
  const account = await loadGrantedAccount(grant.accountId, system.id);
  if (!account || (grant.authVersion ?? 0) !== (account.authVersion ?? 0)) { tokenError(res, 400, "invalid_grant"); return; }

  req.log.info({ systemId: system.id }, "OIDC tokens issued");
  const tokens = await issueTokens(account, system.clientId, grant.scope, grant.nonce);
  await db.insert(systemVisits).values({ accountId: account.id, systemId: String(system.id), systemName: system.name });
  res.json(tokens);
});

router.all("/oidc/userinfo", createUserinfoHandler({
  verifyToken: verifyAccessToken,
  loadClient: async clientId => {
    const [system] = await db.select({ id: systems.id }).from(systems).where(eq(systems.clientId, clientId));
    return system;
  },
  loadGrantedAccount,
  userClaims,
  loadSystems: loadNavigationSystems,
}));

export default router;
