import { extname } from "node:path";
import { raw, type RequestHandler, type Response } from "express";
import { matchesRasterSignature } from "./system-preview";

export const MAX_GENERAL_INFO_FILE_BYTES = 10 * 1024 * 1024;
// Handbooks with pictures are larger. Stay under the 32 MB request limit of the hosting.
export const MAX_HR_DOCUMENT_BYTES = 25 * 1024 * 1024;

const mediaTypes: Record<string, string> = {
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".txt": "text/plain",
  ".csv": "text/csv",
};

function isText(bytes: Buffer) {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return !/[^\P{Cc}\t\n\r]/u.test(text);
  } catch {
    return false;
  }
}

export function parseGeneralInfoFile(filename: string, content: unknown, maxBytes = MAX_GENERAL_INFO_FILE_BYTES) {
  const name = filename.trim().normalize("NFC");
  if (!name || /[/\\\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name) ||
    !Buffer.isBuffer(content) || !content.length || content.length > maxBytes) return;

  const contentType = mediaTypes[extname(name).toLowerCase()];
  if (!contentType) return;
  const valid = contentType.startsWith("image/")
    ? matchesRasterSignature(contentType, content)
    : contentType === "application/pdf" ? content.subarray(0, 5).toString("latin1") === "%PDF-" : isText(content);
  if (!valid) return;
  return { name, contentType, size: content.length, content };
}

/** Reads one uploaded file as raw bytes, up to `maxBytes` (whole megabytes). */
export function readFileUpload(maxBytes: number): RequestHandler {
  const parseUpload = raw({ type: "application/octet-stream", limit: maxBytes, inflate: false });
  return (req, res, next) => {
    parseUpload(req, res, (error?: { status?: number }) => {
      if (error?.status === 413) { res.status(413).json({ error: `Choose a file of up to ${maxBytes / 1024 ** 2} MB.` }); return; }
      if (error) { res.status(400).json({ error: "Unable to read the uploaded file." }); return; }
      next();
    });
  };
}

/** Sends a stored file to show in the page, or to save when `download` is set. */
export function sendStoredFile(res: Response, file: { name: string; contentType: string; content: Buffer }, download: boolean) {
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
}
