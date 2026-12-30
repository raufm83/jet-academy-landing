"use client";

import type { FormEvent } from "react";
import { FiLoader, FiSearch } from "react-icons/fi";
import { useLiveBlogSearch } from "@/hooks/use-live-blog-search";

interface PostSearchProps {
  placeholderText: string;
  initialQuery?: string;
}

export default function PostSearch({
  placeholderText,
  initialQuery = "",
}: PostSearchProps) {
  const { query, change, submit, compositionStart, compositionEnd, busy } =
    useLiveBlogSearch(initialQuery);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit();
  };

  return (
    <div className="w-full max-w-3xl mx-auto mb-8">
      <form onSubmit={handleSubmit} className="relative" aria-busy={busy}>
        <input
          type="search"
          value={query}
          onChange={(e) => change(e.target.value)}
          onCompositionStart={compositionStart}
          onCompositionEnd={(e) => compositionEnd(e.currentTarget.value)}
          placeholder={placeholderText}
          className="w-full px-6 py-4 pr-12 bg-white border border-gray-200 rounded-full shadow-sm focus:outline-none focus:ring-2 focus:ring-jsyellow/50 transition-all"
          aria-label={placeholderText}
        />
        <button
          type="submit"
          className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-jsblack"
          aria-label={placeholderText}
        >
          {busy ? <FiLoader size={20} className="animate-spin motion-reduce:animate-none" /> : <FiSearch size={20} />}
        </button>
      </form>
    </div>
  );
}
