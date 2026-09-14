import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { createLocalJWKSet, exportJWK, generateKeyPair, importJWK, jwtVerify, SignJWT, type JWK } from "jose";
import { asc, sql } from "drizzle-orm";
import { db, ssoKeys, type accounts } from "@workspace/db";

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
    scopes_supported: ["openid", "email", "profile"],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    authorization_response_iss_parameter_supported: true,
    grant_types_supported: ["authorization_code"],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: [ALG],
    token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
    code_challenge_methods_supported: ["S256"],
    claims_supported: ["iss", "aud", "sub", "exp", "iat", "nonce", "email", "email_verified", "name"],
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

// Claims released per scope. Unknown scopes are ignored.
export function userClaims(account: Account, scope: string) {
  const scopes = scope.split(" ");
  return {
    ...(scopes.includes("email") && { email: account.email.toLowerCase(), email_verified: true }),
    ...(scopes.includes("profile") && { name: account.fullName }),
  };
}

async function sign(claims: Record<string, unknown>, typ: string, subject: string, audience: string) {
  const { kid, key } = await getSigningKey();
  return new SignJWT(claims)
    .setProtectedHeader({ alg: ALG, kid, typ })
    .setIssuer(getIssuer())
    .setAudience(audience)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(key);
}

export async function issueTokens(account: Account, clientId: string, scope: string, nonce: string | null) {
  const [idToken, accessToken] = await Promise.all([
    sign({ ...userClaims(account, scope), ...(nonce && { nonce }) }, "JWT", account.id, clientId),
    sign({ scope, client_id: clientId, jti: randomUUID() }, "at+jwt", account.id, `${getIssuer()}/oidc/userinfo`),
  ]);
  return { id_token: idToken, access_token: accessToken, token_type: "Bearer", expires_in: TOKEN_TTL_SECONDS, scope };
}

export async function verifyAccessToken(token: string) {
  const { payload } = await jwtVerify(token, createLocalJWKSet(await getJwks()), {
    issuer: getIssuer(),
    audience: `${getIssuer()}/oidc/userinfo`,
    algorithms: [ALG],
    typ: "at+jwt",
  });
  return { accountId: String(payload.sub), clientId: String(payload.client_id), scope: String(payload.scope ?? "") };
}
