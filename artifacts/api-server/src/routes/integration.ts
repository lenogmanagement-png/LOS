import { Router, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { db, systems } from "@workspace/db";
import { eq } from "drizzle-orm";
import { UpdateSystemIntegrationBody } from "@workspace/api-zod";
import { requireAccount, requireAdmin, writeGuard } from "../middlewares/auth";
import { getIssuer, signIntegrationRequest, verifyIntegrationToken } from "../lib/sso";
import { audit } from "../lib/audit";
import { isHttpsUrl } from "../lib/urls";
import { listStaff, parseStaffQuery, staffDirectoryClientIds } from "../lib/staff-directory";

// Data connection between Lenog and connected systems. See docs/system-data-connection.md.
// /status proves the connection both ways; /staff is the one data endpoint, for allowlisted systems only.
const router = Router();
const parseId = (value: unknown) => {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
};

const integrationLimiter = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false });

// Re-checks the system on every call, so turning the connection off takes effect before tokens expire.
const requireIntegrationClient: RequestHandler = async (req, res, next) => {
  res.set({ "Cache-Control": "no-store", Pragma: "no-cache" });
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) throw new Error("Missing bearer token");
    const { clientId } = await verifyIntegrationToken(header.slice(7));
    const [system] = await db.select({ id: systems.id, name: systems.name, clientId: systems.clientId, enabled: systems.integrationEnabled })
      .from(systems).where(eq(systems.clientId, clientId));
    if (!system?.enabled) throw new Error("Connection off");
    res.locals.integrationSystem = system;
    next();
  } catch {
    res.status(401).set("WWW-Authenticate", 'Bearer error="invalid_token"').json({ error: "invalid_token" });
  }
};

router.get("/integration/v1/status", integrationLimiter, requireIntegrationClient, (_req, res) => {
  const system = res.locals.integrationSystem;
  res.json({ ok: true, issuer: getIssuer(), system: { id: system.id, name: system.name }, time: new Date().toISOString() });
});

// Everyone registered in Lenog, for systems named in LOS_STAFF_DIRECTORY_CLIENT_IDS (HRMS).
router.get("/integration/v1/staff", integrationLimiter, requireIntegrationClient, async (req, res) => {
  const system = res.locals.integrationSystem;
  if (!staffDirectoryClientIds().includes(system.clientId)) { res.status(403).json({ error: "forbidden_resource" }); return; }
  const query = parseStaffQuery(req.query);
  if (!query) { res.status(400).json({ error: "invalid_query" }); return; }
  res.json(await listStaff(system.id, query));
});

const INVALID_INTEGRATION = "Enter the system's API address starting with https://, or leave it empty.";
router.put("/admin/systems/:id/integration", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  const parsed = UpdateSystemIntegrationBody.safeParse(req.body);
  const url = parsed.success ? parsed.data.url?.trim().replace(/\/+$/, "") || null : null;
  if (id === undefined || !parsed.success || (url !== null && (!isHttpsUrl(url) || url.length > 500))) {
    res.status(400).json({ error: INVALID_INTEGRATION }); return;
  }
  const [before] = await db.select({ name: systems.name, enabled: systems.integrationEnabled, url: systems.integrationUrl })
    .from(systems).where(eq(systems.id, id));
  if (!before) { res.status(404).json({ error: "System not found." }); return; }
  const enabled = parsed.data.enabled;
  await db.update(systems).set({ integrationEnabled: enabled, integrationUrl: url }).where(eq(systems.id, id));
  if (before.enabled !== enabled || before.url !== url) {
    await audit(res, "system.integration_updated", { type: "system", id, label: before.name }, {
      ...(before.enabled !== enabled && { enabled: { from: before.enabled, to: enabled } }),
      ...(before.url !== url && { url: { from: before.url, to: url } }),
    });
  }
  res.json({ enabled, url });
});

// Calls the system's GET <url>/status with a Lenog-signed token and reports only the outcome,
// never the response body, so this can't be used to read arbitrary pages.
router.post("/admin/systems/:id/integration/test", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const id = parseId(req.params.id);
  const [system] = id === undefined ? [] : await db.select({ clientId: systems.clientId, enabled: systems.integrationEnabled, url: systems.integrationUrl })
    .from(systems).where(eq(systems.id, id));
  if (!system) { res.status(404).json({ error: "System not found." }); return; }
  if (!system.enabled || !system.url) { res.status(400).json({ error: "Turn on the data connection and save the system's API address first." }); return; }
  const started = Date.now();
  const result = (ok: boolean, message: string, httpStatus?: number) =>
    res.set("Cache-Control", "no-store").json({ ok, message, ...(httpStatus !== undefined && { httpStatus }), durationMs: Date.now() - started });
  try {
    const response = await fetch(`${system.url}/status`, {
      headers: { authorization: `Bearer ${await signIntegrationRequest(system.clientId)}`, accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    const body = response.headers.get("content-type")?.includes("json") ? await response.json().catch(() => undefined) as { ok?: unknown } | undefined : undefined;
    if (response.ok && body?.ok === true) { result(true, "Connected. The system accepted Lenog's token.", response.status); return; }
    if (response.status === 401 || response.status === 403) { result(false, "The system rejected Lenog's token. Check its issuer and client ID settings.", response.status); return; }
    if (response.ok) { result(false, "The system answered, but not with {\"ok\": true}. Check the API address.", response.status); return; }
    result(false, `The system answered with HTTP ${response.status}.`, response.status);
  } catch (error: any) {
    req.log.warn({ systemId: id, errorType: error?.name }, "Integration test failed");
    result(false, error?.name === "TimeoutError" ? "The system did not answer within 10 seconds." : "Could not reach the system's API address.");
  }
});

export default router;
