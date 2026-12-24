const apiBase = () =>
  (process.env.ACADEMY_SITE_LINKS_API || process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "");

type Redirect = { path: string; target: string };

let rules = new Map<string, string>();
let expiresAt = 0;
let refresh: Promise<void> | undefined;

async function loadRules(base: string, secret: string) {
  try {
    const response = await fetch(`${base}/site-links/internal/redirects`, {
      headers: { "x-site-links-secret": secret },
      cache: "no-store",
      signal: AbortSignal.timeout(1000),
    });
    if (!response.ok) { rules.clear(); return; }
    const redirects: Redirect[] = await response.json();
    rules = new Map(redirects.map(({ path, target }) => [path, target]));
  } catch {
    rules.clear(); // A failed lookup must not block normal navigation or retain stale redirects.
  }
}

export async function getManagedRedirect(path: string): Promise<string | undefined> {
  const base = apiBase();
  const secret = process.env.ACADEMY_SITE_LINKS_SECRET;
  if (!base || !secret) return;
  if (Date.now() >= expiresAt) {
    if (!refresh) {
      refresh = loadRules(base, secret).finally(() => {
        expiresAt = Date.now() + 15_000;
        refresh = undefined;
      });
    }
    await refresh;
  }
  const visited = new Set([path]);
  let next = rules.get(path);
  if (!next) return;
  while (next) {
    if (!/^\/(?!\/)/.test(next) || next.includes("\\") ||
        visited.has(next) || visited.size >= 20) return;
    visited.add(next);
    const target = rules.get(next);
    if (!target) return next;
    next = target;
  }
}

export async function signSiteLinkPath(path: string): Promise<string | undefined> {
  const secret = process.env.ACADEMY_SITE_LINKS_SECRET;
  if (!secret) return;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(path));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function recordMissingPage(path: string) {
  const base = apiBase();
  const secret = process.env.ACADEMY_SITE_LINKS_SECRET;
  if (!base || !secret) return;
  try {
    await fetch(`${base}/site-links/internal/missing`, {
      method: "POST",
      headers: { "x-site-links-secret": secret, "content-type": "application/json" },
      body: JSON.stringify({ path }),
      cache: "no-store",
      signal: AbortSignal.timeout(1000),
    });
  } catch {
    // The 404 page remains available if tracking is offline.
  }
}
