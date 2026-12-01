const localBase = "https://shortcut.invalid";

export function isExternalShortcutUrl(value: string) {
  if (!/^https?:\/\/[^/]/i.test(value) || /[\\\s\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function isShortcutPagePath(value: string) {
  if (value === "") return true;
  if (!value.startsWith("/") || value.startsWith("//") || /[\\\s\u0000-\u001f\u007f]/.test(value)) return false;
  try {
    const url = new URL(value, localBase);
    // Reject encoded separators and double encoding in the path, including after dot-segment normalization.
    const pathname = decodeURIComponent(url.pathname);
    return url.origin === localBase && !pathname.startsWith("//") &&
      !/[\u0000-\u001f\u007f]/.test(pathname) && !/%(?:2f|5c|25)/i.test(url.pathname);
  } catch {
    return false;
  }
}

export function homepageShortcutLaunchUrl(loginStartUrl: string, pagePath: string) {
  if (!pagePath) return loginStartUrl;
  const url = new URL(loginStartUrl);
  url.searchParams.set("returnTo", pagePath);
  return url.href;
}
