// Checks the HR section in the real app: every employee can open the Employee Handbook, memos and policies from the
// home page, and an HR Admin can upload several files at once, replace one and remove one.
//
//   pnpm run test:hr-ui        (build the frontend first; `pnpm run build` does)
//
// Clerk is stubbed as signed in and the API is a small stand-in; test-announcer.ts checks the real routes.
// SCREENSHOT_DIR saves pictures of the main screens.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readdir, readFile } from "node:fs/promises";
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
    export const useUser = () => ({ isLoaded: true, isSignedIn: true, user: { fullName: "HR Tester", hasImage: false } });
    export const useSignIn = () => ({ isLoaded: true, signIn: null });`,
  "@clerk/react/internal": `export const publishableKeyFromHost = () => "pk_test_stub";`,
};
const bundle = await build({
  stdin: { contents: `
    import React from "react";
    import { createRoot } from "react-dom/client";
    import App from "@/App";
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
  plugins: [{ name: "hr-stubs", setup(b) {
    b.onResolve({ filter: /^(@clerk\/react(\/internal)?|@\/.*)$/ }, async args => {
      if (stubs[args.path]) return { path: args.path, namespace: "stub" };
      if (args.path.startsWith("@/")) return b.resolve(path.join(frontend, "src", args.path.slice(2)), { kind: args.kind, resolveDir: frontend });
    });
    b.onLoad({ filter: /.*/, namespace: "stub" }, args => ({ contents: stubs[args.path], loader: "js" }));
  } }],
});

let files = [];
let nextId = 1;
let me;
const add = (section, name, size, daysAgo = 0) => {
  const file = { id: nextId++, section, name, contentType: name.endsWith(".pdf") ? "application/pdf" : "text/plain", size, updatedAt: new Date(Date.now() - daysAgo * 86_400_000).toISOString() };
  files.unshift(file);
  return file;
};
const answers = {
  "/api/account/systems": ["HRMS", "TMS", "FMS", "CRMS"].map((name, i) => ({ id: i + 1, name, description: "", details: "", modules: [], hasAccess: true, launchUrl: `/target/${i + 1}` })),
  "/api/account/homepage-preferences": { tab: "all", pinnedSystemIds: [], systemsView: "simple" },
  "/api/account/tms-tasks": { state: "hidden" },
  "/api/navigation/status": { enabled: false },
  "/api/general-info": { title: "Documents", files: [] },
  "/api/messages": { messages: [] },
  "/api/tutorial/progress": [{ lessonId: "basics", completedAt: "2026-01-01T00:00:00Z" }],
};
const types = { ".png": "image/png", ".ico": "image/x-icon", ".webp": "image/webp", ".js": "application/javascript", ".html": "text/html", ".css": "text/css" };
const page = (await readFile(path.join(dist, "index.html"), "utf8"))
  .replace(/<script type="module"[^>]*><\/script>/, "").replace(/<link[^>]*fonts\.g[^>]*>/g, "")
  .replace("</body>", '<script src="/harness.js"></script></body>');
const writes = [];
const server = createServer(async (req, res) => {
  const { pathname, searchParams } = new URL(req.url, "http://localhost");
  const send = (type, body, status = 200) => { res.statusCode = status; res.setHeader("Content-Type", type); res.end(body); };
  const json = (body, status) => send("application/json", JSON.stringify(body), status);
  if (pathname === "/harness.js") return send("application/javascript", bundle.outputFiles[0].text);
  if (pathname === "/api/me") return json(me);
  if (pathname === "/api/hr-documents") return json({ files });
  if (/^\/api\/hr-documents\/\d+\/content$/.test(pathname)) return send("text/plain", `Contents of ${files.find(file => pathname.includes(`/${file.id}/`))?.name}`);
  if (pathname.startsWith("/api/manage/hr-documents")) {
    let size = 0; for await (const chunk of req) size += chunk.length;
    const id = Number(pathname.split("/").at(-1));
    const name = searchParams.get("name");
    writes.push(`${req.method} ${searchParams.get("section") ?? id} ${name ?? ""}`.trim());
    if (req.method === "DELETE") { files = files.filter(file => file.id !== id); res.statusCode = 204; return res.end(); }
    if (name === "broken.pdf") return json({ error: "Choose a valid PDF, PNG, JPEG, WebP, TXT, or CSV file up to 25 MB." }, 400);
    if (req.method === "POST") return json(add(searchParams.get("section"), name, size), 201);
    return json(Object.assign(files.find(file => file.id === id), { name, size, updatedAt: new Date().toISOString() }));
  }
  if (pathname.startsWith("/api/")) return json(answers[pathname] ?? []);
  const file = await readFile(path.join(dist, pathname)).catch(() => null);
  if (file) return send(types[path.extname(pathname)] ?? "application/octet-stream", file);
  send("text/html", page);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/repl/tools/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage"] });

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const laptop = { viewport: { width: 1440, height: 900 } };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: IPHONE };
const employee = { id: "tester-1", email: "hr.tester@example.invalid", fullName: "HR Tester", role: "user", roles: ["user"] };

async function scenario(name, options, person, run) {
  me = person;
  files = [];
  writes.length = 0;
  add("handbook", "Employee Handbook 2026.pdf", 4_300_000, 40);
  for (let i = 1; i <= 8; i++) add("memos", `Memo ${i} of 2026.txt`, 12_000 * i, 30 - i);
  add("policies", "Leave policy.pdf", 310_000, 60);
  const context = await browser.newContext(options);
  try {
    const tab = await context.newPage();
    tab.setDefaultTimeout(10_000);
    const errors = [];
    tab.on("pageerror", error => errors.push(error.message));
    await run(tab);
    assert.deepEqual(errors, [], `${name}: page errors`);
    const spill = await tab.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(spill <= 0, `${name}: the page is ${spill}px wider than the screen`);
    console.log(`Passed HR scenario: ${name}`);
  } finally {
    await context.close();
  }
}
const shot = async (target, name) => { if (shots) await target.screenshot({ path: path.join(shots, `${name}.png`) }); };
const section = (tab, name) => tab.getByRole("region", { name });
const openFromHome = async (tab, button) => {
  await tab.goto(`${origin}/app`);
  const card = section(tab, "Handbook, memos and policies from HR");
  await card.scrollIntoViewIfNeeded();
  assert.deepEqual(await card.getByRole("link").allTextContents(), ["Employee Handbook", "All Memos", "Policies"]);
  await tab.getByRole("heading", { name: "What you need to know in your first weeks" }).waitFor();
  return card.getByRole("link", { name: button });
};

try {
  await scenario("employee-laptop", laptop, employee, async tab => {
    const link = await openFromHome(tab, "All Memos");
    const [picture, words] = await section(tab, "Handbook, memos and policies from HR").evaluate(card => [card.querySelector("svg"), card.querySelector("h2")].map(part => part.getBoundingClientRect().left));
    assert.ok(picture < words, "On a laptop the picture is left of the text");
    await shot(tab, "laptop-home");
    await link.click();
    await tab.waitForURL("**/hr#memos");
    const memos = section(tab, "All Memos");
    await memos.getByText("Memo 8 of 2026.txt").waitFor();
    assert.equal(await tab.getByRole("button", { name: /Upload|Replace|Remove/ }).count(), 0, "An employee must not get the HR tools");
    assert.equal(await memos.getByRole("listitem").count(), 6);
    await memos.getByRole("button", { name: "Show all 8 files" }).click();
    assert.equal(await memos.getByRole("listitem").count(), 8);
    await memos.getByRole("button", { name: "View Memo 3 of 2026.txt" }).click();
    await tab.getByRole("dialog").getByText("Contents of Memo 3 of 2026.txt").waitFor();
    assert.match(await tab.getByRole("dialog").getByRole("link", { name: /^Download/ }).getAttribute("href"), /\/api\/hr-documents\/\d+\/content\?download=1$/);
    await tab.keyboard.press("Escape");
    await tab.getByRole("button", { name: "View Leave policy.pdf" }).click();
    await tab.locator('iframe[title="Leave policy.pdf"]').waitFor();
  });

  await scenario("employee-phone", phone, employee, async tab => {
    const link = await openFromHome(tab, "Policies");
    await shot(section(tab, "Handbook, memos and policies from HR"), "phone-card");
    await link.click();
    const policies = section(tab, "Policies");
    await policies.getByText("Leave policy.pdf").waitFor();
    // The button lands on its own section, below the top bar.
    await tab.waitForFunction(() => { const { top, bottom } = document.getElementById("policies").getBoundingClientRect(); return top >= 56 && bottom <= innerHeight; });
    await policies.getByRole("button", { name: "View Leave policy.pdf" }).click();
    await tab.getByRole("dialog").getByText("Tap Download to read every page").waitFor();
    await tab.keyboard.press("Escape");
    await tab.getByRole("dialog").waitFor({ state: "detached" });
    await tab.evaluate(() => scrollTo(0, 0));
    await shot(tab, "phone-hr");
  });

  await scenario("hr-admin", laptop, { ...employee, roles: ["user", "hr_admin"] }, async tab => {
    await tab.goto(`${origin}/hr`);
    const policies = section(tab, "Policies");
    const input = policies.getByLabel("Files for Policies", { exact: true });
    await policies.getByRole("button", { name: "Upload files to Policies" }).waitFor();
    const file = (name, size = 20) => ({ name, mimeType: "application/pdf", buffer: Buffer.alloc(size, 32) });
    // Several at once: the bad ones are named, the good ones are still saved.
    await input.setInputFiles([file("Safety policy.pdf"), file("broken.pdf"), file("huge.pdf", 25 * 1024 * 1024 + 1), file("Travel policy.pdf")]);
    await policies.getByText("2 files uploaded.").waitFor();
    const problems = await policies.getByRole("alert").getByRole("listitem").allTextContents();
    assert.deepEqual(problems.map(text => text.split(":")[0]), ["broken.pdf", "huge.pdf"]);
    assert.deepEqual(writes, ["POST policies Safety policy.pdf", "POST policies broken.pdf", "POST policies Travel policy.pdf"]);
    await policies.getByText("Travel policy.pdf").waitFor();
    await shot(tab, "laptop-hr-admin");

    const [chooser] = await Promise.all([tab.waitForEvent("filechooser"), policies.getByRole("button", { name: "Replace Leave policy.pdf" }).click()]);
    assert.equal(chooser.isMultiple(), false);
    await chooser.setFiles(file("Leave policy 2027.pdf"));
    await policies.getByText("File replaced.").waitFor();
    await policies.getByText("Leave policy 2027.pdf").waitFor();
    assert.equal(await policies.getByText("Leave policy.pdf").count(), 0);

    await policies.getByRole("button", { name: "Remove Safety policy.pdf" }).click();
    assert.equal(writes.filter(write => write.startsWith("DELETE")).length, 0, "Removing must be confirmed first");
    await policies.getByRole("button", { name: "Confirm removal" }).click();
    await policies.getByText("File removed.").waitFor();
    assert.equal(await policies.getByText("Safety policy.pdf").count(), 0);
  });

  await scenario("empty", laptop, employee, async tab => {
    files = [];
    await tab.goto(`${origin}/hr`);
    await tab.getByText("HR has not added any files here yet.").nth(2).waitFor();
  });
} finally {
  await browser.close();
  await new Promise(resolve => { server.close(resolve); server.closeAllConnections(); });
}
