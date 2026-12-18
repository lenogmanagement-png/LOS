import type { Response } from "express";
import { db, auditLog } from "@workspace/db";
import { logger } from "./logger";

type Actor = { id: string; fullName: string; email: string };
export type AuditTarget = { type: string; id?: string | number; label: string };

// Records who changed what, for Superadmin Portal → Activity log.
// Never put passwords, client secrets, hashes, tokens or image data in `details`.
export async function writeAudit(entry: { actor?: Actor; actorName?: string; action: string; target?: AuditTarget; details?: Record<string, unknown> }, transaction?: Pick<typeof db, "insert">) {
  const save = async () => {
    await (transaction ?? db).insert(auditLog).values({
      actorId: entry.actor?.id ?? null,
      actorName: entry.actor?.fullName ?? entry.actorName ?? "Lenog setup",
      actorEmail: entry.actor?.email ?? null,
      action: entry.action,
      targetType: entry.target?.type ?? null,
      targetId: entry.target?.id === undefined ? null : String(entry.target.id),
      targetLabel: entry.target?.label ?? null,
      details: entry.details ?? {},
    });
  };
  // Transactional callers roll back the change if its audit entry cannot be saved.
  if (transaction) { await save(); return; }
  try { await save(); } catch (error: any) {
    // The change itself has already been made, so a failed log write is reported instead of failing the request.
    logger.error({ action: entry.action, errorType: error?.name }, "Audit log write failed");
  }
}

// Records an action by the signed-in account that made the request.
export const audit = (res: Response, action: string, target?: AuditTarget, details?: Record<string, unknown>, transaction?: Pick<typeof db, "insert">) =>
  writeAudit({ actor: res.locals.account, action, target, details }, transaction);
