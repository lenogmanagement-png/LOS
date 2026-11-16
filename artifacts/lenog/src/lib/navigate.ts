// Top-level navigation to another system (never an iframe). Kept separate so browser tests can observe it.
export function navigateTo(url: string) {
  window.location.assign(url);
}
