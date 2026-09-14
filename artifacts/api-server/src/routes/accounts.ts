import { Router, type RequestHandler } from "express";
import { clerkClient, getAuth } from "@clerk/express";
import { rateLimit } from "express-rate-limit";
import { db, accounts, resetRequests } from "@workspace/db";
import { and, desc, eq, sql } from "drizzle-orm";
import { CreateUserBody, RequestPasswordResetBody, ResolveResetRequestBody } from "@workspace/api-zod";

const router = Router();
const titleCase = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase().replace(/(^|[\s'-])\p{L}/gu, char => char.toUpperCase());
const writeGuard: RequestHandler = (req, res, next) => {
  if (req.headers["sec-fetch-site"] === "cross-site") {
    res.status(403).json({ error: "Cross-site requests are not allowed." });
    return;
  }
  next();
};
const requireAccount: RequestHandler = async (req, res, next) => {
  const id = getAuth(req).userId;
  if (!id) { res.status(401).json({ error: "Please sign in." }); return; }
  const [account] = await db.select().from(accounts).where(eq(accounts.id, id));
  if (!account) { res.status(403).json({ error: "Your account has not been registered by the superadmin." }); return; }
  res.locals.account = account;
  next();
};
const requireAdmin: RequestHandler = (_req, res, next) => {
  if (res.locals.account.role !== "superadmin") { res.status(403).json({ error: "Superadmin access required." }); return; }
  next();
};
router.get("/me", requireAccount, (_req, res) => { res.json(res.locals.account); });
router.get("/users", requireAccount, requireAdmin, async (_req, res) => {
  res.json(await db.select().from(accounts).orderBy(desc(accounts.createdAt)));
});
router.post("/users", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const parsed = CreateUserBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid work email, full name, and a password of at least 12 characters." }); return; }
  const email = parsed.data.email.trim().toLowerCase();
  const fullName = titleCase(parsed.data.fullName);
  const existing = await db.select().from(accounts).where(eq(accounts.email, email));
  if (existing.length) { res.status(409).json({ error: "This work email is already registered." }); return; }
  let user;
  try {
    user = await clerkClient.users.createUser({
      emailAddress: [email], password: parsed.data.password,
      firstName: fullName.split(" ")[0], lastName: fullName.split(" ").slice(1).join(" "),
      skipLegalChecks: true,
    });
  } catch {
    res.status(400).json({ error: "Account creation failed. The email may already exist or the password may not meet security requirements. Use a unique, strong password." }); return;
  }
  try {
    const [account] = await db.insert(accounts).values({ id: user.id, email, fullName, role: "user" }).returning();
    res.json(account);
  } catch (error) {
    await clerkClient.users.deleteUser(user.id);
    throw error;
  }
});
router.post("/reset-requests", writeGuard, rateLimit({
  windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: "draft-8", legacyHeaders: false,
  message: { error: "Too many reset requests. Please try again in 15 minutes." },
}), async (req, res) => {
  const parsed = RequestPasswordResetBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid work email and full name." }); return; }
  const email = parsed.data.email.trim().toLowerCase();
  const fullName = titleCase(parsed.data.fullName);
  await db.transaction(async tx => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${email}))`);
    const existing = await tx.select().from(resetRequests).where(and(eq(resetRequests.email, email), eq(resetRequests.status, "pending")));
    if (!existing.length) await tx.insert(resetRequests).values({ email, fullName });
  });
  res.json({ message: "Your password-reset request has been submitted to the superadmin for review." });
});
router.get("/reset-requests", requireAccount, requireAdmin, async (_req, res) => {
  res.json(await db.select().from(resetRequests).orderBy(desc(resetRequests.createdAt)));
});
router.patch("/reset-requests/:id", writeGuard, requireAccount, requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const parsed = ResolveResetRequestBody.safeParse(req.body);
  if (!Number.isSafeInteger(id) || !parsed.success || (parsed.data.status === "resolved" && !parsed.data.password)) {
    res.status(400).json({ error: "Choose an action and provide a new password of at least 12 characters when approving." }); return;
  }
  await db.transaction(async tx => {
    const [request] = await tx.select().from(resetRequests).where(eq(resetRequests.id, id)).for("update");
    if (!request) { res.status(404).json({ error: "Request not found." }); return; }
    if (request.status !== "pending") { res.status(409).json({ error: "This request has already been handled." }); return; }
    if (parsed.data.status === "resolved") {
      const [account] = await tx.select().from(accounts).where(eq(accounts.email, request.email));
      if (!account || titleCase(account.fullName) !== titleCase(request.fullName)) {
        res.status(400).json({ error: "The work email and full name do not match a registered account. Verify identity before proceeding." }); return;
      }
      try {
        await clerkClient.users.updateUser(account.id, { password: parsed.data.password, signOutOfOtherSessions: true });
      } catch {
        res.status(400).json({ error: "Password could not be changed. Please use a stronger, uncompromised password and try again." }); return;
      }
    }
    await tx.update(resetRequests).set({ status: parsed.data.status, resolvedBy: res.locals.account.id, resolvedAt: new Date() }).where(eq(resetRequests.id, id));
    res.json({ message: parsed.data.status === "resolved" ? "Password updated. Share the new password securely with the verified user." : "Request rejected." });
  });
});
export default router;