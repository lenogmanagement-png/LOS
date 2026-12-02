import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { createLocalJWKSet, exportJWK, generateKeyPair, importJWK, jwtVerify, SignJWT, type JWK } from "jose";
import { asc, sql } from "drizzle-orm";
import { db, ssoKeys, type accounts } from "@workspace/db";
import { INTEGRATION_SCOPE, SUPPORTED_OIDC_SCOPES } from "./oidc-scopes";
import { verifyUserinfoAccessToken } from "./oidc-access-token";
import { userClaims } from "./oidc-claims";
export { userClaims } from "./oidc-claims";

const ALG = "ES256";
const TOKEN_TTL_SECONDS = 600;

// Clients compare the issuer character for character, so it must never gain a trailing slash.
// OIDC_ISSUER overrides it, e.g. after adding a custom domain.
export function getIssuer() {
  const domain = process.env.REPLIT_DOMAINS?.split(",")[0]?.trim();
  const issuer = process.env.OIDC_ISSUER?.trim() || (domain ? `https://${domain}/api` : "");
  if (!issuer) throw new Error("Set OIDC_ISSUER: no REPLIT_DOMAINS available to derive the issuer.");
  return issuer.replace(/\/+$/, "");
}

export function getOidcConfiguration() {
  const issuer = getIssuer();
  return {
    issuer,
    authorization_endpoint: `${issuer}/oidc/authorize`,
    token_endpoint: `${issuer}/oidc/token`,
    userinfo_endpoint: `${issuer}/oidc/userinfo`,
    jwks_uri: `${issuer}/sso/jwks.json`,
    scopes_supported: SUPPORTED_OIDC_SCOPES,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    authorization_response_iss_parameter_supported: true,
    grant_types_supported: ["authorization_code", "client_credentials"],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: [ALG],
    token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
    code_challenge_methods_supported: ["S256"],
    claims_supported: ["iss", "aud", "sub", "exp", "iat", "nonce", "email", "email_verified", "name", "authorized_systems", "current_system_id"],
  };
}

export const sha256 = (value: string) => createHash("sha256").update(value).digest("base64url");
export const matchesHash = (value: string, hash: string) => {
  const a = Buffer.from(sha256(value)), b = Buffer.from(hash);
  return a.length === b.length && timingSafeEqual(a, b);
};

type SigningKey = { kid: string; key: Awaited<ReturnType<typeof importJWK>> };
let signingKey: Promise<SigningKey> | undefined;

async function loadSigningKey(): Promise<SigningKey> {
  const row = await db.transaction(async tx => {
    // Serialize first-time generation so concurrent requests can't create competing keys.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lenog:sso_keys'))`);
    const [existing] = await tx.select().from(ssoKeys).orderBy(asc(ssoKeys.createdAt)).limit(1);
    if (existing) return existing;
    const { privateKey, publicKey } = await generateKeyPair(ALG, { extractable: true });
    const kid = randomUUID();
    const [created] = await tx.insert(ssoKeys).values({
      kid,
      privateJwk: await exportJWK(privateKey),
      publicJwk: { ...(await exportJWK(publicKey)), kid, alg: ALG, use: "sig" },
    }).returning();
    return created;
  });
  return { kid: row.kid, key: await importJWK(row.privateJwk as JWK, ALG) };
}

function getSigningKey() {
  signingKey ??= loadSigningKey().catch(error => { signingKey = undefined; throw error; });
  return signingKey;
}

export async function getJwks() {
  await getSigningKey();
  const rows = await db.select({ publicJwk: ssoKeys.publicJwk }).from(ssoKeys);
  return { keys: rows.map(row => row.publicJwk as JWK) };
}

type Account = typeof accounts.$inferSelect;

async function sign(claims: Record<string, unknown>, typ: string, subject: string, audience: string, ttlSeconds = TOKEN_TTL_SECONDS) {
  const { kid, key } = await getSigningKey();
  return new SignJWT(claims)
    .setProtectedHeader({ alg: ALG, kid, typ })
    .setIssuer(getIssuer())
    .setAudience(audience)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime(`${ttlSeconds}s`)
    .sign(key);
}

export async function issueTokens(account: Account, clientId: string, scope: string, nonce: string | null) {
  const [idToken, accessToken] = await Promise.all([
    sign({ ...userClaims(account, scope), ...(nonce && { nonce }) }, "JWT", account.id, clientId),
    sign({ scope, client_id: clientId, auth_version: account.authVersion ?? 0, jti: randomUUID() }, "at+jwt", account.id, `${getIssuer()}/oidc/userinfo`),
  ]);
  return { id_token: idToken, access_token: accessToken, token_type: "Bearer", expires_in: TOKEN_TTL_SECONDS, scope };
}

export async function verifyAccessToken(token: string) {
  return verifyUserinfoAccessToken(token, getIssuer(), createLocalJWKSet(await getJwks()));
}

// Data connection, ODOS-style system to Lenog: a client_credentials token for /api/integration/v1.
// Its own audience keeps it from being accepted at userinfo, and userinfo tokens from being accepted here.
const integrationAudience = () => `${getIssuer()}/integration`;

export async function issueIntegrationToken(clientId: string) {
  const accessToken = await sign({ scope: INTEGRATION_SCOPE, client_id: clientId, jti: randomUUID() }, "at+jwt", clientId, integrationAudience());
  return { access_token: accessToken, token_type: "Bearer", expires_in: TOKEN_TTL_SECONDS, scope: INTEGRATION_SCOPE };
}

export async function verifyIntegrationToken(token: string) {
  const { payload } = await jwtVerify(token, createLocalJWKSet(await getJwks()), {
    issuer: getIssuer(),
    audience: integrationAudience(),
    algorithms: [ALG],
    typ: "at+jwt",
    requiredClaims: ["sub", "client_id", "scope", "iat", "exp"],
  });
  if (typeof payload.client_id !== "string" || payload.sub !== payload.client_id || payload.scope !== INTEGRATION_SCOPE) {
    throw new Error("Invalid integration token claims");
  }
  return { clientId: payload.client_id };
}

// Lenog to the system: a short-lived bearer token the system verifies against Lenog's JWKS.
// The typ and audience differ from ID tokens, so neither can be used as the other.
export const INTEGRATION_REQUEST_TYP = "los-integration+jwt";
export const integrationRequestAudience = (clientId: string) => `lenog-integration:${clientId}`;
// Extra claims bind a data request (e.g. resource, htm, htu) so the token is good for that one call only.
export const signIntegrationRequest = (clientId: string, claims: Record<string, unknown> = {}) =>
  sign({ ...claims, jti: randomUUID() }, INTEGRATION_REQUEST_TYP, "lenog", integrationRequestAudience(clientId), 60);
