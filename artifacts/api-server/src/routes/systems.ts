import { Router } from "express";
import { randomBytes } from "node:crypto";
import { db, accessRequests, accounts, systems, systemAccess } from "@workspace/db";
import { and, asc, eq, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { CreateSystemBody, SetSystemAccessBody, UploadSystemPreviewBody } from "@workspace/api-zod";
import { requireAccount, requireAdmin, writeGuard } from "../middlewares/auth";
import { getJwks, sha256 } from "../lib/sso";
import { iconUrl, parsePreviewDataUrl, previewUrl, systemImageUrl } from "../lib/system-preview";
import { audit } from "../lib/audit";
import { isHttpsUrl } from "../lib/urls";

const router = Router();
const parseId = (value: unknown) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
};
// URL-safe, so client_secret_basic encoding can't alter them.
const newSecret = () => randomBytes(32).toString("base64url");
// Everything except the secret hash.
const systemColumns = {
  id: systems.id, clientId: systems.clientId, name: systems.name, description: systems.description,
  details: systems.details, modules: systems.modules,
  launchUrl: systems.launchUrl, redirectUris: systems.redirectUris, createdAt: systems.createdAt,
  integrationEnabled: systems.integrationEnabled, integrationUrl: systems.integrationUrl,
  previewUpdatedAt: systems.previewUpdatedAt, iconUpdatedAt: systems.iconUpdatedAt,
  simpleViewName: systems.simpleViewName,
};
const loadManagedSystems = async (id?: number) => {
  const rows = await db.select(systemColumns).from(systems).where(id === undefined ? undefined : eq(systems.id, id)).orderBy(asc(systems.name));
  const grants = rows.length ? await db.select({ accountId: systemAccess.accountId, systemId: systemAccess.systemId }).from(systemAccess)
    .innerJoin(accounts, eq(accounts.id, systemAccess.accountId))
    .where(and(inArray(systemAccess.systemId, rows.map(row => row.id)), isNull(accounts.deletedAt))) : [];
  return rows.map(({ previewUpdatedAt, iconUpdatedAt, ...system }) => ({
    ...system,
    previewUrl: previewUrl(system.id, previewUpdatedAt),
    iconUrl: iconUrl(system.id, iconUpdatedAt),
    accountIds: grants.filter(grant => grant.systemId === system.id).map(grant => grant.accountId),
  }));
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
    ...(parsed.data.simpleViewName !== undefined && { simpleViewName: parsed.data.simpleViewName.trim() }),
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
  const rows = await db.select({
    id: systems.id, name: systems.name, description: systems.description,
    details: systems.details, modules: systems.modules, launchUrl: systems.launchUrl,
    previewUpdatedAt: systems.previewUpdatedAt,
  })
    .from(systems).innerJoin(systemAccess, eq(systemAccess.systemId, systems.id))
    .where(eq(systemAccess.accountId, res.locals.account.id)).orderBy(asc(systems.name));
  res.json(rows.map(({ previewUpdatedAt, ...system }) => ({ ...system, previewUrl: previewUrl(system.id, previewUpdatedAt) })));
});
router.get("/admin/systems", requireAccount, requireAdmin, async (_req, res) => {
  res.json(await loadManagedSystems());
});
router.post("/admin/systems", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const values = parseSystem(req.body);
  if (!values) { res.status(400).json({ error: INVALID_SYSTEM }); return; }
  const clientSecret = newSecret();
  const [{ previewUpdatedAt, iconUpdatedAt, ...system }] = await db.insert(systems).values({
    ...values,
    clientId: `sys_${randomBytes(12).toString("base64url")}`,
    clientSecretHash: sha256(clientSecret),
  }).returning(systemColumns);
  await audit(res, "system.created", { type: "system", id: system.id, label: system.name }, { launchUrl: system.launchUrl, redirectUris: system.redirectUris });
  res.json({ ...system, previewUrl: previewUrl(system.id, previewUpdatedAt), iconUrl: iconUrl(system.id, iconUpdatedAt), accountIds: [], clientSecret });
});
router.put("/admin/systems/:id", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  const values = parseSystem(req.body);
  if (id === undefined || !values) { res.status(400).json({ error: INVALID_SYSTEM }); return; }
  const [before] = await db.select({
    name: systems.name, simpleViewName: systems.simpleViewName,
    description: systems.description, details: systems.details, modules: systems.modules,
    launchUrl: systems.launchUrl, redirectUris: systems.redirectUris,
  }).from(systems).where(eq(systems.id, id));
  if (!before) { res.status(404).json({ error: "System not found." }); return; }
  const updated = await db.update(systems).set(values).where(eq(systems.id, id)).returning({ id: systems.id });
  if (!updated.length) { res.status(404).json({ error: "System not found." }); return; }
  const changed = (Object.keys(values) as (keyof typeof values)[]).filter(key => JSON.stringify(before[key]) !== JSON.stringify(values[key]));
  if (changed.length) {
    await audit(res, "system.updated", { type: "system", id, label: values.name }, {
      changed,
      ...(changed.includes("name") && { previousName: before.name }),
      ...(changed.includes("launchUrl") && { launchUrl: { from: before.launchUrl, to: values.launchUrl } }),
      ...(changed.includes("redirectUris") && { redirectUris: { from: before.redirectUris, to: values.redirectUris } }),
    });
  }
  const [system] = await loadManagedSystems(id);
  res.json(system);
});
router.post("/admin/systems/:id/secret", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  const clientSecret = newSecret();
  const updated = id === undefined ? [] : await db.update(systems).set({ clientSecretHash: sha256(clientSecret) }).where(eq(systems.id, id)).returning({ id: systems.id, name: systems.name });
  if (!updated.length) { res.status(404).json({ error: "System not found." }); return; }
  req.log.info({ systemId: id }, "Client secret replaced");
  await audit(res, "system.secret_rotated", { type: "system", id: updated[0].id, label: updated[0].name });
  res.set("Cache-Control", "no-store").json({ clientSecret });
});
router.delete("/admin/systems/:id", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  const deleted = id === undefined ? [] : await db.delete(systems).where(eq(systems.id, id)).returning({ id: systems.id, name: systems.name });
  if (!deleted.length) { res.status(404).json({ error: "System not found." }); return; }
  await audit(res, "system.removed", { type: "system", id: deleted[0].id, label: deleted[0].name });
  res.json({ message: "System removed. Lenog will no longer sign anyone in to it." });
});
router.put("/admin/systems/:id/access", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  const parsed = SetSystemAccessBody.safeParse(req.body);
  if (id === undefined || !parsed.success) { res.status(400).json({ error: "Choose which users can access this system." }); return; }
  const accountIds = [...new Set(parsed.data.accountIds)];
  let failure: { code: number; error: string } | undefined;
  let systemName = "";
  let previousIds: string[] = [];
  await db.transaction(async tx => {
    const [system] = await tx.select({ id: systems.id, name: systems.name }).from(systems).where(eq(systems.id, id)).for("update");
    if (!system) { failure = { code: 404, error: "System not found." }; return; }
    systemName = system.name;
    previousIds = (await tx.select({ accountId: systemAccess.accountId }).from(systemAccess).innerJoin(accounts, eq(accounts.id, systemAccess.accountId))
      .where(and(eq(systemAccess.systemId, id), isNull(accounts.deletedAt)))).map(row => row.accountId);
    const known = accountIds.length ? await tx.select({ id: accounts.id }).from(accounts).where(and(inArray(accounts.id, accountIds), isNull(accounts.deletedAt))) : [];
    if (known.length !== accountIds.length) { failure = { code: 400, error: "One or more selected users no longer exist. Refresh and try again." }; return; }
    await tx.delete(systemAccess).where(and(eq(systemAccess.systemId, id), accountIds.length ? notInArray(systemAccess.accountId, accountIds) : undefined,
      sql`exists (select 1 from ${accounts} where ${accounts.id} = ${systemAccess.accountId} and ${accounts.deletedAt} is null)`));
    if (accountIds.length) {
      await tx.insert(systemAccess).values(accountIds.map(accountId => ({ accountId, systemId: id, grantedBy: res.locals.account.id }))).onConflictDoNothing();
      // Granting access here also settles any pending requests for it.
      await tx.update(accessRequests).set({ status: "approved", resolvedBy: res.locals.account.id, resolvedAt: new Date() })
        .where(and(eq(accessRequests.systemId, id), eq(accessRequests.status, "pending"), inArray(accessRequests.accountId, accountIds)));
    }
  });
  if (failure) { res.status(failure.code).json({ error: failure.error }); return; }
  const added = accountIds.filter(accountId => !previousIds.includes(accountId));
  const removed = previousIds.filter(accountId => !accountIds.includes(accountId));
  if (added.length || removed.length) {
    const people = await db.select({ id: accounts.id, name: accounts.fullName, email: accounts.email })
      .from(accounts).where(inArray(accounts.id, [...added, ...removed]));
    const named = (ids: string[]) => people.filter(person => ids.includes(person.id));
    await audit(res, "system.access_changed", { type: "system", id, label: systemName }, { added: named(added), removed: named(removed) });
  }
  const [system] = await loadManagedSystems(id);
  res.json(system);
});
for (const kind of ["preview", "icon"] as const) {
  const imageColumns = kind === "icon"
    ? { image: systems.iconImage, type: systems.iconType }
    : { image: systems.previewImage, type: systems.previewType };
  const imageValues = (image: Buffer | null, type: string | null, updatedAt: Date | null) => kind === "icon"
    ? { iconImage: image, iconType: type, iconUpdatedAt: updatedAt }
    : { previewImage: image, previewType: type, previewUpdatedAt: updatedAt };

  router.get(`/systems/:id/${kind}`, requireAccount, async (req, res) => {
    const id = parseId(req.params.id);
    const [row] = id === undefined ? [] : await db.select(imageColumns).from(systems).where(eq(systems.id, id));
    if (!row?.image || !row.type) { res.status(404).json({ error: `This system has no ${kind}.` }); return; }
    res.set({
      "Content-Type": row.type,
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    }).send(row.image);
  });

  // Recheck image type and size on the server after browser resizing.
  router.put(`/admin/systems/:id/${kind}`, writeGuard, requireAccount, requireAdmin, async (req, res) => {
    const id = parseId(req.params.id);
    const parsed = UploadSystemPreviewBody.safeParse(req.body);
    const image = parsed.success ? parsePreviewDataUrl(parsed.data.image) : undefined;
    if (id === undefined || !image) { res.status(400).json({ error: "Upload a PNG, JPEG or WebP image of up to 600 KB." }); return; }
    const updatedAt = new Date();
    const [updated] = await db.update(systems).set(imageValues(image.bytes, image.type, updatedAt))
      .where(eq(systems.id, id)).returning({ name: systems.name });
    if (!updated) { res.status(404).json({ error: "System not found." }); return; }
    req.log.info({ systemId: id, bytes: image.bytes.length }, `System ${kind} updated`);
    await audit(res, `system.${kind}_updated`, { type: "system", id, label: updated.name });
    res.json({ [`${kind}Url`]: systemImageUrl(id, updatedAt, kind) });
  });
  router.delete(`/admin/systems/:id/${kind}`, writeGuard, requireAccount, requireAdmin, async (req, res) => {
    const id = parseId(req.params.id);
    const [updated] = id === undefined ? [] : await db.update(systems).set(imageValues(null, null, null))
      .where(eq(systems.id, id)).returning({ id: systems.id, name: systems.name });
    if (!updated) { res.status(404).json({ error: "System not found." }); return; }
    await audit(res, `system.${kind}_removed`, { type: "system", id: updated.id, label: updated.name });
    res.json({});
  });
}
export default router;
