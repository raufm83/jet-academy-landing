export type Check = "missing" | "working" | "unknown";

export async function checkPublicPage(path: string, signal: AbortSignal, origin = window.location.origin): Promise<Check> {
  const controller = new AbortController();
  if (signal.aborted) return "unknown";
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, 8000);
  try {
    const decoded = decodeURIComponent(path);
    if (!/^\/(?!\/)/.test(path) || decoded.startsWith("//") || /[\\?#\s]/.test(decoded) ||
        /^\/(?:[a-z]{2}\/)?(?:api|dashboard|_next|public|_vercel)(?:\/|$)/i.test(decoded)) return "unknown";
    const url = new URL(path, origin);
    if (url.origin !== origin) return "unknown";
    // A read-only check must not increment the 404 counter or use the admin session.
    const result = await fetch(url, {
      credentials: "omit", mode: "same-origin", cache: "no-store", redirect: "follow",
      headers: { purpose: "prefetch" },
      signal: controller.signal,
    });
    if (result.status === 404) return "missing";
    if (!result.ok || !result.headers.get("content-type")?.includes("text/html")) return "unknown";
    const html = await result.text();
    // Next.js can stream notFound() with status 200.
    return /<div[^>]*data-site-link-not-found="true"/.test(html) ? "missing" : "working";
  } catch { return "unknown"; }
  finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}
