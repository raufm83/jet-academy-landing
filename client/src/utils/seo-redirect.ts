/* eslint-disable @typescript-eslint/no-explicit-any */
import { coursesListingPath } from "./course-paths";

const PUBLIC_API_BASE = process.env.NEXT_PUBLIC_API_URL?.trim().replace(/\/+$/, "") || "https://api.jetacademy.az/api";

type Loc = "az" | "en";

const str = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const at = (obj: any, l: Loc): string => str(obj?.[l]);

interface Section {
  prefix: string;
  endpoint: (slug: string) => string;
  hasLocale: (data: any, l: Loc) => boolean;
  re: RegExp;
}

function makeSection(
  prefix: string,
  endpoint: (slug: string) => string,
  hasLocale: (data: any, l: Loc) => boolean
): Section {
  return {
    prefix,
    endpoint,
    hasLocale,
    re: new RegExp(`^/(?:(az|en)/)?${prefix}/([^/]+)/?$`),
  };
}

const hasFullPost = (d: any, l: Loc) =>
  !!(at(d?.slug, l) && at(d?.title, l) && at(d?.content, l));
const hasPostTitle = (d: any, l: Loc) => !!(at(d?.slug, l) && at(d?.title, l));

const SECTIONS: Section[] = [
  makeSection("blog", (s) => `/posts/slug/${s}`, (d, l) => d?.postType === "BLOG" && hasFullPost(d, l)),
  makeSection("news", (s) => `/posts/slug/${s}`, (d, l) => d?.postType === "NEWS" && hasFullPost(d, l)),
  makeSection("events", (s) => `/posts/slug/${s}`, (d, l) => d?.postType === "EVENT" && hasPostTitle(d, l)),
  makeSection("offers", (s) => `/posts/slug/${s}`, (d, l) => d?.postType === "OFFERS" && hasPostTitle(d, l)),
  makeSection("(?:course|courses|tedris-saheleri)", (s) => `/courses/slug/${s}`, hasPostTitle),
  makeSection("vacancies", (s) => `/vacancies/by-slug/${s}`, (d, l) => !!at(d?.slug, l)),
  makeSection(
    "glossary(?:/term)?",
    (s) => `/glossary/slug/${s}`,
    (d, l) => !!(at(d?.slug, l) && at(d?.term, l) && at(d?.definition, l))
  ),
  makeSection(
    "glossary/category",
    (s) => `/glossary-categories/slug/${s}`,
    (d, l) => !!(at(d?.slug, l) && at(d?.name, l))
  ),
];

interface Info {
  slug: Record<Loc, string>;
  has: Record<Loc, boolean>;
}

const cache = new Map<string, { exp: number; info: Info | null }>();
const HIT_TTL = 5 * 60 * 1000;
const MISS_TTL = 60 * 1000;
const MAX_ENTRIES = 2000;

async function lookup(sec: Section, slug: string): Promise<Info | null> {
  const key = `${sec.prefix}:${slug}`;
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.exp > now) return hit.info;

  let info: Info | null = null;
  let cacheable = true;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2500);
  try {
    const res = await fetch(
      `${PUBLIC_API_BASE}${sec.endpoint(encodeURIComponent(slug))}`,
      { headers: { Accept: "application/json" }, cache: "no-store", signal: ctrl.signal }
    );
    if (res.ok) {
      const data = await res.json();
      info = {
        slug: { az: at(data?.slug, "az"), en: at(data?.slug, "en") },
        has: { az: sec.hasLocale(data, "az"), en: sec.hasLocale(data, "en") },
      };
    } else if (res.status !== 404) {
      cacheable = false;
    }
  } catch {
    cacheable = false;
  } finally {
    clearTimeout(timer);
  }

  if (cacheable) {
    if (cache.size >= MAX_ENTRIES) cache.clear();
    cache.set(key, { exp: now + (info ? HIT_TTL : MISS_TTL), info });
  }
  return info;
}

/** Yönləndirmə lazımdırsa yeni yol (relative), yoxdursa null */
export async function resolveSeoRedirect(
  pathname: string,
  search = ""
): Promise<string | null> {
  for (const sec of SECTIONS) {
    const m = sec.re.exec(pathname);
    if (!m) continue;

    const locale = m[1] as Loc | undefined;
    let slug = "";
    try {
      slug = decodeURIComponent(m[2]);
    } catch {
      return null;
    }
    if (!slug || slug === "undefined") return null;

    const info = await lookup(sec, slug);
    if (!info) return null;

    const preferred = locale ?? (info.slug.en === slug && info.slug.az !== slug ? "en" : "az");
    const other: Loc = preferred === "az" ? "en" : "az";
    const target: Loc | null = info.has[preferred] ? preferred : info.has[other] ? other : null;
    if (!target) return null;

    const targetSlug = info.slug[target];
    const prefix = sec.prefix.startsWith("(?:course")
      ? coursesListingPath(target).slice(1)
      : sec.prefix.startsWith("glossary(?:") ? "glossary/term" : sec.prefix;
    const destination = `/${target}/${prefix}/${encodeURIComponent(targetSlug)}`;
    return pathname.replace(/\/+$/, "") === destination ? null : destination + search;
  }
  return null;
}
