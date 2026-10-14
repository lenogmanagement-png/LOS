// Opt-in extension: existing clients keep their existing claims and token audiences.
export const SYSTEM_NAVIGATION_SCOPE = "los:systems";
export const SUPPORTED_OIDC_SCOPES = ["openid", "email", "profile", SYSTEM_NAVIGATION_SCOPE];

export function supportedOidcScope(requested: string[]) {
  return SUPPORTED_OIDC_SCOPES.filter(scope => requested.includes(scope)).join(" ");
}
