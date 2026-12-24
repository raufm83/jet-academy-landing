"use client";

import { useEffect, useState, type FormEvent } from "react";
import api from "@/utils/api/axios";
import { checkPublicPage, type Check } from "@/utils/site-links-check";

type Item = { path: string; hits: number; lastSeenAt: string | null; target: string | null };
type Listing = { items: Item[]; page: number; totalPages: number };
type Section = "missing" | "history" | "redirects";
const button = "rounded-md border px-3 py-2 disabled:opacity-50";
const input = "min-w-0 flex-1 rounded-md border px-3 py-2";
const dateFormat = new Intl.DateTimeFormat("az-AZ", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Baku",
});

export default function SiteLinksPage() {
  const [section, setSection] = useState<Section>("missing");
  const [page, setPage] = useState(1);
  const [listing, setListing] = useState<Listing>();
  const [editor, setEditor] = useState<{ path: string; target: string }>();
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [checks, setChecks] = useState<Record<string, Check>>({});
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setChecks({});
    setChecking(section !== "redirects");
    api.get<Listing>("/site-links", { params: { kind: section === "redirects" ? "redirects" : "missing", page }, signal: controller.signal })
      .then(async ({ data }) => {
        if (controller.signal.aborted) return;
        setListing(data);
        if (section === "redirects") return;
        // Bound request concurrency and keep historical counts intact.
        for (let i = 0; i < data.items.length && !controller.signal.aborted; i += 4) {
          const batch = await Promise.all(data.items.slice(i, i + 4).map(async ({ path }) =>
            [path, await checkPublicPage(path, controller.signal)] as const));
          if (!controller.signal.aborted) setChecks((prev) => ({ ...prev, ...Object.fromEntries(batch) }));
        }
      })
      .catch(() => { if (!controller.signal.aborted) setError("Siyahı yüklənmədi."); })
      .finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [section, page, revision]);

  function reload(nextPage: number) {
    setError("");
    setListing(undefined);
    setPage(nextPage);
    setRevision((value) => value + 1);
  }

  async function mutate(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await action();
      setEditor(undefined);
      reload(page);
    } catch {
      setError("Əməliyyat alınmadı. Ünvanları yoxlayıb yenidən cəhd edin.");
    } finally {
      setBusy(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editor && !busy) void mutate(async () => {
      const controller = new AbortController();
      if (await checkPublicPage(editor.target, controller.signal) !== "working" ||
          (section !== "redirects" && await checkPublicPage(editor.path, controller.signal) !== "missing")) {
        throw new Error("Source or destination is invalid");
      }
      return api.put("/site-links/redirect", editor);
    });
  }

  const visibleItems = listing?.items.filter((item) =>
    section !== "missing" || checks[item.path] === "missing") ?? [];

  return (
    <section className="w-full space-y-5 p-6">
      <h1 className="text-2xl font-bold">404 və yönləndirmələr</h1>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy} aria-pressed={section === "missing"} onClick={() => {
          setSection("missing"); setEditor(undefined); reload(1);
        }}>Cari 404 linkləri</button>
        <button className={button} disabled={busy} aria-pressed={section === "history"} onClick={() => {
          setSection("history"); setEditor(undefined); reload(1);
        }}>404 tarixçəsi</button>
        <button className={button} disabled={busy} aria-pressed={section === "redirects"} onClick={() => {
          setSection("redirects"); setEditor(undefined); reload(1);
        }}>301 yönləndirmələr</button>
      </div>
      <button className={button} disabled={busy || checking} onClick={() => reload(page)}>Yenidən yoxla</button>
      {section !== "redirects" && <p className="text-sm text-gray-600">Say — qeydə alınmış 404 hadisələrinin cəmidir. Cari siyahı yalnız bu səhifədə yoxlanmış və hələ 404 olan ünvanları göstərir. Keçmiş və yoxlanmamış qeydlər tarixçədədir.</p>}
      {checking && <p role="status">Linklər yoxlanılır…</p>}
      {error && <p role="alert" className="text-red-700">{error}</p>}
      {editor && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={save}>
          <label className="min-w-0 flex-1 space-y-1">
            <span className="block break-all text-sm">{editor.path} üçün yeni ünvan</span>
            <input className={`${input} w-full`} placeholder="/az/blog" maxLength={1024} required
              value={editor.target} onChange={(event) => setEditor({ ...editor, target: event.target.value })} />
          </label>
          <button className={button} disabled={busy}>301 saxla</button>
          <button type="button" className={button} disabled={busy} onClick={() => setEditor(undefined)}>Ləğv et</button>
        </form>
      )}
      {!listing && !error && <p role="status">Yüklənir…</p>}
      {listing && (
        <>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50"><tr>
                <th className="p-3">Link</th>
                <th className="p-3">{section !== "redirects" ? "404 sayı" : "Yeni ünvan"}</th>
                <th className="p-3">Son 404 tarixi (Bakı)</th>
                {section !== "redirects" && <th className="p-3">Cari vəziyyət</th>}
                <th className="p-3">Əməliyyat</th>
              </tr></thead>
              <tbody>
                {!checking && !visibleItems.length && <tr><td className="p-3" colSpan={section === "redirects" ? 4 : 5}>Bu səhifədə uyğun link yoxdur.</td></tr>}
                {visibleItems.map((item) => (
                  <tr className="border-t" key={item.path}>
                    <td className="break-all p-3">{item.path}</td>
                    <td className="break-all p-3">{section !== "redirects" ? item.hits : item.target}</td>
                    <td className="p-3">{item.lastSeenAt ? dateFormat.format(new Date(item.lastSeenAt)) : "—"}</td>
                    {section !== "redirects" && <td className="p-3">{
                      checks[item.path] === "missing" ? "404" : checks[item.path] === "working" ? "İşlək" :
                      checks[item.path] === "unknown" ? "Yoxlanmadı" : "Gözləyir"
                    }</td>}
                    <td className="p-3">
                      <div className="flex flex-wrap gap-2">
                        <button className={button} disabled={busy || (section !== "redirects" && checks[item.path] !== "missing")} onClick={() => setEditor({ path: item.path, target: item.target ?? "" })}>
                          {section !== "redirects" ? "Yönləndir (301)" : "Redaktə et"}
                        </button>
                        <button className={button} disabled={busy} onClick={() => {
                          if (window.confirm(`Bu qeydi silmək istəyirsiniz?\n${item.path}`)) {
                            void mutate(() => api.delete(`/site-links/${section !== "redirects" ? "missing" : "redirect"}`, { params: { path: item.path } }));
                          }
                        }}>Sil</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center gap-3">
            <button className={button} disabled={busy || listing.page <= 1} onClick={() => reload(listing.page - 1)}>Əvvəlki</button>
            <span>{listing.page} / {listing.totalPages}</span>
            <button className={button} disabled={busy || listing.page >= listing.totalPages} onClick={() => reload(listing.page + 1)}>Növbəti</button>
          </div>
        </>
      )}
    </section>
  );
}
