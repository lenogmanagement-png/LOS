// Plays every Lenog Portal tutorial lesson start to finish in headless Chromium, the way a learner
// would, and fails if any step cannot be completed. Run it before publishing: a screen change that
// breaks a lesson is caught here, not by a new hire.
//
//   pnpm run test:tutorial-ui        (build the frontend first; `pnpm run build` does)
//
// No database, Clerk or API server: the real app (App.tsx and every page) is bundled with Clerk
// stubbed as signed in, and a tiny fixture server answers the real calls made outside a lesson.
// During a lesson every /api call must be answered by the tutorial's in-browser sandbox. If one ever
// reaches the network (other than tutorial progress and the online heartbeat), the test fails,
// because in production that call would have reached the real server.
//
// Optional environment:
//   CHROMIUM_PATH     Chromium binary (default /repl/tools/bin/chromium, as the other browser tests)
//   SCREENSHOT_DIR    save one PNG per step (and a few extras) into this folder
//   TUTORIAL_ONLY     comma separated lesson ids, to play only those
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright-core";

const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const frontend = path.join(workspace, "artifacts/lenog");
const assets = path.join(frontend, "dist/public/assets");
const cssFile = (await readdir(assets).catch(() => [])).find(name => name.endsWith(".css"));
assert.ok(cssFile, "Build the frontend before running browser tests.");
const css = await readFile(path.join(assets, cssFile));
const mark = await readFile(path.join(frontend, "public/lenog-mark.png")).catch(() => null);
const chromiumPath = process.env.CHROMIUM_PATH || "/repl/tools/bin/chromium";
const shots = process.env.SCREENSHOT_DIR;
if (shots) mkdirSync(shots, { recursive: true });
const only = process.env.TUTORIAL_ONLY?.split(",").map(s => s.trim()).filter(Boolean);

// ─── The real app, with Clerk stubbed as signed in ──────────────────────────
const harness = `
import React from "react";
import { createRoot } from "react-dom/client";
import App from "@/App";
createRoot(document.getElementById("root")).render(<App />);
`;
const stubs = {
  "@clerk/react": `
    export const ClerkProvider = ({ children }) => children;
    export const useAuth = () => ({ isLoaded: true, isSignedIn: true, userId: "tester-1" });
    export const useClerk = () => ({ signOut: async () => {}, addListener: () => () => {} });
    export const useUser = () => ({ isLoaded: true, isSignedIn: true, user: { fullName: "Tutorial Tester", hasImage: false } });
    export const useSignIn = () => ({ isLoaded: true, signIn: null });`,
  "@clerk/react/internal": `export const publishableKeyFromHost = () => "pk_test_stub";`,
};
const bundle = await build({
  stdin: { contents: harness, loader: "tsx", resolveDir: frontend },
  bundle: true, write: false, platform: "browser", format: "iife", jsx: "automatic",
  define: {
    "process.env.NODE_ENV": '"production"',
    "import.meta.env.BASE_URL": '"/"',
    "import.meta.env.DEV": "false",
    "import.meta.env.VITE_CLERK_PUBLISHABLE_KEY": '"pk_test_stub"',
    "import.meta.env.VITE_CLERK_PROXY_URL": "undefined",
  },
  plugins: [{ name: "tutorial-stubs", setup(b) {
    b.onResolve({ filter: /^(@clerk\/react(\/internal)?|@\/.*)$/ }, async args => {
      if (stubs[args.path]) return { path: args.path, namespace: "stub" };
      if (args.path.startsWith("@/")) return b.resolve(path.join(frontend, "src", args.path.slice(2)), { kind: args.kind, resolveDir: frontend });
    });
    b.onLoad({ filter: /.*/, namespace: "stub" }, args => ({ contents: stubs[args.path], loader: "js" }));
  } }],
});

// ─── Stand-in for the real API, used only outside lessons ────────────────────
const ME = { id: "tester-1", email: "tutorial.tester@example.invalid", fullName: "Tutorial Tester", role: "user", roles: ["user"] };
const progress = new Map();
const realGets = {
  "/api/me": ME,
  "/api/account/systems": [],
  "/api/account/homepage-preferences": { tab: "all", pinnedSystemIds: [], systemsView: "detailed" },
  "/api/account/homepage-shortcuts": [],
  "/api/announcements": [],
  "/api/presence": [],
  "/api/account/tms-tasks": { state: "hidden" },
  "/api/calendar/reminders": [],
  "/api/notices": [],
  "/api/navigation/status": { enabled: false },
  "/api/general-info": { title: "Documents", files: [] },
  "/api/messages": { messages: [] },
  "/api/systems": [],
};
const ALLOWED_TUTORIAL_WRITES = [/^\/api\/tutorial\//, /^\/api\/presence\/heartbeat$/, /^\/api\/auth\//, /^\/api\/oidc\//];
const serverLeaks = [];
const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/harness.js") { res.setHeader("Content-Type", "application/javascript"); res.end(bundle.outputFiles[0].text); return; }
  if (url.pathname === "/style.css") { res.setHeader("Content-Type", "text/css"); res.end(css); return; }
  if (url.pathname === "/lenog-mark.png" && mark) { res.setHeader("Content-Type", "image/png"); res.end(mark); return; }
  if (/^\/portal\/[\w-]+\.webp$/.test(url.pathname)) { res.setHeader("Content-Type", "image/webp"); res.end(await readFile(path.join(frontend, "public", url.pathname))); return; }
  if (url.pathname.startsWith("/api/")) {
    const cookie = req.headers.cookie ?? "";
    // The server-side guard's rule: with the tutorial cookie, only these writes may arrive.
    if (req.method !== "GET" && /(^|;\s*)lenog_tutorial=1/.test(cookie) && !ALLOWED_TUTORIAL_WRITES.some(p => p.test(url.pathname))) {
      serverLeaks.push(`${req.method} ${url.pathname}`);
    }
    res.setHeader("Content-Type", "application/json");
    if (url.pathname === "/api/tutorial/progress" && req.method === "GET") {
      res.end(JSON.stringify([...progress.entries()].map(([lessonId, completedAt]) => ({ lessonId, completedAt })))); return;
    }
    if (url.pathname === "/api/tutorial/progress" && req.method === "POST") {
      let raw = ""; for await (const chunk of req) raw += chunk;
      const { lessonId } = JSON.parse(raw);
      const completedAt = new Date().toISOString();
      progress.set(lessonId, completedAt);
      res.end(JSON.stringify({ lessonId, completedAt })); return;
    }
    if (url.pathname === "/api/presence/heartbeat") { res.statusCode = 204; res.end(); return; }
    if (req.method === "GET" && realGets[url.pathname]) { res.end(JSON.stringify(realGets[url.pathname])); return; }
    res.statusCode = 404; res.end(JSON.stringify({ error: `No fixture for ${req.method} ${url.pathname}` })); return;
  }
  res.setHeader("Content-Type", "text/html");
  res.end(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/harness.js"></script></body></html>`);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

// ─── How each step is played. A lesson or step missing here fails the run ───
const card = p => p.getByTestId("tutorial-card");
const next = p => card(p).getByTestId("tutorial-next").click();
const choose = n => p => card(p).getByTestId(`tutorial-choice-${n}`).click();
const nav = href => p => p.locator(`[data-tour="nav:${href}"]`).click();
const menu = item => async p => {
  await p.getByRole("button", { name: "Account menu" }).click();
  await p.getByRole("menuitem", { name: item }).click();
};
const pad = n => String(n).padStart(2, "0");
const thisMonthDay = day => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(day)}`; };

/** Makes a deliberate mistake first and checks the card explains it. */
async function expectRefusal(p, includes) {
  const errors = card(p).getByTestId("tutorial-errors");
  await errors.waitFor({ timeout: 10_000 });
  const text = await errors.innerText();
  assert.ok(text.includes(includes), `Expected the card to explain "${includes}", got: ${text}`);
}

const PLAYS = {
  basics: {
    welcome: next,
    "sign-in": next,
    "read-announcement": p => p.getByRole("button", { name: "Read announcement: Year end: submit your claims by 19 December" }).click(),
    "announcement-question": async p => {
      await choose(0)(p);
      await expectRefusal(p, "first line");
      await shot(p, "basics", "announcement-question-wrong-answer");
      await choose(1)(p);
    },
    "tms-tasks": async p => { await p.keyboard.press("Escape"); await choose(1)(p); },
    "who-is-online": choose(1),
    sidebar: nav("/calendar"),
    "back-home": nav("/app"),
    "account-menu": p => p.getByRole("button", { name: "Account menu" }).click(),
    "account-profile": p => p.getByRole("menuitem", { name: "Account profile" }).click(),
    "profile-question": choose(1),
    "wrap-up": next,
  },
  systems: {
    intro: next,
    count: choose(0),
    "detailed-view": p => p.locator("#simple-systems-view").click(),
    "expand-odos": p => p.locator('[aria-controls="system-900001-details"]').click(),
    "odos-modules": choose(1),
    "open-odos": p => p.getByRole("link", { name: "Open System: ODOS" }).click(),
    "pin-tms": p => p.getByRole("button", { name: "Pin System: Task Management System" }).click(),
    "pinned-tab": p => p.getByRole("tab", { name: "My Pinned Systems" }).click(),
    "all-tab": p => p.getByRole("tab", { name: "All Systems" }).click(),
    "simple-view": p => p.locator("#simple-systems-view").click(),
    shortcut: p => p.getByRole("group", { name: "Homepage shortcuts" }).getByRole("button", { name: /Apply for leave/ }).click(),
    "all-systems-page": nav("/all-systems"),
    "wrap-up": next,
  },
  "request-access": {
    intro: p => p.getByRole("button", { name: "Request Access: HR Management System" }).click(),
    "send-request": async p => {
      await p.locator("#access-reason").fill("please");
      await p.getByRole("button", { name: "Send request" }).click();
      await expectRefusal(p, "three words");
      await shot(p, "request-access", "send-request-wrong-attempt");
      await p.locator("#access-reason").fill("I submit claims for my team");
      await p.getByRole("button", { name: "Send request" }).click();
    },
    pending: choose(1),
    "requests-page": menu("Request access"),
    rejected: choose(1),
    "wrap-up": next,
  },
  calendar: {
    "open-calendar": nav("/calendar"),
    "pick-day": p => p.locator("button[data-day]").filter({ hasText: /^20$/ }).click(),
    "day-question": choose(1),
    "add-reminder": p => p.getByRole("button", { name: "Add reminder" }).click(),
    "save-reminder": async p => {
      await p.locator("#calendar-title").fill("Toolbox talk");
      await p.locator("#calendar-start").fill(thisMonthDay(24));
      await p.getByRole("button", { name: "Save reminder" }).click();
      await expectRefusal(p, "25");
      await shot(p, "calendar", "save-reminder-wrong-date");
      await p.locator("#calendar-start").fill(thisMonthDay(25));
      await p.getByRole("button", { name: "Save reminder" }).click();
    },
    "add-notice": p => p.getByRole("button", { name: "Add notice" }).click(),
    "post-notice": async p => {
      await p.locator("#notice-title").fill("Water cut on Friday");
      await p.locator("#notice-content").fill("The water supply is off from 9 am to 12 pm.");
      await p.getByRole("button", { name: "Post notice" }).click();
    },
    "wrap-up": next,
  },
  message: {
    "open-message": nav("/message"),
    "read-chat": choose(1),
    send: async p => {
      await p.locator("#chat-message").fill("Hello everyone, I am new here.");
      await p.locator('form:has(#chat-message) button[type="submit"]').click();
    },
    "last-system": choose(1),
    "wrap-up": next,
  },
  "general-info": {
    "open-page": nav("/general-info"),
    "open-box": p => p.getByRole("button", { name: /Company documents/ }).click(),
    "view-file": p => p.getByRole("button", { name: "View Office hours and contacts.txt" }).click(),
    "file-question": choose(1),
    "back-to-files": p => p.getByRole("button", { name: "Back to files" }).click(),
    rename: async p => {
      await p.getByRole("button", { name: "Rename box" }).click();
      await p.locator("#general-info-title").fill("Company documents and forms");
      await p.getByRole("button", { name: "Save name" }).click();
    },
    upload: async p => {
      const [chooser] = await Promise.all([p.waitForEvent("filechooser"), p.getByRole("button", { name: "Upload file" }).click()]);
      await chooser.setFiles({ name: "site-map.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 tutorial test") });
    },
    "wrap-up": next,
  },
  account: {
    "open-password": menu("Reset password"),
    "password-rule": async p => {
      const boxes = p.locator('form input[type="password"]');
      for (let i = 0; i < 3; i++) await boxes.nth(i).fill("practice");
      await p.getByRole("button", { name: "Change password" }).click();
    },
    "rule-question": choose(1),
    "devices-question": choose(1),
    "sign-out": choose(1),
    "wrap-up": next,
  },
  announcements: {
    "open-manager": p => p.getByRole("link", { name: "Manage announcements" }).click(),
    new: p => p.getByRole("button", { name: "New announcement" }).click(),
    post: async p => {
      await p.getByPlaceholder("e.g. Hari Raya office hours").fill("Family day");
      await p.getByPlaceholder("One or two lines shown on the card").fill("Saturday 14 March at the city park.");
      await p.getByRole("button", { name: "Post announcement" }).click();
      await expectRefusal(p, "Family day 2027");
      await p.getByPlaceholder("e.g. Hari Raya office hours").fill("Family day 2027");
      await p.getByRole("button", { name: "Post announcement" }).click();
    },
    status: choose(1),
    reorder: p => p.getByRole("button", { name: "Move Family day 2027 later" }).click(),
    "check-home": nav("/app"),
    "wrap-up": next,
  },
};

let shotNo = 0;
async function shot(p, lesson, name) {
  if (!shots) return;
  shotNo++;
  await p.screenshot({ path: path.join(shots, `${lesson}--${pad(shotNo)}-${name}.png`) });
}

const stepTitle = p => card(p).getByTestId("tutorial-step-title").innerText();
const stepCount = p => card(p).getByTestId("tutorial-step-count").innerText();

// ─── Run ─────────────────────────────────────────────────────────────────────
let browser;
try {
  browser = await chromium.launch({ executablePath: chromiumPath, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
} catch (error) {
  server.close();
  throw new Error(`Could not start Chromium at ${chromiumPath}. Set CHROMIUM_PATH to a Chromium or Chrome binary.\n${error.message}`);
}
const leaks = [];
let inLesson = false;
const PASSTHROUGH = [/^\/api\/tutorial\//, /^\/api\/presence\/heartbeat$/, /^\/api\/__clerk(\/|$)/];
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: shots ? 2 : 1 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  page.on("request", request => {
    const url = new URL(request.url());
    if (!inLesson || !url.pathname.startsWith("/api/") || PASSTHROUGH.some(p => p.test(url.pathname))) return;
    leaks.push(`${request.method()} ${url.pathname}`);
  });

  await page.goto(`${base}/app`);
  await page.getByTestId("tutorial-welcome").waitFor({ timeout: 20_000 });
  await page.getByRole("heading", { name: "Your systems" }).waitFor();
  await shot(page, "start", "welcome-card");
  console.log("Passed: first sign-in card shows for someone with no finished lessons");

  // The start button opens the lesson picker.
  await page.getByRole("button", { name: "Open the Lenog Portal tutorial" }).click();
  await page.getByTestId("tutorial-picker").waitFor();
  await shot(page, "start", "lesson-picker");
  await page.keyboard.press("Escape");

  const lessonIds = Object.keys(PLAYS).filter(id => !only || only.includes(id));
  for (const lessonId of lessonIds) {
    shotNo = 0;
    await page.getByRole("button", { name: "Open the Lenog Portal tutorial" }).click();
    await page.getByTestId(`start-${lessonId}`).click();
    inLesson = true;
    await card(page).waitFor({ timeout: 15_000 });
    const plays = PLAYS[lessonId];
    const seen = [];
    for (;;) {
      if (await card(page).getByTestId("tutorial-finished").isVisible()) break;
      const title = await stepTitle(page);
      const count = await stepCount(page);
      // Steps are played by position: the play list must follow the lesson's order.
      const index = Number(count.match(/(\d+)/)[1]) - 1;
      const id = Object.keys(plays)[index];
      assert.ok(id, `${lessonId}: no play for step ${index + 1} (${title}). Add one to PLAYS.`);
      seen.push(id);
      await shot(page, lessonId, id);
      await plays[id](page);
      // The step must pass: the count moves on, or the lesson finishes.
      await page.waitForFunction(
        ([before]) => {
          const finished = document.querySelector('[data-testid="tutorial-finished"]');
          const now = document.querySelector('[data-testid="tutorial-step-count"]')?.textContent;
          return !!finished || (now && now !== before);
        },
        [count],
        { timeout: 15_000 },
      ).catch(async () => {
        await shot(page, lessonId, `${id}-STUCK`);
        const errors = await card(page).getByTestId("tutorial-errors").innerText().catch(() => "");
        throw new Error(`${lessonId}: step "${id}" (${title}) did not pass. ${errors}`);
      });
    }
    assert.deepEqual(seen, Object.keys(plays), `${lessonId}: the lesson's steps and the play list differ`);
    await shot(page, lessonId, "finished");
    const sandbox = await page.evaluate(() => window.__lenogTutorialSandbox);
    assert.deepEqual(sandbox.unknown, [], `${lessonId}: screens called endpoints the sandbox has no data for: ${sandbox.unknown.join(", ")}`);
    // Leaving the lesson reloads real data straight away, so stop watching just before.
    inLesson = false;
    await card(page).getByTestId("tutorial-back-to-work").click();
    await card(page).waitFor({ state: "detached", timeout: 10_000 });
    const cookies = await context.cookies();
    assert.ok(!cookies.some(c => c.name === "lenog_tutorial"), "The tutorial cookie must be cleared when a lesson ends");
    for (let n = 0; n < 50 && !progress.has(lessonId); n++) await new Promise(r => setTimeout(r, 100));
    assert.ok(progress.has(lessonId), `${lessonId}: completion was not saved`);
    console.log(`Passed lesson: ${lessonId} (${seen.length} steps, completion saved, nothing left the browser)`);
  }

  // Finishing a lesson hides the first sign-in card everywhere.
  await page.goto(`${base}/app`);
  await page.getByRole("button", { name: "Open the Lenog Portal tutorial" }).waitFor();
  await page.waitForTimeout(800);
  assert.equal(await page.getByTestId("tutorial-welcome").count(), 0, "The first sign-in card must not show after a finished lesson");
  console.log("Passed: first sign-in card hidden after a finished lesson");

  // A reload during a lesson restarts it from step 1 with fresh dummy data.
  await page.getByRole("button", { name: "Open the Lenog Portal tutorial" }).click();
  await shot(page, "end", "picker-with-completed-lessons");
  await page.getByTestId("start-message").click();
  inLesson = true;
  await nav("/message")(page);
  await page.waitForFunction(() => document.querySelector('[data-testid="tutorial-step-count"]')?.textContent?.startsWith("Step 2"));
  // While the page reloads, the app reads who is signed in from the real server before the lesson
  // restarts; those reads are expected. Writes are still watched by the fixture server.
  inLesson = false;
  await page.reload();
  await card(page).getByText("The page was reloaded").waitFor({ timeout: 15_000 });
  inLesson = true;
  assert.match(await stepCount(page), /^Step 1 of/);
  await card(page).getByTestId("tutorial-exit").click();
  inLesson = false;
  await card(page).getByTestId("tutorial-exit-confirm").click();
  await card(page).waitFor({ state: "detached" });
  console.log("Passed: a reload restarts the lesson from step 1; Exit tutorial ends it");

  // Phone width: the button and the card fit.
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: shots ? 3 : 1, isMobile: true, hasTouch: true });
  const phonePage = await phone.newPage();
  await phonePage.goto(`${base}/app`);
  await phonePage.getByRole("button", { name: "Open the Lenog Portal tutorial" }).click();
  await phonePage.getByTestId("start-basics").click();
  await card(phonePage).waitFor();
  await next(phonePage);
  await next(phonePage);
  await phonePage.waitForTimeout(500);
  const width = await phonePage.evaluate(() => document.querySelector('[data-testid="tutorial-card"]').getBoundingClientRect().width);
  assert.ok(width <= 390, `The step card must fit a phone screen, got ${width}px`);
  if (shots) await phonePage.screenshot({ path: path.join(shots, "phone--basics-step-3.png") });
  await phone.close();
  console.log("Passed: the step card fits a phone screen");

  assert.deepEqual(leaks, [], `Requests reached the network during a lesson: ${leaks.join(", ")}`);
  assert.deepEqual(serverLeaks, [], `Writes with the tutorial cookie reached the server: ${serverLeaks.join(", ")}`);
  assert.deepEqual(pageErrors, [], `Page errors: ${pageErrors.join(" | ")}`);
  console.log(`Passed: ${lessonIds.length} lessons, no request left the browser during a lesson`);
} finally {
  await browser.close();
  server.close();
}
