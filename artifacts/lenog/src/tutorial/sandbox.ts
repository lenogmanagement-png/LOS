/**
 * The tutorial's fake server.
 *
 * While a lesson runs, every request the portal makes to `/api/...` is
 * answered here, in the browser, from the dummy portal in `fixtures.ts`.
 * Nothing reaches the real API except the calls in PASSTHROUGH: Clerk's own
 * sign-in proxy, the online heartbeat, and the learner's tutorial progress.
 * Writes change the in-memory copy only, so the real screens behave as if the
 * save worked, and the whole copy is thrown away when the lesson ends.
 *
 * Four layers keep real records and real systems safe; each alone is enough
 * for its part:
 *   1. `fetch`, `XMLHttpRequest` and `sendBeacon` are replaced, so requests
 *      are answered locally instead of being sent.
 *   2. The `lenog_tutorial` cookie (`mode.ts`) is set for the whole lesson. Cookies ride on
 *      every request the browser makes, however a screen makes it.
 *   3. The server refuses any write that carries that cookie
 *      (api-server `middlewares/tutorial.ts`).
 *   4. Links and launches that would leave the portal (Open System, TMS
 *      tasks, shortcuts, file downloads) are stopped in the browser, so a
 *      lesson never signs anyone in to another system (`lib/navigate.ts` and
 *      the click guard below).
 */
import { registerPortalFixtures } from "./fixtures";
import { blockNavigation } from "./mode";
import { Routes, type SandboxContext, type SandboxResponse } from "./sandbox-kit";
import type { SandboxRequest } from "./types";

/** Calls that still go to the real server during a lesson. None of them touches a business record. */
const PASSTHROUGH: { method: string; path: RegExp }[] = [
  { method: "*", path: /^\/api\/__clerk(\/|$)/ },
  { method: "POST", path: /^\/api\/presence\/heartbeat$/ },
  { method: "GET", path: /^\/api\/tutorial\// },
  { method: "POST", path: /^\/api\/tutorial\// },
];

type Json = Record<string, unknown>;

export type { SandboxResponse };

export interface SandboxHooks {
  /** Return a refusal to make the fake server answer with that error instead. */
  before?: (req: SandboxRequest) => SandboxResponse | null;
  after?: (req: SandboxRequest, res: SandboxResponse) => void;
}

/** What the sandbox saw. Read by the automated lesson test through `window`. */
export interface SandboxLog {
  handled: string[];
  unknown: string[];
  blocked: string[];
  passedThrough: string[];
}

let routes: Routes | null = null;
let hooks: SandboxHooks = {};
let originalFetch: typeof window.fetch | null = null;
let originalXhrOpen: typeof XMLHttpRequest.prototype.open | null = null;
let originalXhrSend: typeof XMLHttpRequest.prototype.send | null = null;
let originalBeacon: typeof navigator.sendBeacon | null = null;
export const sandboxLog: SandboxLog = { handled: [], unknown: [], blocked: [], passedThrough: [] };

export function isSandboxInstalled(): boolean {
  return routes !== null;
}

function isApi(url: URL): boolean {
  return url.origin === window.location.origin && url.pathname.startsWith("/api/");
}

function parseBody(raw: unknown): Json | null {
  if (raw == null) return null;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? (parsed as Json) : { value: parsed };
    } catch {
      return { raw };
    }
  }
  // File uploads: record that something was sent and its size, never its content.
  if (raw instanceof Blob) return { nonJsonBody: true, size: raw.size };
  return { nonJsonBody: true };
}

function toResponse(res: SandboxResponse): Response {
  if (res.status === 204) return new Response(null, { status: 204 });
  if (res.contentType) return new Response(String(res.body), { status: res.status, headers: { "Content-Type": res.contentType } });
  return new Response(JSON.stringify(res.body), { status: res.status, headers: { "Content-Type": "application/json" } });
}

async function answer(method: string, url: URL, rawBody: unknown): Promise<Response> {
  const req: SandboxRequest = {
    method,
    path: url.pathname.replace(/\/+$/, ""),
    query: url.searchParams,
    body: parseBody(rawBody),
  };
  const label = `${method} ${req.path}`;
  // A short pause so loading states show, as they do against the real API.
  await new Promise(resolve => setTimeout(resolve, 120));
  const refusal = hooks.before?.(req) ?? null;
  if (refusal) {
    sandboxLog.blocked.push(label);
    return toResponse(refusal);
  }
  const handled = routes?.handle(req) ?? null;
  const res: SandboxResponse = handled ?? (method === "GET"
    ? { status: 404, body: { error: "This screen does not have tutorial data yet." } }
    : { status: 403, body: { error: "Tutorial mode: this action is not part of the lesson, so nothing happened." } });
  (handled ? sandboxLog.handled : sandboxLog.unknown).push(label);
  hooks.after?.(req, res);
  return toResponse(res);
}

// ─── Leaving the portal ─────────────────────────────────────────────────────

/**
 * Stops every link that would leave the portal (another system, a TMS task)
 * or fetch a real file (General info downloads). Runs in the capture phase,
 * before any screen sees the click.
 */
function guardClick(event: MouseEvent) {
  const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!anchor || anchor.closest("[data-tutorial-ui]")) return;
  const url = new URL(anchor.href, window.location.href);
  if (url.origin === window.location.origin && !url.pathname.startsWith("/api/")) return;
  event.preventDefault();
  event.stopPropagation();
  blockNavigation(url.href);
}

// ─── Installing over the browser's own network calls ────────────────────────

export function installSandbox(ctx: SandboxContext, nextHooks: SandboxHooks): void {
  routes = new Routes();
  registerPortalFixtures(routes, ctx);
  hooks = nextHooks;
  sandboxLog.handled = [];
  sandboxLog.unknown = [];
  sandboxLog.blocked = [];
  sandboxLog.passedThrough = [];
  (window as unknown as { __lenogTutorialSandbox?: SandboxLog }).__lenogTutorialSandbox = sandboxLog;
  if (originalFetch) return;

  document.addEventListener("click", guardClick, true);
  document.addEventListener("auxclick", guardClick, true);

  originalFetch = window.fetch;
  const passthroughFetch = originalFetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = input instanceof Request ? input : null;
    const url = new URL(request ? request.url : String(input), window.location.href);
    if (!routes || !isApi(url)) return passthroughFetch(input, init);
    const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
    const path = url.pathname.replace(/\/+$/, "");
    if (PASSTHROUGH.some(p => (p.method === "*" || p.method === method) && p.path.test(path))) {
      sandboxLog.passedThrough.push(`${method} ${path}`);
      return passthroughFetch(input, init);
    }
    const body = init?.body ?? (request && method !== "GET" ? await request.clone().text() : null);
    return answer(method, url, body);
  };

  // Nothing in the portal uses XHR or beacons for /api today. If a screen ever
  // does, the request fails here instead of reaching the real server.
  originalXhrOpen = XMLHttpRequest.prototype.open;
  originalXhrSend = XMLHttpRequest.prototype.send;
  const open = originalXhrOpen;
  const send = originalXhrSend;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    (this as unknown as { __tutorialUrl?: URL }).__tutorialUrl = new URL(String(url), window.location.href);
    return (open as (...a: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const url = (this as unknown as { __tutorialUrl?: URL }).__tutorialUrl;
    if (routes && url && isApi(url) && !url.pathname.startsWith("/api/__clerk")) {
      sandboxLog.blocked.push(`XHR ${url.pathname}`);
      setTimeout(() => this.dispatchEvent(new ProgressEvent("error")), 0);
      return;
    }
    return send.call(this, body);
  };
  if (navigator.sendBeacon) {
    originalBeacon = navigator.sendBeacon.bind(navigator);
    const beacon = originalBeacon;
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => {
      if (routes && isApi(new URL(String(url), window.location.href))) {
        sandboxLog.blocked.push(`beacon ${String(url)}`);
        return false;
      }
      return beacon(url, data);
    };
  }
}

export function uninstallSandbox(): void {
  routes = null;
  hooks = {};
  document.removeEventListener("click", guardClick, true);
  document.removeEventListener("auxclick", guardClick, true);
  if (originalFetch) window.fetch = originalFetch;
  if (originalXhrOpen) XMLHttpRequest.prototype.open = originalXhrOpen;
  if (originalXhrSend) XMLHttpRequest.prototype.send = originalXhrSend;
  if (originalBeacon) navigator.sendBeacon = originalBeacon;
  originalFetch = null;
  originalXhrOpen = null;
  originalXhrSend = null;
  originalBeacon = null;
}
