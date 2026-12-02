import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { and, desc, eq, isNull, lt } from "drizzle-orm";
import { db, portalMessages } from "@workspace/db";
import { ListPortalMessagesQueryParams, RemovePortalMessageParams, SendPortalMessageBody } from "@workspace/api-zod";
import { audit } from "../lib/audit";
import { requireAccount, writeGuard } from "../middlewares/auth";

const router = Router();
const pageSize = 50;
// One person can't flood the shared chat: 20 messages a minute is far above normal typing.
const sendLimiter = rateLimit({
  windowMs: 60_000, limit: 20, keyGenerator: (_req, res) => res.locals.account.id,
  message: { error: "You're sending messages too quickly. Wait a minute and try again." },
  standardHeaders: "draft-8", legacyHeaders: false,
});
const columns = {
  id: portalMessages.id,
  senderId: portalMessages.senderId,
  senderName: portalMessages.senderName,
  body: portalMessages.body,
  createdAt: portalMessages.createdAt,
};

router.get("/messages", requireAccount, async (req, res) => {
  const parsed = ListPortalMessagesQueryParams.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ error: "Invalid message cursor." }); return; }

  const { before } = parsed.data;
  const rows = await db.select(columns).from(portalMessages)
    .where(and(isNull(portalMessages.removedAt), before === undefined ? undefined : lt(portalMessages.id, before)))
    .orderBy(desc(portalMessages.id)).limit(pageSize + 1);
  const messages = rows.slice(0, pageSize);
  res.set("Cache-Control", "no-store").json({
    messages,
    ...(rows.length > pageSize && { nextBefore: messages.at(-1)!.id }),
  });
});

router.post("/messages", writeGuard, requireAccount, sendLimiter, async (req, res) => {
  const parsed = SendPortalMessageBody.safeParse(req.body);
  const body = parsed.success ? parsed.data.body.trim() : "";
  if (!parsed.success || !body || body.includes("\0")) {
    res.status(400).json({ error: "Enter a message of up to 2,000 characters." });
    return;
  }
  const { id: senderId, fullName: senderName } = res.locals.account;
  const { clientMessageId } = parsed.data;
  const [message] = await db.insert(portalMessages).values({ senderId, senderName, clientMessageId, body })
    .onConflictDoNothing({ target: [portalMessages.senderId, portalMessages.clientMessageId] })
    .returning(columns);
  if (message) { res.status(201).json(message); return; }

  const [previous] = await db.select({ ...columns, removedAt: portalMessages.removedAt }).from(portalMessages)
    .where(and(eq(portalMessages.senderId, senderId), eq(portalMessages.clientMessageId, clientMessageId)));
  if (!previous || previous.removedAt || previous.body !== body) {
    res.status(409).json({ error: "This message could not be retried." });
    return;
  }
  const { removedAt: _removedAt, ...sent } = previous;
  res.json(sent);
});

router.delete("/manage/messages/:id", writeGuard, requireAccount, async (req, res) => {
  const { role } = res.locals.account;
  if (role !== "superadmin" && role !== "sysadmin") {
    res.status(403).json({ error: "An administrator can remove messages." });
    return;
  }
  const params = RemovePortalMessageParams.safeParse(req.params);
  if (!params.success) { res.status(404).json({ error: "Message not found." }); return; }
  const removed = await db.transaction(async tx => {
    // Keep the request ID so a retry cannot bring back a removed message.
    const [row] = await tx.update(portalMessages).set({ body: "", removedAt: new Date() })
      .where(and(eq(portalMessages.id, params.data.id), isNull(portalMessages.removedAt)))
      .returning({ id: portalMessages.id, senderName: portalMessages.senderName });
    if (row) await audit(res, "portal_message.removed", { type: "portal_message", id: row.id, label: row.senderName }, undefined, tx);
    return row;
  });
  if (!removed) { res.status(404).json({ error: "Message not found." }); return; }
  res.sendStatus(204);
});

export default router;
