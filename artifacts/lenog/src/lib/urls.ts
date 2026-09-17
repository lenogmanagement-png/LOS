// Must match isHttpsUrl in artifacts/api-server/src/lib/urls.ts
export const isHttpsUrl = (value: string) => {
  try { const url = new URL(value); return url.protocol === "https:" && !url.hash; } catch { return false; }
};
