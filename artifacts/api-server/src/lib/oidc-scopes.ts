// Opt-in extension: existing clients keep their existing claims and token audiences.
export const SYSTEM_NAVIGATION_SCOPE = "los:systems";
export const SUPPORTED_OIDC_SCOPES = ["openid", "email", "profile", SYSTEM_NAVIGATION_SCOPE];

export function supportedOidcScope(requested: string[]) {
  return SUPPORTED_OIDC_SCOPES.filter(scope => requested.includes(scope)).join(" ");
}

// Granted only through client_credentials to systems with the data connection on; never requested at authorize.
export const INTEGRATION_SCOPE = "los:integration";
