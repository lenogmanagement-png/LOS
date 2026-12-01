import { Router } from "express";
import { db, accessRequests, accounts, systems, systemAccess } from "@workspace/db";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { RequestSystemAccessBody, ResolveAccessRequestBody } from "@workspace/api-zod";
import { requireAccount, requireAdmin, writeGuard } from "../middlewares/auth";
import { iconUrl, previewUrl } from "../lib/system-preview";
import { audit } from "../lib/audit";
import { isDirectLaunchSystem } from "../lib/direct-launch";
import { safeNavigationSystems } from "../lib/system-navigation";
import { loadNavigationSystems } from "../lib/system-navigation-store";

const router = Router();

// Every connected system with its details, whether the signed-in user has access, and their latest request.
// The home page shows all of them; the open address is only included for systems the user can open.
router.get("/account/systems", requireAccount, async (_req, res) => {
  const accountId: string = res.locals.account.id;
  const [catalog, grants, requests] = await Promise.all([
    db.select({
      id: systems.id, name: systems.name, description: systems.description,
      details: systems.details, modules: systems.modules, launchUrl: systems.launchUrl,
      previewUpdatedAt: systems.previewUpdatedAt, iconUpdatedAt: systems.iconUpdatedAt,
      simpleViewName: systems.simpleViewName,
    }).from(systems).orderBy(asc(systems.name)),
    db.select({ systemId: systemAccess.systemId }).from(systemAccess).where(eq(systemAccess.accountId, accountId)),
    db.select({ systemId: accessRequests.systemId, status: accessRequests.status, createdAt: accessRequests.createdAt })
      .from(accessRequests).where(eq(accessRequests.accountId, accountId)).orderBy(desc(accessRequests.createdAt)),
  ]);
  const granted = new Set(grants.map(grant => grant.systemId));
  res.json(catalog.map(({ launchUrl, previewUpdatedAt, iconUpdatedAt, ...system }) => {
    const latest = requests.find(request => request.systemId === system.id);
    const hasAccess = granted.has(system.id);
    return {
      ...system,
      previewUrl: previewUrl(system.id, previewUpdatedAt),
      iconUrl: iconUrl(system.id, iconUpdatedAt),
      hasAccess,
      directLaunch: isDirectLaunchSystem(system.name),
      ...(hasAccess && { launchUrl }),
      ...(latest && { requestStatus: latest.status, requestedAt: latest.createdAt }),
    };
  }));
});

// Checks the user's grant at click time, then returns the registry's login-start address.
// Never accepts a URL from the caller. The system's OIDC request is still checked again at /oidc/authorize.
router.get("/account/systems/:id/launch", requireAccount, async (req, res) => {
  res.set({ "Cache-Control": "no-store", Pragma: "no-cache" });
  const rawId = req.params.id;
  const id = typeof rawId === "string" && /^[1-9]\d{0,9}$/.test(rawId) ? Number(rawId) : NaN;
  if (!Number.isSafeInteger(id) || id > 2_147_483_647) { res.status(400).json({ error: "Choose a valid system." }); return; }
  const [system] = safeNavigationSystems(await loadNavigationSystems(res.locals.account.id, id));
  if (!system) {
    res.status(403).json({ error: "You don't have access to this system. Request access from the home page.", code: "no_access" });
    return;
  }
  res.json({ redirectTo: system.launchUrl });
});

router.post("/access-requests", writeGuard, requireAccount, async (req, res) => {
  const parsed = RequestSystemAccessBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Choose a system, and keep the reason under 500 characters." }); return; }
  const accountId: string = res.locals.account.id;
  const { systemId } = parsed.data;
  let failure: { code: number; error: string } | undefined;
  let alreadyPending = false;
  let systemName = "";
  await db.transaction(async tx => {
    // One pending request per user and system, even if the button is clicked twice.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`access:${accountId}:${systemId}`}))`);
    const [system] = await tx.select({ id: systems.id, name: systems.name }).from(systems).where(eq(systems.id, systemId));
    if (!system) { failure = { code: 404, error: "This system no longer exists. Refresh and try again." }; return; }
    systemName = system.name;
    const [grant] = await tx.select({ systemId: systemAccess.systemId }).from(systemAccess)
      .where(and(eq(systemAccess.accountId, accountId), eq(systemAccess.systemId, systemId)));
    if (grant) { failure = { code: 409, error: "You already have access to this system." }; return; }
    const [pending] = await tx.select({ id: accessRequests.id }).from(accessRequests)
      .where(and(eq(accessRequests.accountId, accountId), eq(accessRequests.systemId, systemId), eq(accessRequests.status, "pending")));
    if (pending) { alreadyPending = true; return; }
    await tx.insert(accessRequests).values({ accountId, systemId, reason: parsed.data.reason?.trim() ?? "" });
  });
  if (failure) { res.status(failure.code).json({ error: failure.error }); return; }
  req.log.info({ systemId }, "Access requested");
  if (!alreadyPending) {
    const reason = parsed.data.reason?.trim();
    await audit(res, "access_request.created", { type: "system", id: systemId, label: systemName }, reason ? { reason } : {});
  }
  res.json({ message: alreadyPending
    ? "You've already requested access to this system. The superadmin will review it."
    : "Request sent. The superadmin will review it." });
});

router.get("/admin/access-requests", requireAccount, requireAdmin, async (_req, res) => {
  res.json(await db.select({
    id: accessRequests.id, accountId: accessRequests.accountId, email: accounts.email, fullName: accounts.fullName,
    systemId: accessRequests.systemId, systemName: systems.name, reason: accessRequests.reason,
    status: accessRequests.status, createdAt: accessRequests.createdAt,
    hasAccess: sql<boolean>`exists (select 1 from ${systemAccess} where ${systemAccess.accountId} = ${accessRequests.accountId} and ${systemAccess.systemId} = ${accessRequests.systemId})`,
  }).from(accessRequests)
    .innerJoin(accounts, eq(accounts.id, accessRequests.accountId))
    .innerJoin(systems, eq(systems.id, accessRequests.systemId))
    .orderBy(desc(accessRequests.createdAt)));
});

router.patch("/admin/access-requests/:id", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const parsed = ResolveAccessRequestBody.safeParse(req.body);
  if (!Number.isSafeInteger(id) || !parsed.success) { res.status(400).json({ error: "Choose approve or reject." }); return; }
  const { status } = parsed.data;
  let failure: { code: number; error: string } | undefined;
  await db.transaction(async tx => {
    const [request] = await tx.select().from(accessRequests).where(eq(accessRequests.id, id)).for("update");
    if (!request) { failure = { code: 404, error: "Request not found." }; return; }
    if (status === "approved") {
      const [account] = await tx.select({ id: accounts.id }).from(accounts)
        .where(and(eq(accounts.id, request.accountId), isNull(accounts.deletedAt)));
      if (!account) { failure = { code: 409, error: "This account has been deleted. Reject the request instead." }; return; }
    }
    if (request.status !== "pending") { failure = { code: 409, error: "This request has already been handled." }; return; }
    await tx.update(accessRequests).set({ status, resolvedBy: res.locals.account.id, resolvedAt: new Date() }).where(eq(accessRequests.id, id));
    if (status === "approved") {
      await tx.insert(systemAccess).values({ accountId: request.accountId, systemId: request.systemId, grantedBy: res.locals.account.id }).onConflictDoNothing();
    }
  });
  if (failure) { res.status(failure.code).json({ error: failure.error }); return; }
  req.log.info({ requestId: id, status }, "Access request resolved");
  const [info] = await db.select({ userName: accounts.fullName, userEmail: accounts.email, systemName: systems.name })
    .from(accessRequests)
    .innerJoin(accounts, eq(accounts.id, accessRequests.accountId))
    .innerJoin(systems, eq(systems.id, accessRequests.systemId))
    .where(eq(accessRequests.id, id));
  await audit(res, `access_request.${status}`,
    { type: "access_request", id, label: info ? `${info.userName} → ${info.systemName}` : `Request ${id}` },
    info ?? {});
  res.json({ message: status === "approved"
    ? "Access granted. The system now appears on their home page."
    : "Request rejected." });
});

export default router;
