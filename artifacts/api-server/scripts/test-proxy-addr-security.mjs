import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

// Resolve the exact transitive dependency used by Express in the deployed API.
const require = createRequire(import.meta.url);
const requireFromExpress = createRequire(require.resolve("express"));
const proxyaddr = requireFromExpress("proxy-addr");

test("Express uses the patched proxy-addr release", () => {
  assert.equal(requireFromExpress("proxy-addr/package.json").version, "2.0.8");
});

test("CVE-2026-90711: short IPv6 trust prefixes cannot trust arbitrary IPv4 clients", () => {
  const req = {
    socket: { remoteAddress: "203.0.113.10" },
    headers: { "x-forwarded-for": "10.0.0.5" },
  };
  for (const subnet of ["::ffff:10.0.0.0/8", "::/1"]) {
    const trust = proxyaddr.compile(subnet);
    assert.equal(trust("203.0.113.10", 0), false);
    assert.equal(
      proxyaddr(req, trust),
      "203.0.113.10",
      "An untrusted caller must not control the resolved client IP",
    );
  }
});

test("Valid IPv4, IPv4-mapped IPv6, and one-hop proxy behavior is preserved", () => {
  for (const subnet of ["10.0.0.0/8", "::ffff:10.0.0.0/104"]) {
    const trust = proxyaddr.compile(subnet);
    assert.equal(trust("10.1.2.3", 0), true);
    assert.equal(trust("203.0.113.10", 0), false);
  }
  const req = {
    socket: { remoteAddress: "127.0.0.1" },
    headers: { "x-forwarded-for": "203.0.113.10" },
  };
  assert.equal(
    proxyaddr(req, (_address, hop) => hop < 1),
    "203.0.113.10",
  );
});
