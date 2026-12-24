const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const source = fs.readFileSync(path.join(__dirname, "../src/utils/site-links-check.ts"), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const moduleShim = { exports: {} };
new Function("module", "exports", compiled)(moduleShim, moduleShim.exports);
const { checkPublicPage } = moduleShim.exports;
const origin = "https://example.test";
const signal = new AbortController().signal;
(async () => {
  const originalFetch = global.fetch;
  let calls = 0;
  try {
    global.fetch = async (url, options) => {
      calls++;
      assert.equal(url.origin, origin);
      assert.equal(options.credentials, "omit");
      assert.equal(options.headers.purpose, "prefetch");
      return new Response("<div>not found</div>", { status: 404 });
    };
    assert.equal(await checkPublicPage("/missing", signal, origin), "missing");
    global.fetch = async () => new Response('<div data-site-link-not-found="true">404</div>', { headers: { "content-type": "text/html" } });
    assert.equal(await checkPublicPage("/soft-404", signal, origin), "missing");
    global.fetch = async () => new Response("<main>Works</main>", { headers: { "content-type": "text/html" } });
    assert.equal(await checkPublicPage("/restored", signal, origin), "working");
    global.fetch = async () => new Response("Unavailable", { status: 503 });
    assert.equal(await checkPublicPage("/unavailable", signal, origin), "unknown");
    global.fetch = async () => { throw new Error("network"); };
    assert.equal(await checkPublicPage("/network", signal, origin), "unknown");
    global.fetch = async () => { calls++; throw new Error("unexpected fetch"); };
    for (const url of ["//outside.test", "/az/dashboard/users", "/api/users", "/%2Foutside.test"]) {
      assert.equal(await checkPublicPage(url, signal, origin), "unknown");
    }
    assert.equal(calls, 1);
    console.log("PASS: 404, streamed 404, restored, 503, network failure, public-path restrictions");
  } finally { global.fetch = originalFetch; }
})().catch((error) => { console.error(error); process.exitCode = 1; });
