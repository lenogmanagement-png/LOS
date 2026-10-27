// Package reviewed source only. Never connects to a database, runs hooks, or publishes.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { copyFile, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const git = (...args) => execFileSync("git", args, { cwd: root }).toString().trim();
const sha = value => createHash("sha256").update(value).digest("hex");
const additions = [
  "scripts/prepare-pinning-release.mjs",
  "artifacts/api-server/scripts/test-homepage-preferences-race-ui.mjs",
  "docs/personalized-system-pinning-release.md",
];
const files = [...new Set([...git("ls-files", "-z").split("\0").filter(Boolean), ...additions])].sort();
const resultsDirectory = path.join(root, ".local/readiness/pinning-final");
const tests = {};
for (const group of ["build", "backend", "browser"]) {
  const results = JSON.parse(await readFile(path.join(resultsDirectory, `${group}-results.json`), "utf8"));
  assert.ok(results.length && results.every(result => result.status === "PASS"), `${group} checks must pass before packaging`);
  tests[group] = results.map(({ name, status, finished }) => ({ name, status, finished }));
}
const summary = JSON.parse(await readFile(path.join(resultsDirectory, "summary.json"), "utf8"));
assert.ok(Object.values(summary.checks).every(check => check.status === "PASS"), "Additional live/security/artifact checks must pass");
tests.additional = summary.checks;
for (const file of git("ls-files", "--others", "--exclude-standard", "-z").split("\0").filter(Boolean)) {
  assert.ok(additions.includes(file), `Review untracked source before packaging: ${file}`);
}
const inventory = [];
const staging = await mkdtemp(path.join(tmpdir(), "lenog-pinning-source-"));
try {
  const prefix = "lenog-portal";
  for (const relative of files) {
    assert.ok(!path.isAbsolute(relative) && !relative.split("/").includes(".."));
    assert.ok(!/(^|\/)(\.local|\.claude-home|node_modules|dist|\.env(?:\..*)?)(\/|$)/.test(relative), `Private/generated path: ${relative}`);
    const original = path.join(root, relative);
    assert.ok((await lstat(original)).isFile(), `Source must be a regular file: ${relative}`);
    const bytes = await readFile(original);
    inventory.push({ path: relative, sha256: sha(bytes), bytes: bytes.length });
    const target = path.join(staging, prefix, relative);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(original, target);
  }
  const sourceDigest = sha(JSON.stringify(inventory));
  const tar = () => execFileSync("tar", ["--sort=name", "--mtime=@0", "--owner=0", "--group=0", "--numeric-owner", "--format=gnu", "-cf", "-", prefix], { cwd: staging, maxBuffer: 64 * 1024 * 1024 });
  const archive = gzipSync(tar(), { level: 9 });
  assert.equal(sha(archive), sha(gzipSync(tar(), { level: 9 })), "Source archive must be reproducible");
  const directory = path.join(root, ".local/releases/pinning", sourceDigest);
  await mkdir(directory, { recursive: true });
  const filename = "lenog-portal-pinning-source.tar.gz";
  await writeFile(path.join(directory, filename), archive);
  const migration = "lib/db/migrations/20261027_homepage_preferences.sql";
  const manifest = {
    sourceRevision: git("rev-parse", "HEAD"), workingTreeChangesIncluded: true, sourceDigest,
    archive: filename, archiveSha256: sha(archive), reproducibleArchive: true,
    nodeVersion: process.version, pnpmVersion: execFileSync("pnpm", ["--version"]).toString().trim(),
    lockfileSha256: sha(await readFile(path.join(root, "pnpm-lock.yaml"))),
    migration: { path: migration, sha256: sha(await readFile(path.join(root, migration))), previewApplied: true, productionApplied: false },
    buildCommand: "pnpm install --frozen-lockfile && PORT=5000 BASE_PATH=/ pnpm run build",
    rebuildWithVerifiedProductionBindings: true, deployDevelopmentCompiledAssets: false,
    tests, files: inventory,
    readiness: { readyToPublish: false, productionDatabaseIdentityVerified: false, productionSchemaVerified: false, productionAuthenticationVerified: false, hostedRollbackVerified: false, deploymentAuthorized: false },
    pending: ["Production-only database identity/schema and reviewed migration plan", "Interactive Clerk logout/login and browser-managed renewal", "Interactive two-account isolation (only one Preview account exists)", "Six-system production navigation/return acceptance and target availability", "Operator backup/recovery and retained authentication-safe rollback artifact"],
    rollback: { keepAdditivePreferenceTables: true, restoreDatabase: false, preserveAuthenticationGuards: true, preserveIssuerKeysRolesGrantsAndRegistrations: true },
  };
  await writeFile(path.join(directory, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  await writeFile(path.join(directory, "SHA256SUMS"), `${manifest.archiveSha256}  ${filename}\n`);
  console.log(JSON.stringify({ directory, archiveSha256: manifest.archiveSha256, sourceDigest, files: inventory.length, readyToPublish: false, deployed: false }, null, 2));
} finally {
  await rm(staging, { recursive: true, force: true });
}
