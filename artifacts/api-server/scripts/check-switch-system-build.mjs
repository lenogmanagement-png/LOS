import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Read compiled files only. Never starts the server, touches the database,
// reads credentials, or publishes. HTTP behavior is covered by release tests.
const workspace = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const backendPath = path.join(workspace, "artifacts/api-server/dist/index.mjs");
const backend = await readFile(backendPath, "utf8");
for (const marker of ["los:systems", "/navigation/status", "/navigation/systems", "/navigation/systems/:id/launch", "/oidc/userinfo", "LOS_SWITCH_SYSTEM_ENABLED", "LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS", "switch_system_disabled"]) {
  assert.ok(backend.includes(marker), `Missing production API/gate marker: ${marker}`);
}
assert.match(backend, /\.use\("\/api"/);
for (const marker of ["x-fixture-user", "oidcMemoryDatabase", "release-fixture"]) {
  assert.ok(!backend.includes(marker), `Test fixture found in production backend: ${marker}`);
}
const frontendDir = path.join(workspace, "artifacts/lenog/dist/public");
const index = await readFile(path.join(frontendDir, "index.html"), "utf8");
const referencedScripts = [...index.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(match => match[1]);
assert.ok(referencedScripts.length, "No frontend scripts referenced by index.html");
const assets = path.join(frontendDir, "assets");
const names = (await readdir(assets)).filter(name => name.endsWith(".js"));
const contents = await Promise.all(names.map(name => readFile(path.join(assets, name), "utf8")));
const frontend = contents.join("\n");
for (const marker of ["/switch-system", "/api/navigation/status", "/api/navigation/systems", "System switching is not available yet."]) {
  assert.ok(frontend.includes(marker), `Missing production frontend/gate marker: ${marker}`);
}
for (const marker of ["LOS_SWITCH_SYSTEM_PILOT_ACCOUNT_IDS", "LOS_SWITCH_SYSTEM_ENABLED"]) {
  assert.ok(!frontend.includes(marker), `Server-only rollout configuration found in frontend: ${marker}`);
}
for (const script of referencedScripts) {
  assert.ok(script.startsWith("/assets/") && names.includes(path.basename(script)), "Verify root-mounted frontend and referenced asset existence");
}
console.log("Verified production backend: /api mount, scope, navigation routes, userinfo, and server rollout gate.");
console.log("Verified production frontend: referenced assets contain switch routes, runtime availability API, and disabled state.");
console.log("Test fixtures and server-only rollout configuration are absent from the frontend/production backend as applicable.");
