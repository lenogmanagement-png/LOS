import type { RequestHandler } from "express";
import type { accounts } from "@workspace/db";
import { SYSTEM_NAVIGATION_SCOPE } from "./oidc-scopes";
import { safeNavigationSystems, type NavigationSystem } from "./system-navigation";
import { canUseSwitchSystem } from "./switch-system-rollout";

type Account = typeof accounts.$inferSelect;
type Dependencies = {
  verifyToken: (token: string) => Promise<{ accountId: string; clientId: string; scope: string; authVersion?: unknown }>;
  loadClient: (clientId: string) => Promise<{ id: number } | undefined>;
  loadGrantedAccount: (accountId: string, systemId: number) => Promise<Account | undefined>;
  userClaims: (account: Account, scope: string) => object;
  loadSystems: (accountId: string) => Promise<NavigationSystem[]>;
};

export function createUserinfoHandler(deps: Dependencies): RequestHandler {
  return async (req, res) => {
    res.set({ "Cache-Control": "no-store", Pragma: "no-cache" });
    if (req.method !== "GET" && req.method !== "POST") { res.status(405).end(); return; }
    try {
      const header = req.headers.authorization;
      if (!header?.startsWith("Bearer ")) throw new Error("Missing bearer token");
      const token = await deps.verifyToken(header.slice(7));
      const system = await deps.loadClient(token.clientId);
      const account = system && await deps.loadGrantedAccount(token.accountId, system.id);
      if (!account || account.deletedAt || account.passwordResetRequired || (token.authVersion ?? 0) !== (account.authVersion ?? 0)) throw new Error("Access removed");
      const navigation = token.scope.split(" ").includes(SYSTEM_NAVIGATION_SCOPE) && canUseSwitchSystem(account)
        ? { authorized_systems: safeNavigationSystems(await deps.loadSystems(account.id)), current_system_id: system.id }
        : {};
      res.json({ sub: account.id, ...deps.userClaims(account, token.scope), ...navigation });
    } catch {
      // Match the existing OIDC error contract, including revoked source access.
      res.status(401).set("WWW-Authenticate", 'Bearer error="invalid_token"').json({ error: "invalid_token" });
    }
  };
}
