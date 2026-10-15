import { jwtVerify, type createLocalJWKSet } from "jose";

// Kept separate from the database-backed key loader so verification can be tested
// with ephemeral keys without reading or generating deployed signing keys.
export async function verifyUserinfoAccessToken(
  token: string,
  issuer: string,
  keys: ReturnType<typeof createLocalJWKSet>,
) {
  const { payload } = await jwtVerify(token, keys, {
    issuer,
    audience: `${issuer}/oidc/userinfo`,
    algorithms: ["ES256"],
    typ: "at+jwt",
    requiredClaims: ["sub", "client_id", "scope", "iat", "exp"],
  });
  if (typeof payload.sub !== "string" || !payload.sub ||
      typeof payload.client_id !== "string" || !payload.client_id ||
      typeof payload.scope !== "string") {
    throw new Error("Invalid access token claims");
  }
  return { accountId: payload.sub, clientId: payload.client_id, scope: payload.scope, authVersion: payload.auth_version };
}
