// Browsers are sent to these addresses, so only real https URLs without fragments are allowed.
export const isHttpsUrl = (value: string) => {
  try { const url = new URL(value); return url.protocol === "https:" && !url.hash; } catch { return false; }
};
