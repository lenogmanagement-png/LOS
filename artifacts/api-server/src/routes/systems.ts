import { Router } from "express";
import { randomBytes } from "node:crypto";
import { db, accessRequests, accounts, systems, systemAccess } from "@workspace/db";
import { and, asc, eq, inArray, notInArray } from "drizzle-orm";
import { CreateSystemBody, SetSystemAccessBody } from "@workspace/api-zod";
import { requireAccount, requireAdmin, writeGuard } from "../middlewares/auth";
import { getJwks, sha256 } from "../lib/sso";

const router = Router();
const parseId = (value: unknown) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
};
// Browsers are sent to these addresses, so only real https URLs without fragments are allowed.
const isHttpsUrl = (value: string) => {
  try { const url = new URL(value); return url.protocol === "https:" && !url.hash; } catch { return false; }
};
// URL-safe, so client_secret_basic encoding can't alter them.
const newSecret = () => randomBytes(32).toString("base64url");
// Everything except the secret hash.
const systemColumns = {
  id: systems.id, clientId: systems.clientId, name: systems.name, description: systems.description,
  details: systems.details, modules: systems.modules,
  launchUrl: systems.launchUrl, redirectUris: systems.redirectUris, createdAt: systems.createdAt,
};
const loadManagedSystems = async (id?: number) => {
  const rows = await db.select(systemColumns).from(systems).where(id === undefined ? undefined : eq(systems.id, id)).orderBy(asc(systems.name));
  const grants = rows.length ? await db.select().from(systemAccess).where(inArray(systemAccess.systemId, rows.map(row => row.id))) : [];
  return rows.map(system => ({ ...system, accountIds: grants.filter(grant => grant.systemId === system.id).map(grant => grant.accountId) }));
};
const INVALID_SYSTEM = "Enter a system name, a login-start address, and 1 to 10 redirect addresses, all starting with https://.";
const parseSystem = (body: unknown) => {
  const parsed = CreateSystemBody.safeParse(body);
  if (!parsed.success) return undefined;
  const launchUrl = parsed.data.launchUrl.trim();
  // Stored exactly as entered: clients must send a character-for-character match.
  const redirectUris = [...new Set(parsed.data.redirectUris.map(uri => uri.trim()))];
  if (!isHttpsUrl(launchUrl) || !redirectUris.length || !redirectUris.every(isHttpsUrl)) return undefined;
  return {
    name: parsed.data.name.trim(),
    description: parsed.data.description?.trim() ?? "",
    details: parsed.data.details?.trim() ?? "",
    modules: (parsed.data.modules ?? [])
      .map(module => ({ name: module.name.trim(), description: module.description.trim() }))
      .filter(module => module.name),
    launchUrl,
    redirectUris,
  };
};

router.get("/sso/jwks.json", async (_req, res) => {
  res.set("Cache-Control", "public, max-age=300").json(await getJwks());
});
router.get("/systems", requireAccount, async (_req, res) => {
  res.json(await db.select({
    id: systems.id, name: systems.name, description: systems.description,
    details: systems.details, modules: systems.modules, launchUrl: systems.launchUrl,
  })
    .from(systems).innerJoin(systemAccess, eq(systemAccess.systemId, systems.id))
    .where(eq(systemAccess.accountId, res.locals.account.id)).orderBy(asc(systems.name)));
});
router.get("/admin/systems", requireAccount, requireAdmin, async (_req, res) => {
  res.json(await loadManagedSystems());
});
router.post("/admin/systems", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const values = parseSystem(req.body);
  if (!values) { res.status(400).json({ error: INVALID_SYSTEM }); return; }
  const clientSecret = newSecret();
  const [system] = await db.insert(systems).values({
    ...values,
    clientId: `sys_${randomBytes(12).toString("base64url")}`,
    clientSecretHash: sha256(clientSecret),
  }).returning(systemColumns);
  res.json({ ...system, accountIds: [], clientSecret });
});
router.put("/admin/systems/:id", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  const values = parseSystem(req.body);
  if (id === undefined || !values) { res.status(400).json({ error: INVALID_SYSTEM }); return; }
  const updated = await db.update(systems).set(values).where(eq(systems.id, id)).returning({ id: systems.id });
  if (!updated.length) { res.status(404).json({ error: "System not found." }); return; }
  const [system] = await loadManagedSystems(id);
  res.json(system);
});
router.post("/admin/systems/:id/secret", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  const clientSecret = newSecret();
  const updated = id === undefined ? [] : await db.update(systems).set({ clientSecretHash: sha256(clientSecret) }).where(eq(systems.id, id)).returning({ id: systems.id });
  if (!updated.length) { res.status(404).json({ error: "System not found." }); return; }
  req.log.info({ systemId: id }, "Client secret replaced");
  res.set("Cache-Control", "no-store").json({ clientSecret });
});
router.delete("/admin/systems/:id", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  const deleted = id === undefined ? [] : await db.delete(systems).where(eq(systems.id, id)).returning({ id: systems.id });
  if (!deleted.length) { res.status(404).json({ error: "System not found." }); return; }
  res.json({ message: "System removed. Lenog will no longer sign anyone in to it." });
});
router.put("/admin/systems/:id/access", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  const parsed = SetSystemAccessBody.safeParse(req.body);
  if (id === undefined || !parsed.success) { res.status(400).json({ error: "Choose which users can access this system." }); return; }
  const accountIds = [...new Set(parsed.data.accountIds)];
  let failure: { code: number; error: string } | undefined;
  await db.transaction(async tx => {
    const [system] = await tx.select({ id: systems.id }).from(systems).where(eq(systems.id, id)).for("update");
    if (!system) { failure = { code: 404, error: "System not found." }; return; }
    const known = accountIds.length ? await tx.select({ id: accounts.id }).from(accounts).where(inArray(accounts.id, accountIds)) : [];
    if (known.length !== accountIds.length) { failure = { code: 400, error: "One or more selected users no longer exist. Refresh and try again." }; return; }
    await tx.delete(systemAccess).where(and(eq(systemAccess.systemId, id), accountIds.length ? notInArray(systemAccess.accountId, accountIds) : undefined));
    if (accountIds.length) {
      await tx.insert(systemAccess).values(accountIds.map(accountId => ({ accountId, systemId: id, grantedBy: res.locals.account.id }))).onConflictDoNothing();
      // Granting access here also settles any pending requests for it.
      await tx.update(accessRequests).set({ status: "approved", resolvedBy: res.locals.account.id, resolvedAt: new Date() })
        .where(and(eq(accessRequests.systemId, id), eq(accessRequests.status, "pending"), inArray(accessRequests.accountId, accountIds)));
    }
  });
  if (failure) { res.status(failure.code).json({ error: failure.error }); return; }
  const [system] = await loadManagedSystems(id);
  res.json(system);
});
export default router;
