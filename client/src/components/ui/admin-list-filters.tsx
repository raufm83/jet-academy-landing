"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Role } from "@/types/enums";
import api from "@/utils/api/axios";

export type AdminFilterValues = Record<string, string>;
type Option = { value: string; label: string };
type Source = "category" | "course";
export type AdminFilterField = {
  key: string;
  label: string;
  type?: "text" | "number" | "date";
  options?: Option[];
  source?: Source;
};

const roleLabels: Partial<Record<Role, string>> = {
  USER: "İstifadəçi", ADMIN: "Admin", STAFF: "İşçi",
  AUTHOR: "Müəllif (Bloq)", CRMOPERATOR: "CRM Operator",
  CONTENTMANAGER: "Kontent-menecer", COORDINATOR: "Koordinator", HRMANAGER: "HR Manager",
};
export const roleOptions = Object.values(Role).map((role) => ({
  value: role, label: roleLabels[role] ?? role,
}));
export const requestStatusOptions = [
  { value: "PENDING", label: "Gözləyir" },
  { value: "VIEWED", label: "Baxılıb" },
];
export const activeOptions = [
  { value: "true", label: "Aktiv" },
  { value: "false", label: "Deaktiv" },
];
export const intentOptions = [
  { value: "course", label: "Kurs" },
  { value: "advice", label: "Məsləhət" },
];

const controlClass = "w-full min-w-0 rounded-lg border border-default-300 bg-content1 px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary";

function displayText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    const translated = value as Record<string, unknown>;
    return [translated.az, translated.en, translated.ru].find((v): v is string => typeof v === "string" && Boolean(v.trim())) ?? "";
  }
  return "";
}

function RemoteSelect({ source, label, value, onChange }: {
  source: Source; label: string; value: string; onChange: (value: string) => void;
}) {
  const [options, setOptions] = useState<Option[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    const fetchOptions = async () => {
      const found = new Map<string, Option>();
      const endpoint = source === "category" ? "/student-project-categories" : "/courses/brief";
      const limit = 100;
      for (let page = 1; ; page++) {
        const { data } = await api.get(endpoint, {
          params: { page, limit, ...(source === "course" ? { includeUnpublished: true } : {}) },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        const items = Array.isArray(data?.items) ? data.items : [];
        const before = found.size;
        for (const item of items) {
          if (typeof item?.id !== "string") continue;
          const name = displayText(source === "category" ? item.name : item.title);
          found.set(item.id, { value: item.id, label: name || item.id });
        }
        const total = Number(data?.meta?.total);
        if (!items.length || (Number.isFinite(total) && found.size >= total) ||
            (!Number.isFinite(total) && items.length < limit)) break;
        if (before === found.size) throw new Error("Filter options pagination did not progress");
      }
      if (!controller.signal.aborted) setOptions([...found.values()].sort((a, b) => a.label.localeCompare(b.label, "az")));
    };
    fetchOptions().catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [source, attempt]);

  return (
    <div className="min-w-0">
      <label className="block text-sm font-medium">
        <span className="mb-1 block">{label}</span>
        <select aria-label={label} className={controlClass} value={value} onChange={(event) => onChange(event.target.value)} disabled={loading || error}>
          <option value="">{loading ? "Yüklənir..." : "Hamısı"}</option>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      {error && <button type="button" className="text-sm text-danger underline" onClick={() => retry((n) => n + 1)}>Yenidən yüklə</button>}
    </div>
  );
}

// Text is kept as a local draft; only an explicit submit/Enter applies it.
// The parent resets pagination together with the applied filters.
export default function AdminListFilters({ fields, onApply }: {
  fields: AdminFilterField[];
  onApply: (filters: AdminFilterValues) => void;
}) {
  const [draft, setDraft] = useState<AdminFilterValues>({});
  const update = (key: string, value: string) => setDraft((previous) => ({ ...previous, [key]: value }));

  return (
    <form
      aria-label="Axtarış və filtrlər"
      className="mb-5 flex flex-wrap items-end gap-3 rounded-xl border border-default-200 bg-content1 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        onApply(Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, value.trim()]).filter(([, value]) => Boolean(value))));
      }}
    >
      {fields.map((field) => (
        <div key={field.key} className="min-w-[150px] flex-1">
          {field.source ? (
            <RemoteSelect source={field.source} label={field.label} value={draft[field.key] ?? ""} onChange={(value) => update(field.key, value)} />
          ) : (
            <label className="block text-sm font-medium">
              <span className="mb-1 block">{field.label}</span>
              {field.options ? (
                <select aria-label={field.label} className={controlClass} value={draft[field.key] ?? ""} onChange={(event) => update(field.key, event.target.value)}>
                  <option value="">Hamısı</option>
                  {field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              ) : (
                <input aria-label={field.label} className={controlClass} type={field.type ?? "text"} value={draft[field.key] ?? ""}
                  onChange={(event) => update(field.key, event.target.value)}
                  maxLength={160} min={field.type === "number" ? 0 : undefined} max={field.type === "number" ? 120 : undefined}
                  step={field.type === "number" ? 1 : undefined}
                  placeholder={field.type === "date" ? undefined : field.label} />
              )}
            </label>
          )}
        </div>
      ))}
      <div className="flex gap-2">
        <button type="submit" className="rounded-lg bg-jsyellow px-4 py-2 text-sm font-semibold text-white">Axtar</button>
        <button type="button" className="rounded-lg border border-default-300 px-4 py-2 text-sm" onClick={() => { setDraft({}); onApply({}); }}>Təmizlə</button>
      </div>
    </form>
  );
}

// Keep refresh callbacks from mutations current; an older response must never
// replace a newer search or page. Abort on a new fetch or on unmount.
export function useAdminListLoader(load: (signal: AbortSignal) => Promise<void>) {
  const latest = useRef(load);
  latest.current = load;
  const controller = useRef<AbortController | null>(null);
  const mounted = useRef(true);
  const refresh = useCallback(async () => {
    if (!mounted.current) return;
    controller.current?.abort();
    const next = new AbortController();
    controller.current = next;
    await latest.current(next.signal);
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; controller.current?.abort(); };
  }, []);
  return refresh;
}
