"use client";
import AdminListFilters, { AdminFilterValues, roleOptions } from "@/components/ui/admin-list-filters";

import { useEffect, useState } from "react";
import { Button } from "@nextui-org/react";
import api from "@/utils/api/axios";

interface AuditItem {
  id: string;
  actorName: string;
  actorRole: string;
  itemType: string;
  itemId: string;
  itemTitle: string | { az?: string; ru?: string; en?: string };
  authorName: string | null;
  authorId: string | null;
  deletedAt: string;
}

interface AuditPage {
  items: AuditItem[];
  page: number;
  totalPages: number;
}

const itemTypeLabels: Record<string, string> = {
  BLOG: "Bloq",
  NEWS: "Xəbər",
  EVENT: "Tədbir",
  OFFERS: "Kampaniya",
  GLOSSARY: "Texnoloji lüğət",
};

const dateFormat = new Intl.DateTimeFormat("az-AZ", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "Asia/Baku",
});

export default function DeletionAuditPage() {
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<AdminFilterValues>({});
  const [data, setData] = useState<AuditPage | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.get<AuditPage>("/deletion-audit", { params: { page, ...filters }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) setData(data); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [page, filters]);

  const changePage = (nextPage: number) => {
    setData(null);
    setError(false);
    setPage(nextPage);
  };

  return (
    <section className="w-full p-6">
      <h1 className="mb-4 text-2xl font-bold">Silmə jurnalı</h1>
      <AdminListFilters
        fields={[
          { key: "filterName", label: "Silən şəxsin adı" },
          { key: "filterRole", label: "Rol", options: roleOptions },
        ]}
        onApply={(next) => { setData(null); setError(false); setFilters(next); setPage(1); }}
      />

      {error && <p role="alert">Jurnal yüklənmədi.</p>}
      {!error && !data && <p role="status">Yüklənir…</p>}
      {data && (
        <>
          <div className="overflow-x-auto rounded-xl bg-white">
            <table className="w-full text-left text-sm">
              <thead className="bg-default-100">
                <tr>
                  {["Silib", "Element", "Əlavə edib", "Tarix və saat (Bakı)"].map((heading) => (
                    <th key={heading} scope="col" className="p-3">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {!data.items.length && <tr><td colSpan={4} className="p-3">Silmə qeydi yoxdur.</td></tr>}
                {data.items.map((item) => {
                  const title = typeof item.itemTitle === "string"
                    ? item.itemTitle
                    : item.itemTitle?.az || item.itemTitle?.ru || item.itemTitle?.en;
                  return (
                    <tr key={item.id} className="border-t border-default-200">
                      <td className="p-3">{item.actorName} · {item.actorRole}</td>
                      <td className="p-3">
                        {itemTypeLabels[item.itemType] ?? item.itemType} · {title || "Başlıq yoxdur"}
                        <div className="text-default-600">{item.itemId}</div>
                      </td>
                      <td className="p-3">{item.authorName || item.authorId || "Müəllif məlum deyil"}</td>
                      <td className="p-3"><time dateTime={item.deletedAt}>{dateFormat.format(new Date(item.deletedAt))}</time></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {data.totalPages > 1 && (
            <div className="mt-4 flex items-center gap-3">
              <Button isDisabled={data.page <= 1} onPress={() => changePage(data.page - 1)}>Əvvəlki</Button>
              <span>{data.page} / {data.totalPages}</span>
              <Button isDisabled={data.page >= data.totalPages} onPress={() => changePage(data.page + 1)}>Növbəti</Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
