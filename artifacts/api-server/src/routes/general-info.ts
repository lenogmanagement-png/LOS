import { Router, raw, type Request, type RequestHandler, type Response } from "express";
import { desc, eq } from "drizzle-orm";
import { db, generalInfoFiles, generalInfoSettings } from "@workspace/db";
import {
  DeleteGeneralInfoFileParams, GetGeneralInfoFileContentParams, GetGeneralInfoFileContentQueryParams,
  RenameGeneralInfoBody, ReplaceGeneralInfoFileParams, UploadGeneralInfoFileQueryParams,
} from "@workspace/api-zod";
import { audit } from "../lib/audit";
import { MAX_GENERAL_INFO_FILE_BYTES, parseGeneralInfoFile } from "../lib/general-info-file";
import { requireAccount, writeGuard } from "../middlewares/auth";

const router = Router();
const settingsId = 1;
const missingFile = { error: "File not found." };
const fileColumns = {
  id: generalInfoFiles.id,
  name: generalInfoFiles.name,
  contentType: generalInfoFiles.contentType,
  size: generalInfoFiles.size,
  updatedAt: generalInfoFiles.updatedAt,
};

const requireManager: RequestHandler = (_req, res, next) => {
  const account: { role: string; roles: string[] | null } = res.locals.account;
  if (account.role !== "superadmin" && !account.roles?.includes("general_info_admin")) {
    res.status(403).json({ error: "General Info Admin access required." });
    return;
  }
  next();
};

const parseUpload = raw({ type: "application/octet-stream", limit: MAX_GENERAL_INFO_FILE_BYTES, inflate: false });
const readUpload: RequestHandler = (req, res, next) => {
  parseUpload(req, res, (error?: { status?: number }) => {
    if (error?.status === 413) { res.status(413).json({ error: "Choose a file of up to 10 MB." }); return; }
    if (error) { res.status(400).json({ error: "Unable to read the uploaded file." }); return; }
    next();
  });
};

const manage = [writeGuard, requireAccount, requireManager];

router.get("/general-info", requireAccount, async (_req, res) => {
  const [[settings], files] = await Promise.all([
    db.select().from(generalInfoSettings).where(eq(generalInfoSettings.id, settingsId)),
    db.select(fileColumns).from(generalInfoFiles).orderBy(desc(generalInfoFiles.updatedAt), desc(generalInfoFiles.id)),
  ]);
  res.set("Cache-Control", "no-store").json({ title: settings?.title ?? "Documents", files });
});

router.put("/manage/general-info", ...manage, async (req, res) => {
  const parsed = RenameGeneralInfoBody.safeParse(req.body);
  const title = parsed.success ? parsed.data.title.trim() : "";
  if (!title) { res.status(400).json({ error: "Enter a box name of up to 120 characters." }); return; }

  await db.transaction(async tx => {
    await tx.insert(generalInfoSettings).values({ id: settingsId, title })
      .onConflictDoUpdate({ target: generalInfoSettings.id, set: { title } });
    await audit(res, "general_info.renamed", { type: "general_info", id: settingsId, label: title }, undefined, tx);
  });
  res.json({ title });
});

router.get("/general-info/files/:id/content", requireAccount, async (req, res) => {
  const params = GetGeneralInfoFileContentParams.safeParse(req.params);
  if (!params.success) { res.status(404).json(missingFile); return; }
  const query = GetGeneralInfoFileContentQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Invalid download option." }); return; }

  const [file] = await db.select().from(generalInfoFiles).where(eq(generalInfoFiles.id, params.data.id));
  if (!file) { res.status(404).json(missingFile); return; }

  const download = query.data.download === "1";
  res.attachment(file.name);
  if (!download) {
    const disposition = String(res.get("Content-Disposition"));
    res.set("Content-Disposition", disposition.replace(/^attachment/, "inline"));
  }
  res.set({
    "Content-Type": !download && file.contentType.startsWith("text/") ? "text/plain; charset=utf-8" : file.contentType,
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'self'",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
  }).send(file.content);
});

async function saveFile(req: Request, res: Response, id?: number) {
  const parsed = UploadGeneralInfoFileQueryParams.safeParse(req.query);
  const values = parsed.success && parseGeneralInfoFile(parsed.data.name, req.body);
  if (!values) {
    res.status(400).json({ error: "Choose a valid PDF, PNG, JPEG, WebP, TXT, or CSV file up to 10 MB." });
    return;
  }

  const file = await db.transaction(async tx => {
    const [row] = id === undefined
      ? await tx.insert(generalInfoFiles).values(values).returning(fileColumns)
      : await tx.update(generalInfoFiles).set({ ...values, updatedAt: new Date() })
        .where(eq(generalInfoFiles.id, id)).returning(fileColumns);
    if (row) {
      await audit(res, id === undefined ? "general_info.file_added" : "general_info.file_replaced",
        { type: "general_info_file", id: row.id, label: row.name }, undefined, tx);
    }
    return row;
  });
  if (!file) { res.status(404).json(missingFile); return; }
  res.status(id === undefined ? 201 : 200).json(file);
}

router.post("/manage/general-info/files", ...manage, readUpload, (req, res) => saveFile(req, res));
router.put("/manage/general-info/files/:id", ...manage, readUpload, async (req, res) => {
  const params = ReplaceGeneralInfoFileParams.safeParse(req.params);
  if (!params.success) { res.status(404).json(missingFile); return; }
  await saveFile(req, res, params.data.id);
});

router.delete("/manage/general-info/files/:id", ...manage, async (req, res) => {
  const params = DeleteGeneralInfoFileParams.safeParse(req.params);
  if (!params.success) { res.status(404).json(missingFile); return; }
  const file = await db.transaction(async tx => {
    const [row] = await tx.delete(generalInfoFiles).where(eq(generalInfoFiles.id, params.data.id)).returning(fileColumns);
    if (row) await audit(res, "general_info.file_removed", { type: "general_info_file", id: row.id, label: row.name }, undefined, tx);
    return row;
  });
  if (!file) { res.status(404).json(missingFile); return; }
  res.sendStatus(204);
});

export default router;
