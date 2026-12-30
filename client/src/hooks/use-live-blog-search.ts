"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export const BLOG_SEARCH_DELAY = 250;

/** Keep existing category/tag/limit filters; a different search starts at page one. */
export function buildBlogSearchHref(
  pathname: string,
  currentSearch: string,
  value: string,
  hash = "",
): string {
  const params = new URLSearchParams(currentSearch);
  params.delete("page");
  const query = value.trim();
  if (query) params.set("q", query);
  else params.delete("q");
  const qs = params.toString();
  return pathname + (qs ? `?${qs}` : "") + hash;
}

export function createBlogSearchDebounce(delay = BLOG_SEARCH_DELAY) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  return {
    cancel,
    pending: () => timer !== undefined,
    schedule(run: () => void) {
      cancel();
      timer = setTimeout(() => {
        timer = undefined;
        run();
      }, delay);
    },
    flush(run: () => void) {
      cancel();
      run();
    },
  };
}

/** The input is an urgent local draft; only server-result navigation is deferred. */
export function useLiveBlogSearch(initialQuery: string) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [isDebouncing, setIsDebouncing] = useState(false);
  const [isPending, startTransition] = useTransition();
  const debounceRef = useRef<ReturnType<typeof createBlogSearchDebounce> | null>(null);
  if (!debounceRef.current) debounceRef.current = createBlogSearchDebounce();
  const debounce = debounceRef.current;
  const composing = useRef(false);
  const lastCommittedQuery = useRef(initialQuery);
  const pendingHref = useRef<string | null>(null);

  const navigate = useCallback((value: string, expectedPath: string) => {
    setIsDebouncing(false);
    const { pathname, search, hash } = window.location;
    // A delayed callback must never initiate a search on a different page.
    if (pathname !== expectedPath) return;
    const href = buildBlogSearchHref(pathname, search, value, hash);
    if (href === pendingHref.current) return;
    if (href === pathname + search + hash && pendingHref.current === null) return;
    pendingHref.current = href;
    startTransition(() => router.replace(href, { scroll: false }));
  }, [router, startTransition]);

  const change = (value: string) => {
    setQuery(value);
    if (composing.current) return;
    const expectedPath = window.location.pathname;
    setIsDebouncing(true);
    debounce.schedule(() => navigate(value, expectedPath));
  };

  const submit = () => {
    if (composing.current) return;
    const expectedPath = window.location.pathname;
    debounce.flush(() => navigate(query, expectedPath));
  };

  const compositionStart = () => {
    composing.current = true;
    debounce.cancel();
    setIsDebouncing(false);
  };

  const compositionEnd = (value: string) => {
    composing.current = false;
    change(value);
  };

  useEffect(() => {
    if (isPending) return;
    pendingHref.current = null;
    // Do not overwrite a newer draft when an earlier server response arrives.
    if (debounce.pending() || composing.current) return;
    if (lastCommittedQuery.current !== initialQuery) {
      lastCommittedQuery.current = initialQuery;
      setQuery((current) => current.trim() === initialQuery ? current : initialQuery);
    }
  }, [initialQuery, isPending, debounce]);

  useEffect(() => {
    const onPopState = () => {
      debounce.cancel();
      composing.current = false;
      pendingHref.current = null;
      setIsDebouncing(false);
      const restored = new URLSearchParams(window.location.search).get("q") ?? "";
      lastCommittedQuery.current = restored.trim();
      setQuery(restored);
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      debounce.cancel();
    };
  }, [debounce]);

  return { query, change, submit, compositionStart, compositionEnd, busy: isDebouncing || isPending };
}
