export type NavigationSystem = { id: number; name: string; launchUrl: string };

// This feature never repairs or rewrites stored URLs. Unsafe legacy entries are
// omitted here, leaving the existing system registry and homepage untouched.
export function safeNavigationSystems(rows: NavigationSystem[]): NavigationSystem[] {
  return rows.filter(row => {
    try {
      const url = new URL(row.launchUrl);
      return Number.isSafeInteger(row.id) && row.id > 0 && url.protocol === "https:" &&
        !url.username && !url.password && !url.hash && !/[\u0000-\u0020\u007f]/.test(row.launchUrl);
    } catch { return false; }
  }).map(({ id, name, launchUrl }) => ({ id, name, launchUrl }));
}
