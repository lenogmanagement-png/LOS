const MAX_WIDTH = 1600;
const MAX_HEIGHT = 1000;
// The server accepts up to 600 KB of image data, which is about 800 KB once base64-encoded.
const MAX_DATA_URL_LENGTH = 790_000;

// Shrinks a screenshot in the browser and re-encodes it as WebP (JPEG where WebP isn't supported) for upload.
export async function toPreviewDataUrl(file: File, iconSize?: number): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Choose a PNG, JPEG or WebP image.");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("This image couldn't be read. Try another file.");
  }
  const scale = Math.min(1, (iconSize ?? MAX_WIDTH) / bitmap.width, (iconSize ?? MAX_HEIGHT) / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser couldn't process this image.");
  if (!iconSize) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  for (const quality of [0.85, 0.7, 0.5]) {
    let dataUrl = canvas.toDataURL("image/webp", quality);
    if (!dataUrl.startsWith("data:image/webp") && !iconSize) dataUrl = canvas.toDataURL("image/jpeg", quality);
    if (dataUrl.length <= MAX_DATA_URL_LENGTH) return dataUrl;
  }
  throw new Error("This image is too detailed to upload. Try a smaller image.");
}
