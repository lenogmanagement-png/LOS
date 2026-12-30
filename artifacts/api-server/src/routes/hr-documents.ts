import { Router, type Request, type RequestHandler, type Response } from "express";
import { desc, eq } from "drizzle-orm";
import { db, hrDocuments } from "@workspace/db";
import {
  DeleteHrDocumentParams, GetHrDocumentContentParams, GetHrDocumentContentQueryParams,
  ReplaceHrDocumentParams, ReplaceHrDocumentQueryParams, UploadHrDocumentQueryParams,
} from "@workspace/api-zod";
import { audit } from "../lib/audit";
import { MAX_HR_DOCUMENT_BYTES, parseGeneralInfoFile, readFileUpload, sendStoredFile } from "../lib/general-info-file";
import { requireAccount, writeGuard } from "../middlewares/auth";

// Employee Handbook, All Memos and Policies: every employee reads, only HR Admins and superadmins change.
const router = Router();
const missingFile = { error: "File not found." };
const invalidFile = { error: "Choose a valid PDF, PNG, JPEG, WebP, TXT, or CSV file up to 25 MB." };
const fileColumns = {
  id: hrDocuments.id,
  section: hrDocuments.section,
  name: hrDocuments.name,
  contentType: hrDocuments.contentType,
  size: hrDocuments.size,
  updatedAt: hrDocuments.updatedAt,
};

const requireManager: RequestHandler = (_req, res, next) => {
  const account: { role: string; roles: string[] | null } = res.locals.account;
  if (account.role !== "superadmin" && !account.roles?.includes("hr_admin")) {
    res.status(403).json({ error: "HR Admin access required." });
    return;
  }
  next();
};
const manage = [writeGuard, requireAccount, requireManager];
const readUpload = readFileUpload(MAX_HR_DOCUMENT_BYTES);

const auditFile = (res: Response, action: string, file: { id: number; name: string; section: string }, tx: Parameters<typeof audit>[4]) =>
  audit(res, action, { type: "hr_document", id: file.id, label: file.name }, { section: file.section }, tx);

router.get("/hr-documents", requireAccount, async (_req, res) => {
  const files = await db.select(fileColumns).from(hrDocuments).orderBy(desc(hrDocuments.updatedAt), desc(hrDocuments.id));
  res.set("Cache-Control", "no-store").json({ files });
});

router.get("/hr-documents/:id/content", requireAccount, async (req, res) => {
  const params = GetHrDocumentContentParams.safeParse(req.params);
  if (!params.success) { res.status(404).json(missingFile); return; }
  const query = GetHrDocumentContentQueryParams.safeParse(req.query);
  if (!query.success) { res.status(400).json({ error: "Invalid download option." }); return; }
  const [file] = await db.select().from(hrDocuments).where(eq(hrDocuments.id, params.data.id));
  if (!file) { res.status(404).json(missingFile); return; }
  sendStoredFile(res, file, query.data.download === "1");
});

router.post("/manage/hr-documents", ...manage, readUpload, async (req: Request, res: Response) => {
  const query = UploadHrDocumentQueryParams.safeParse(req.query);
  const values = query.success && parseGeneralInfoFile(query.data.name, req.body, MAX_HR_DOCUMENT_BYTES);
  if (!query.success || !values) { res.status(400).json(invalidFile); return; }
  const file = await db.transaction(async tx => {
    const [row] = await tx.insert(hrDocuments).values({ ...values, section: query.data.section }).returning(fileColumns);
    await auditFile(res, "hr_document.added", row, tx);
    return row;
  });
  res.status(201).json(file);
});

router.put("/manage/hr-documents/:id", ...manage, readUpload, async (req: Request, res: Response) => {
  const params = ReplaceHrDocumentParams.safeParse(req.params);
  if (!params.success) { res.status(404).json(missingFile); return; }
  const query = ReplaceHrDocumentQueryParams.safeParse(req.query);
  const values = query.success && parseGeneralInfoFile(query.data.name, req.body, MAX_HR_DOCUMENT_BYTES);
  if (!values) { res.status(400).json(invalidFile); return; }
  const file = await db.transaction(async tx => {
    const [row] = await tx.update(hrDocuments).set({ ...values, updatedAt: new Date() })
      .where(eq(hrDocuments.id, params.data.id)).returning(fileColumns);
    if (row) await auditFile(res, "hr_document.replaced", row, tx);
    return row;
  });
  if (!file) { res.status(404).json(missingFile); return; }
  res.json(file);
});

router.delete("/manage/hr-documents/:id", ...manage, async (req, res) => {
  const params = DeleteHrDocumentParams.safeParse(req.params);
  if (!params.success) { res.status(404).json(missingFile); return; }
  const file = await db.transaction(async tx => {
    const [row] = await tx.delete(hrDocuments).where(eq(hrDocuments.id, params.data.id)).returning(fileColumns);
    if (row) await auditFile(res, "hr_document.removed", row, tx);
    return row;
  });
  if (!file) { res.status(404).json(missingFile); return; }
  res.sendStatus(204);
});

export default router;
