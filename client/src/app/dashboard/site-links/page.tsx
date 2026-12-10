"use client";

import { useEffect, useState, type FormEvent } from "react";
import api from "@/utils/api/axios";

type Item = { path: string; hits: number; lastSeenAt: string | null; target: string | null };
type Listing = { items: Item[]; page: number; totalPages: number };
type Section = "missing" | "redirects";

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

  useEffect(() => {
    const controller = new AbortController();
    api.get<Listing>("/site-links", { params: { kind: section, page }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setListing(data); })
      .catch(() => { if (!controller.signal.aborted) setError("Siyahı yüklənmədi."); });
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
    if (editor && !busy) void mutate(() => api.put("/site-links/redirect", editor));
  }

  return (
    <section className="w-full space-y-5 p-6">
      <h1 className="text-2xl font-bold">404 və yönləndirmələr</h1>
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy} aria-pressed={section === "missing"} onClick={() => {
          setSection("missing"); setEditor(undefined); reload(1);
        }}>404 linkləri</button>
        <button className={button} disabled={busy} aria-pressed={section === "redirects"} onClick={() => {
          setSection("redirects"); setEditor(undefined); reload(1);
        }}>301 yönləndirmələr</button>
      </div>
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
                <th className="p-3">{section === "missing" ? "Tapılma sayı" : "Yeni ünvan"}</th>
                <th className="p-3">Son 404 tarixi (Bakı)</th>
                <th className="p-3">Əməliyyat</th>
              </tr></thead>
              <tbody>
                {!listing.items.length && <tr><td className="p-3" colSpan={4}>Siyahı boşdur.</td></tr>}
                {listing.items.map((item) => (
                  <tr className="border-t" key={item.path}>
                    <td className="break-all p-3">{item.path}</td>
                    <td className="break-all p-3">{section === "missing" ? item.hits : item.target}</td>
                    <td className="p-3">{item.lastSeenAt ? dateFormat.format(new Date(item.lastSeenAt)) : "—"}</td>
                    <td className="p-3">
                      <div className="flex flex-wrap gap-2">
                        <button className={button} disabled={busy} onClick={() => setEditor({ path: item.path, target: item.target ?? "" })}>
                          {section === "missing" ? "Yönləndir (301)" : "Redaktə et"}
                        </button>
                        <button className={button} disabled={busy} onClick={() => {
                          if (window.confirm(`Bu qeydi silmək istəyirsiniz?\n${item.path}`)) {
                            void mutate(() => api.delete(`/site-links/${section === "missing" ? "missing" : "redirect"}`, { params: { path: item.path } }));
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
