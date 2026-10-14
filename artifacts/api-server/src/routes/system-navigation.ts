import { Router, type RequestHandler } from "express";
import { safeNavigationSystems, type NavigationSystem } from "../lib/system-navigation";
import { canUseSwitchSystem } from "../lib/switch-system-rollout";

export function createSystemNavigationRouter(deps: {
  requireAccount: RequestHandler;
  loadSystems: (accountId: string, systemId?: number) => Promise<NavigationSystem[]>;
}) {
  const router = Router();
  router.use(["/navigation/systems", "/navigation/status"], (_req, res, next) => {
    res.set({ "Cache-Control": "no-store", Pragma: "no-cache" });
    next();
  }, deps.requireAccount);

  router.get("/navigation/status", (_req, res) => {
    res.json({ enabled: canUseSwitchSystem(res.locals.account) });
  });
  router.use("/navigation/systems", (_req, res, next) => {
    if (!canUseSwitchSystem(res.locals.account)) {
      res.status(403).json({ error: "System switching is not available yet.", code: "switch_system_disabled" });
      return;
    }
    next();
  });

  router.get("/navigation/systems", async (_req, res) => {
    res.json(safeNavigationSystems(await deps.loadSystems(res.locals.account.id)));
  });
  router.get("/navigation/systems/:id/launch", async (req, res) => {
    const rawId = req.params.id;
    const id = typeof rawId === "string" && /^[1-9]\d*$/.test(rawId) ? Number(rawId) : NaN;
    if (!Number.isSafeInteger(id) || id > 2_147_483_647) { res.status(400).json({ error: "Choose a valid system." }); return; }
    const system = safeNavigationSystems(await deps.loadSystems(res.locals.account.id, id)).find(row => row.id === id);
    if (!system) { res.status(403).json({ error: "This system is unavailable or you no longer have access." }); return; }
    // Only a database-selected login-start address; never a caller-supplied URL.
    // The destination then performs its own OIDC transaction and access checks.
    res.json({ redirectTo: system.launchUrl });
  });
  return router;
}
