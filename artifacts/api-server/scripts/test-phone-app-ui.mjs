// Checks Lenog Portal as a phone app: the browser accepts it for installing, staff on a phone are shown how,
// and without internet they get the offline page while nothing else is ever kept on the phone.
//
//   pnpm run test:phone-app-ui        (build the frontend first; `pnpm run build` does)
//
// The real app, icons, manifest and service worker run in headless Chromium, with Clerk stubbed as signed in
// and fixture answers for the API. SCREENSHOT_DIR saves pictures of the main screens.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const frontend = path.join(workspace, "artifacts/lenog");
const dist = path.join(frontend, "dist/public");
const cssFile = (await readdir(path.join(dist, "assets")).catch(() => [])).find(name => name.endsWith(".css"));
assert.ok(cssFile, "Build the frontend before running browser tests.");
const shots = process.env.SCREENSHOT_DIR;

const stubs = {
  "@clerk/react": `
    export const ClerkProvider = ({ children }) => children;
    export const useAuth = () => ({ isLoaded: true, isSignedIn: true, userId: "tester-1" });
    export const useClerk = () => ({ signOut: async () => {}, addListener: () => () => {} });
    export const useUser = () => ({ isLoaded: true, isSignedIn: true, user: { fullName: "Phone Tester", hasImage: false } });
    export const useSignIn = () => ({ isLoaded: true, signIn: null });`,
  "@clerk/react/internal": `export const publishableKeyFromHost = () => "pk_test_stub";`,
};
const bundle = await build({
  stdin: { contents: `
    import React from "react";
    import { createRoot } from "react-dom/client";
    import App from "@/App";
    import { startPhoneApp } from "@/lib/phone-app";
    startPhoneApp();
    createRoot(document.getElementById("root")).render(<App />);`, loader: "tsx", resolveDir: frontend },
  bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
  define: {
    "process.env.NODE_ENV": '"production"',
    "import.meta.env.BASE_URL": '"/"',
    "import.meta.env.DEV": "false",
    "import.meta.env.PROD": "true",
    "import.meta.env.VITE_CLERK_PUBLISHABLE_KEY": '"pk_test_stub"',
    "import.meta.env.VITE_CLERK_PROXY_URL": "undefined",
  },
  plugins: [{ name: "phone-app-stubs", setup(b) {
    b.onResolve({ filter: /^(@clerk\/react(\/internal)?|@\/.*)$/ }, async args => {
      if (stubs[args.path]) return { path: args.path, namespace: "stub" };
      if (args.path.startsWith("@/")) return b.resolve(path.join(frontend, "src", args.path.slice(2)), { kind: args.kind, resolveDir: frontend });
    });
    b.onLoad({ filter: /.*/, namespace: "stub" }, args => ({ contents: stubs[args.path], loader: "js" }));
  } }],
});

const answers = {
  "/api/me": { id: "tester-1", email: "phone.tester@example.invalid", fullName: "Phone Tester", role: "superadmin", roles: ["superadmin"] },
  "/api/account/systems": ["HRMS", "TMS", "FMS", "CRMS"].map((name, i) => ({ id: i + 1, name, description: "", details: "", modules: [], hasAccess: true, launchUrl: `/target/${i + 1}` })),
  "/api/account/homepage-preferences": { tab: "all", pinnedSystemIds: [], systemsView: "simple" },
  "/api/account/tms-tasks": { state: "hidden" },
  "/api/navigation/status": { enabled: false },
  "/api/general-info": { title: "Documents", files: [] },
  "/api/messages": { messages: [] },
  "/api/tutorial/progress": [{ lessonId: "basics", completedAt: "2026-01-01T00:00:00Z" }],
};
const types = { ".png": "image/png", ".ico": "image/x-icon", ".webp": "image/webp", ".js": "application/javascript", ".html": "text/html", ".webmanifest": "application/manifest+json", ".css": "text/css" };
// The real page head (manifest link, icons, viewport), with the test bundle in place of the built script.
const page = (await readFile(path.join(dist, "index.html"), "utf8"))
  .replace(/<script type="module"[^>]*><\/script>/, "").replace(/<link[^>]*fonts\.g[^>]*>/g, "")
  .replace("</body>", '<script src="/harness.js"></script></body>');
const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  const send = (type, body) => { res.setHeader("Content-Type", type); res.end(body); };
  if (pathname === "/harness.js") return send("application/javascript", bundle.outputFiles[0].text);
  // Stands for sign-in between systems: an /api page that sends the browser on to another address.
  if (pathname === "/api/oidc/authorize") { res.writeHead(302, { Location: "/handed-over" }); return res.end(); }
  if (pathname === "/handed-over") return send("text/html", "<h1>Handed over</h1>");
  if (pathname.startsWith("/api/")) return send("application/json", JSON.stringify(answers[pathname] ?? []));
  const file = await readFile(path.join(dist, pathname)).catch(() => null);
  if (file) return send(types[path.extname(pathname)] ?? "application/octet-stream", file);
  send("text/html", page);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };

async function scenario(name, options, run) {
  const profile = await mkdtemp(path.join(tmpdir(), "los-phone-app-"));
  // A normal profile, because private windows can't install apps.
  const context = await chromium.launchPersistentContext(profile, {
    executablePath: process.env.CHROMIUM_PATH || "/repl/tools/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"], ...options,
  });
  try {
    const tab = context.pages()[0] ?? await context.newPage();
    tab.setDefaultTimeout(10_000);
    // Chromium really offers to install the portal here. An iPhone never does, and the Android scenario makes its own offer.
    await context.addInitScript(() => window.addEventListener("beforeinstallprompt", event => { if (event.isTrusted) event.stopImmediatePropagation(); }, true));
    const errors = [];
    tab.on("pageerror", error => errors.push(error.message));
    await run(tab, context);
    assert.deepEqual(errors, [], `${name}: page errors`);
    console.log(`Passed phone app scenario: ${name}`);
  } finally {
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
}
const shot = async (tab, name) => { if (shots) await tab.screenshot({ path: path.join(shots, `${name}.png`) }); };
const card = tab => tab.getByRole("region", { name: "Use Lenog Portal as an app" });
const homeReady = tab => tab.getByRole("heading", { name: "What you need to know in your first weeks" }).waitFor();
const noSidewaysScroll = async tab => assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "The page scrolls sideways");

try {
  await scenario("installable", { ...phone, userAgent: ANDROID }, async (tab, context) => {
    await tab.goto(`${origin}/app`);
    const cdp = await context.newCDPSession(tab);
    const { errors, data } = await cdp.send("Page.getAppManifest");
    assert.deepEqual(errors, []);
    const manifest = JSON.parse(data);
    assert.equal(manifest.display, "standalone");
    for (const icon of manifest.icons) {
      const png = await readFile(path.join(dist, icon.src));
      assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, icon.sizes, icon.src);
    }
    const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
    assert.deepEqual(installabilityErrors.map(error => error.errorId), []);
  });

  await scenario("iphone", { ...phone, userAgent: IPHONE }, async tab => {
    await tab.goto(`${origin}/app`);
    await homeReady(tab);
    await noSidewaysScroll(tab);
    await card(tab).scrollIntoViewIfNeeded();
    await shot(tab, "iphone-home-card");
    await card(tab).getByRole("link", { name: "Show me how" }).click();
    await tab.getByRole("heading", { name: "Lenog Portal on your phone" }).waitFor();
    assert.deepEqual(await tab.getByRole("heading", { level: 2 }).allTextContents().then(all => all.filter(text => /iPhone|Android/.test(text))), ["iPhone and iPad", "Android"]);
    await noSidewaysScroll(tab);
    await tab.waitForTimeout(600);
    await shot(tab, "iphone-steps");
    await tab.getByRole("link", { name: "Go to Lenog Portal" }).click();
    await card(tab).getByRole("button", { name: "Close" }).click();
    await tab.reload();
    await homeReady(tab);
    assert.equal(await card(tab).count(), 0, "A closed card came back");
  });

  await scenario("android", { ...phone, userAgent: ANDROID }, async tab => {
    await tab.goto(`${origin}/app`);
    await homeReady(tab);
    await tab.evaluate(() => {
      const offer = new Event("beforeinstallprompt", { cancelable: true });
      offer.prompt = async () => { window.promptShown = (window.promptShown ?? 0) + 1; };
      window.dispatchEvent(offer);
    });
    await card(tab).getByRole("button", { name: "Install" }).click();
    assert.equal(await tab.evaluate(() => window.promptShown), 1);
    // The offer is used up, so the card falls back to the written steps.
    await card(tab).getByRole("link", { name: "Show me how" }).click();
    await tab.getByRole("heading", { name: "Android" }).waitFor();
    assert.equal((await tab.getByRole("heading", { level: 2 }).allTextContents()).filter(text => /iPhone|Android/.test(text))[0], "Android");
  });

  await scenario("staff", { ...phone, userAgent: IPHONE }, async tab => {
    await tab.route("**/api/me", route => route.fulfill({ json: { ...answers["/api/me"], role: "user", roles: ["user"] } }));
    await tab.goto(`${origin}/app`);
    await homeReady(tab);
    assert.equal(await card(tab).count(), 0, "Staff are invited before the phone test");
    await tab.locator('[data-tour="account-menu"]:visible').click();
    await tab.getByRole("menuitem", { name: "Get the phone app" }).waitFor();
  });

  await scenario("laptop", { viewport: { width: 1440, height: 900 } }, async tab => {
    await tab.goto(`${origin}/app`);
    await homeReady(tab);
    assert.equal(await card(tab).count(), 0, "The phone card shows on a laptop");
    await tab.locator('[data-tour="account-menu"]:visible').click();
    await tab.getByRole("menuitem", { name: "Get the phone app" }).click();
    await tab.getByRole("heading", { name: "Lenog Portal on your phone" }).waitFor();
    await tab.waitForTimeout(600);
    await shot(tab, "laptop-steps");
  });

  await scenario("installed", { ...phone, userAgent: IPHONE }, async tab => {
    await tab.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
    await tab.goto(`${origin}/app`);
    await homeReady(tab);
    assert.equal(await card(tab).count(), 0, "The card shows inside the app");
    await tab.locator('[data-tour="account-menu"]:visible').click();
    await tab.getByRole("menuitem", { name: "Log out" }).waitFor();
    assert.equal(await tab.getByRole("menuitem", { name: "Get the phone app" }).count(), 0);
    await tab.goto(`${origin}/phone-app`);
    await tab.getByText("You are already using the app on this device.").waitFor();
  });

  await scenario("offline", { ...phone, userAgent: ANDROID }, async (tab, context) => {
    await tab.goto(`${origin}/app`);
    await homeReady(tab);
    await tab.evaluate(() => navigator.serviceWorker.ready);
    await tab.reload();
    await homeReady(tab);
    assert.ok(await tab.evaluate(() => !!navigator.serviceWorker.controller), "The offline page is not in charge of the portal");
    await tab.goto(`${origin}/api/oidc/authorize`);
    assert.equal(new URL(tab.url()).pathname, "/handed-over", "Sign-in between systems must pass straight through");
    await tab.goto(`${origin}/calendar`);
    const kept = await tab.evaluate(async () => (await Promise.all((await caches.keys()).map(async name => (await (await caches.open(name)).keys()).map(request => new URL(request.url).pathname)))).flat());
    assert.deepEqual(kept, ["/offline.html"], "Something other than the offline page was kept on the phone");

    await context.setOffline(true);
    assert.equal(await tab.evaluate(() => fetch("/api/me").then(() => "answered", () => "failed")), "failed", "Data calls must not be answered offline");
    await tab.goto(`${origin}/app`);
    await tab.getByRole("heading", { name: "You are offline" }).waitFor();
    await shot(tab, "offline");
    await context.setOffline(false);
    await tab.getByRole("button", { name: "Try again" }).click().catch(() => {}); // It may already be reloading by itself.
    await homeReady(tab);
  });
} finally {
  await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
}
