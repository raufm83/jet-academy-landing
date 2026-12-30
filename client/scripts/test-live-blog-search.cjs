const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

const source = fs.readFileSync(
  path.join(__dirname, "../src/hooks/use-live-blog-search.ts"), "utf8"
);
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const shim = { exports: {} };
new Function("require", "module", "exports", compiled)(require, shim, shim.exports);
const { BLOG_SEARCH_DELAY, buildBlogSearchHref, createBlogSearchDebounce } = shim.exports;

test("search uses current locale, preserves filters/hash and resets pagination", () => {
  for (const locale of ["az", "en", "ru"]) {
    const href = buildBlogSearchHref(
      `/${locale}/blog`, "?page=4&category=abc&tag=web&limit=12&q=old", "  Süni intellekt  ", "#posts"
    );
    const url = new URL(href, "https://example.test");
    assert.equal(url.pathname, `/${locale}/blog`);
    assert.equal(url.searchParams.get("q"), "Süni intellekt");
    assert.equal(url.searchParams.get("category"), "abc");
    assert.equal(url.searchParams.get("tag"), "web");
    assert.equal(url.searchParams.get("limit"), "12");
    assert.equal(url.searchParams.has("page"), false);
    assert.equal(url.hash, "#posts");
  }
});

test("clearing the field removes q, but retains filters", () => {
  assert.equal(buildBlogSearchHref("/az/blog", "?q=old&page=2", " "), "/az/blog");
  assert.equal(buildBlogSearchHref("/az/blog", "?q=old&category=abc&page=2", ""), "/az/blog?category=abc");
});

test("special characters are query values, not additional URL parameters", () => {
  const query = "C++ & JavaScript? #1 / <>";
  const url = new URL(buildBlogSearchHref("/az/blog", "", query), "https://example.test");
  assert.equal(url.searchParams.get("q"), query);
  assert.equal(Array.from(url.searchParams.keys()).length, 1);
  assert.equal(url.hash, "");
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
test("rapid typing sends just the last value after debounce", async () => {
  assert.equal(BLOG_SEARCH_DELAY, 250);
  const calls = [];
  const debounce = createBlogSearchDebounce(20);
  debounce.schedule(() => calls.push("j"));
  debounce.schedule(() => calls.push("ja"));
  debounce.schedule(() => calls.push("javascript"));
  assert.equal(debounce.pending(), true);
  assert.deepEqual(calls, []);
  await wait(60);
  assert.equal(debounce.pending(), false);
  assert.deepEqual(calls, ["javascript"]);
});

test("Enter or search-button submit flushes once with no duplicate", async () => {
  const calls = [];
  const debounce = createBlogSearchDebounce(20);
  debounce.schedule(() => calls.push("stale"));
  debounce.flush(() => calls.push("latest"));
  assert.deepEqual(calls, ["latest"]);
  await wait(60);
  assert.equal(debounce.pending(), false);
  assert.deepEqual(calls, ["latest"]);
});

test("cancel prevents delayed searches after back/forward or leaving the page", async () => {
  const calls = [];
  const debounce = createBlogSearchDebounce(20);
  debounce.schedule(() => calls.push("stale"));
  debounce.cancel();
  await wait(60);
  assert.equal(debounce.pending(), false);
  assert.deepEqual(calls, []);
});
