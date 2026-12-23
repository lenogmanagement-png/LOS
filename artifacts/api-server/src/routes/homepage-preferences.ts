import { Router } from "express";
import { db, homepagePreferences, systemPins, systemAccess } from "@workspace/db";
import { and, asc, eq } from "drizzle-orm";
import { SetHomepageSystemsViewBody, SetHomepageTabBody, SetSystemPinBody } from "@workspace/api-zod";
import { requireAccount, writeGuard } from "../middlewares/auth";

const router = Router();
// People who have never chosen a view get the simple tiles. A saved choice always wins.
const DEFAULT_SYSTEMS_VIEW = "simple";
// Identity always comes from requireAccount, never from a request body or query.
router.use("/account/homepage-preferences", (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
router.use("/account/system-pins", (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
router.get("/account/homepage-preferences", requireAccount, async (_req, res) => {
  const accountId: string = res.locals.account.id;
  const [preferences, pins] = await Promise.all([
    db.select({ tab: homepagePreferences.tab, systemsView: homepagePreferences.systemsView })
      .from(homepagePreferences).where(eq(homepagePreferences.accountId, accountId)),
    db.select({ systemId: systemPins.systemId }).from(systemPins)
      .innerJoin(systemAccess, and(eq(systemAccess.accountId, systemPins.accountId), eq(systemAccess.systemId, systemPins.systemId)))
      .where(eq(systemPins.accountId, accountId)).orderBy(asc(systemPins.systemId)),
  ]);
  res.json({
    tab: preferences[0]?.tab ?? "all",
    systemsView: preferences[0]?.systemsView ?? DEFAULT_SYSTEMS_VIEW,
    pinnedSystemIds: pins.map(pin => pin.systemId),
  });
});
router.put("/account/homepage-preferences", writeGuard, requireAccount, async (req, res) => {
  const parsed = SetHomepageTabBody.strict().safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Choose All Systems or My Pinned Systems." }); return; }
  const accountId: string = res.locals.account.id;
  await db.insert(homepagePreferences).values({ accountId, tab: parsed.data.tab, systemsView: DEFAULT_SYSTEMS_VIEW })
    .onConflictDoUpdate({ target: homepagePreferences.accountId, set: { tab: parsed.data.tab } });
  res.json({ message: "Homepage tab saved." });
});
router.put("/account/homepage-preferences/systems-view", writeGuard, requireAccount, async (req, res) => {
  const parsed = SetHomepageSystemsViewBody.strict().safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Choose Detailed view or Simple view." }); return; }
  const accountId: string = res.locals.account.id;
  await db.insert(homepagePreferences).values({ accountId, systemsView: parsed.data.systemsView })
    .onConflictDoUpdate({ target: homepagePreferences.accountId, set: { systemsView: parsed.data.systemsView } });
  res.json({ message: "System view saved." });
});
router.put("/account/system-pins/:id", writeGuard, requireAccount, async (req, res) => {
  const id = Number(req.params.id);
  const parsed = SetSystemPinBody.strict().safeParse(req.body);
  if (!/^\d+$/.test(String(req.params.id)) || !Number.isSafeInteger(id) || id <= 0 || id > 2147483647 || !parsed.success) {
    res.status(400).json({ error: "Choose a valid system and pin setting." }); return;
  }
  const accountId: string = res.locals.account.id;
  if (!parsed.data.pinned) {
    // Idempotent cleanup is safe even after a grant has been revoked.
    await db.delete(systemPins).where(and(eq(systemPins.accountId, accountId), eq(systemPins.systemId, id)));
  } else {
    const [grant] = await db.select({ systemId: systemAccess.systemId }).from(systemAccess)
      .where(and(eq(systemAccess.accountId, accountId), eq(systemAccess.systemId, id)));
    if (!grant) { res.status(403).json({ error: "This system is unavailable or you no longer have access." }); return; }
    try {
      await db.insert(systemPins).values({ accountId, systemId: id }).onConflictDoNothing();
    } catch (error: any) {
      // A simultaneous revocation must never leave a pin without an access grant.
      if ((error.cause?.code ?? error.code) !== "23503") throw error;
      res.status(403).json({ error: "This system is unavailable or you no longer have access." }); return;
    }
  }
  res.json({ message: parsed.data.pinned ? "System pinned." : "System unpinned." });
});
export default router;
