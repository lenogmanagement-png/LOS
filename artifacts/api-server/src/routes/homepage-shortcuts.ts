import { Router } from "express";
import { db, homepageShortcuts, systems } from "@workspace/db";
import { UpdateHomepageShortcutBody } from "@workspace/api-zod";
import { eq } from "drizzle-orm";
import { requireAccount, requireAdmin, writeGuard } from "../middlewares/auth";
import { audit } from "../lib/audit";
import { homepageShortcutLaunchUrl, isExternalShortcutUrl, isShortcutPagePath } from "../lib/homepage-shortcut-launch";
import { safeNavigationSystems } from "../lib/system-navigation";
import { loadNavigationSystems } from "../lib/system-navigation-store";

const router = Router();
const slots = [1, 2, 3, 4];
type Shortcut = typeof homepageShortcuts.$inferSelect;

function fillSlots(rows: Shortcut[]): Shortcut[] {
  return slots.map(slot => rows.find(row => row.slot === slot) ?? {
    slot, label: `Shortcut ${slot}`, systemId: null, pagePath: "", externalUrl: "",
  });
}

function parseSlot(value: unknown) {
  return typeof value === "string" && /^[1-4]$/.test(value) ? Number(value) : undefined;
}

router.use(["/account/homepage-shortcuts", "/admin/homepage-shortcuts"], (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

router.get("/account/homepage-shortcuts", requireAccount, async (_req, res) => {
  const [rows, grantedSystems] = await Promise.all([
    db.select().from(homepageShortcuts),
    loadNavigationSystems(res.locals.account.id),
  ]);
  const available = new Set(safeNavigationSystems(grantedSystems).map(system => system.id));
  res.json(fillSlots(rows).map(({ slot, label, systemId, pagePath, externalUrl }) => {
    if (!externalUrl && systemId === null) return { slot, label, status: "unconfigured" };
    const ready = externalUrl ? isExternalShortcutUrl(externalUrl) :
      systemId !== null && available.has(systemId) && isShortcutPagePath(pagePath);
    return { slot, label, status: ready ? "ready" : "unavailable" };
  }));
});

router.get("/account/homepage-shortcuts/:slot/launch", requireAccount, async (req, res) => {
  const slot = parseSlot(req.params.slot);
  if (slot === undefined) { res.status(400).json({ error: "Choose a valid shortcut." }); return; }
  const [shortcut] = await db.select().from(homepageShortcuts).where(eq(homepageShortcuts.slot, slot));
  if (shortcut?.externalUrl) {
    if (!isExternalShortcutUrl(shortcut.externalUrl)) {
      res.status(403).json({ error: "This shortcut’s external address is unavailable." });
      return;
    }
    res.json({ redirectTo: shortcut.externalUrl });
    return;
  }
  if (!shortcut || shortcut.systemId === null) { res.status(404).json({ error: "This shortcut has no destination." }); return; }
  const [system] = safeNavigationSystems(await loadNavigationSystems(res.locals.account.id, shortcut.systemId));
  if (!system || !isShortcutPagePath(shortcut.pagePath)) {
    res.status(403).json({ error: "This shortcut is unavailable or you no longer have access to its system." });
    return;
  }
  res.json({ redirectTo: homepageShortcutLaunchUrl(system.launchUrl, shortcut.pagePath) });
});

router.get("/admin/homepage-shortcuts", requireAccount, requireAdmin, async (_req, res) => {
  const rows = await db.select().from(homepageShortcuts);
  res.json(fillSlots(rows).map(shortcut => shortcut.systemId === null ? { ...shortcut, pagePath: "" } : shortcut));
});

router.put("/admin/homepage-shortcuts/:slot", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const slot = parseSlot(req.params.slot);
  const parsed = UpdateHomepageShortcutBody.strict().safeParse(req.body);
  if (slot === undefined || !parsed.success || !parsed.data.label.trim()) {
    res.status(400).json({ error: "Choose a valid shortcut and enter a label of up to 60 characters." });
    return;
  }
  const { systemId } = parsed.data;
  const label = parsed.data.label.trim();
  const pagePath = systemId === null ? "" : parsed.data.pagePath.trim();
  const externalUrl = parsed.data.externalUrl?.trim() ?? "";
  if (externalUrl && (systemId !== null || !isExternalShortcutUrl(externalUrl))) {
    res.status(400).json({ error: "Choose External link and enter a complete HTTP or HTTPS address without embedded credentials." });
    return;
  }
  if (!isShortcutPagePath(pagePath)) {
    res.status(400).json({ error: "Enter a page path within the selected system, such as /reports, or leave it blank." });
    return;
  }
  const shortcut = await db.transaction(async tx => {
    if (systemId !== null) {
      const system = await tx.select({ id: systems.id, name: systems.name, launchUrl: systems.launchUrl })
        .from(systems).where(eq(systems.id, systemId)).for("share");
      if (!safeNavigationSystems(system).length) return undefined;
    }
    const settings = { label, systemId, pagePath, externalUrl };
    const [saved] = await tx.insert(homepageShortcuts).values({ slot, ...settings })
      .onConflictDoUpdate({ target: homepageShortcuts.slot, set: settings }).returning();
    await audit(res, "homepage_shortcut.updated", { type: "homepage_shortcut", id: slot, label }, { systemId, external: !!externalUrl }, tx);
    return saved;
  });
  if (!shortcut) { res.status(400).json({ error: "Choose a connected system with a valid login-start address." }); return; }
  res.json(shortcut);
});

export default router;
