// Superadmin-uploaded screenshots shown on system cards. Only raster formats are accepted, checked by their
// file signature as well as their declared type, so an upload can never be served as markup or script.
export const MAX_PREVIEW_BYTES = 600 * 1024;

const signatures: Record<string, (bytes: Buffer) => boolean> = {
  "image/png": bytes => bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/jpeg": bytes => bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  "image/webp": bytes => bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP",
};

export const matchesRasterSignature = (type: string, bytes: Buffer) =>
  Object.hasOwn(signatures, type) && signatures[type](bytes);

export function parsePreviewDataUrl(dataUrl: string) {
  const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) return undefined;
  const [, type, base64] = match;
  const bytes = Buffer.from(base64, "base64");
  if (!bytes.length || bytes.length > MAX_PREVIEW_BYTES || !matchesRasterSignature(type, bytes)) return undefined;
  return { type, bytes };
}

// Versioned by upload time, so browsers can cache each image indefinitely and still pick up replacements.
export const systemImageUrl = (systemId: number, updatedAt: Date | null, kind: "preview" | "icon") =>
  updatedAt ? `/api/systems/${systemId}/${kind}?v=${updatedAt.getTime()}` : undefined;

export const previewUrl = (systemId: number, updatedAt: Date | null) => systemImageUrl(systemId, updatedAt, "preview");
export const iconUrl = (systemId: number, updatedAt: Date | null) => systemImageUrl(systemId, updatedAt, "icon");
