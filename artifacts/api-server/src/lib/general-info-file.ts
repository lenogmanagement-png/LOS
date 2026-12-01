import { extname } from "node:path";
import { matchesRasterSignature } from "./system-preview";

export const MAX_GENERAL_INFO_FILE_BYTES = 10 * 1024 * 1024;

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

export function parseGeneralInfoFile(filename: string, content: unknown) {
  const name = filename.trim().normalize("NFC");
  if (!name || /[/\\\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(name) ||
    !Buffer.isBuffer(content) || !content.length || content.length > MAX_GENERAL_INFO_FILE_BYTES) return;

  const contentType = mediaTypes[extname(name).toLowerCase()];
  if (!contentType) return;
  const valid = contentType.startsWith("image/")
    ? matchesRasterSignature(contentType, content)
    : contentType === "application/pdf" ? content.subarray(0, 5).toString("latin1") === "%PDF-" : isText(content);
  if (!valid) return;
  return { name, contentType, size: content.length, content };
}
