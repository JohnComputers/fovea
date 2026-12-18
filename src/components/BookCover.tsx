"use client";

/* eslint-disable @next/next/no-img-element -- static export has no image optimizer, and stored covers are blob URLs */

import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useRef, useState } from "react";
import { db } from "@/lib/db/schema";
import { joinAuthors } from "@/lib/format";
import type { Book } from "@/lib/types";

type BookCoverProps = {
  book: Pick<Book, "id" | "title" | "authors" | "coverUrl">;
  className?: string;
};

// Cloth-binding colours for books without a cover image: [background, text], all above 7:1 contrast.
const COVER_COLORS: ReadonlyArray<readonly [string, string]> = [
  ["#2f3e46", "#e9efe6"],
  ["#5b3a29", "#f4e6cc"],
  ["#283d3b", "#efe2d8"],
  ["#3d348b", "#e9e5ff"],
  ["#7a2e2e", "#f7e6dc"],
  ["#1d3557", "#eef6ee"],
  ["#4a4e69", "#f3ebe6"],
  ["#335c67", "#fff6c4"],
];

/** Stored cover (works offline) → remote cover URL → a generated cover. */
export function BookCover({ book, className = "" }: BookCoverProps) {
  const stored = useLiveQuery(() => db.covers.get(book.id), [book.id]);
  const [hasRemoteFailed, setHasRemoteFailed] = useState(false);
  const storedImage = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const image = storedImage.current;
    if (!image || !stored?.blob) return;
    const url = URL.createObjectURL(stored.blob);
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [stored]);

  const showRemote = !stored?.blob && Boolean(book.coverUrl) && !hasRemoteFailed;

  return (
    <div className={`@container relative aspect-[2/3] overflow-hidden rounded-[6%/4%] bg-surface-2 shadow-card ${className}`}>
      {stored?.blob ? (
        <img ref={storedImage} alt="" decoding="async" className="size-full object-cover" />
      ) : showRemote ? (
        <img
          src={book.coverUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setHasRemoteFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <GeneratedCover title={book.title} authors={book.authors} />
      )}
    </div>
  );
}

function GeneratedCover({ title, authors }: { title: string; authors: string[] }) {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  const [background, ink] = COVER_COLORS[hash % COVER_COLORS.length];

  return (
    <div aria-hidden className="flex size-full flex-col justify-between p-[9%]" style={{ backgroundColor: background, color: ink }}>
      <div className="h-[1.5%] min-h-px w-1/3 opacity-60" style={{ backgroundColor: ink }} />
      <p className="line-clamp-5 font-serif text-[13cqw] leading-[1.08] font-semibold [overflow-wrap:anywhere]">{title}</p>
      <p className="line-clamp-2 text-[8cqw] leading-tight opacity-80">{joinAuthors(authors)}</p>
    </div>
  );
}
