"use client";

import { ArrowUpDown, LibraryBig, Plus, Sparkles } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Controls";
import { EmptyState, Spinner } from "@/components/ui/Feedback";
import { Page, PageHeader } from "@/components/ui/Page";
import { toast } from "@/components/ui/Toast";
import { errorMessage } from "@/lib/errors";
import { plural } from "@/lib/format";
import { BookCard } from "./BookCard";
import { importSampleBook } from "./sample";
import {
  SORT_OPTIONS,
  collectionNames,
  filterAndSort,
  matchesShelf,
  useLibraryEntries,
  type LibraryEntry,
  type Shelf,
  type SortKey,
} from "./useLibrary";

const BASE_SHELVES: ReadonlyArray<{ value: Shelf; label: string }> = [
  { value: "all", label: "All books" },
  { value: "reading", label: "Currently reading" },
  { value: "not-started", label: "Not started" },
  { value: "completed", label: "Completed" },
  { value: "favorites", label: "Favorites" },
];

export function LibraryScreen() {
  const entries = useLibraryEntries();
  const [shelf, setShelf] = useState<Shelf>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("recent");
  const deferredQuery = useDeferredValue(query);

  const shelves = useMemo(
    () => [...BASE_SHELVES, ...collectionNames(entries ?? []).map((name) => ({ value: `collection:${name}` as Shelf, label: name }))],
    [entries],
  );
  // A collection can disappear while selected (its last book removed): fall back to all books.
  const activeShelf = shelves.some((item) => item.value === shelf) ? shelf : "all";
  const visible = useMemo(() => filterAndSort(entries ?? [], activeShelf, deferredQuery, sort), [entries, activeShelf, deferredQuery, sort]);

  return (
    <Page>
      <PageHeader
        title="Library"
        subtitle={entries ? plural(entries.length, "book") : undefined}
        actions={
          <ButtonLink href="/add/" size="sm">
            <Plus aria-hidden className="size-4" />
            Add book
          </ButtonLink>
        }
      />
      {entries === undefined ? (
        <Spinner className="mx-auto mt-16 size-6 text-muted" label="Loading your library" />
      ) : entries.length === 0 ? (
        <EmptyLibrary />
      ) : (
        <>
          <div className="flex gap-2">
            <TextField
              label="Search your library"
              hideLabel
              type="search"
              placeholder="Search titles, authors, collections"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="min-w-0 flex-1"
            />
            <label className="relative flex shrink-0 items-center">
              <span className="sr-only">Sort by</span>
              <ArrowUpDown aria-hidden className="pointer-events-none absolute left-3.5 size-4 text-muted" />
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as SortKey)}
                className="h-12 max-w-40 appearance-none rounded-2xl border border-line bg-surface pr-4 pl-10 text-[15px] outline-none focus:border-accent"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <ShelfPicker shelves={shelves} active={activeShelf} entries={entries} onChange={setShelf} />

          {visible.length > 0 ? (
            <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {visible.map((entry) => (
                <BookCard key={entry.book.id} entry={entry} />
              ))}
            </ul>
          ) : (
            <EmptyState title={deferredQuery.trim() ? "No matching books" : "Nothing on this shelf yet"}>
              {deferredQuery.trim() ? "Try another word, or look on a different shelf." : "Books appear here as you read them."}
            </EmptyState>
          )}
        </>
      )}
    </Page>
  );
}

type ShelfPickerProps = {
  shelves: ReadonlyArray<{ value: Shelf; label: string }>;
  active: Shelf;
  entries: readonly LibraryEntry[];
  onChange: (shelf: Shelf) => void;
};

function ShelfPicker({ shelves, active, entries, onChange }: ShelfPickerProps) {
  return (
    <div role="group" aria-label="Shelves" className="-mx-4 my-5 flex gap-2 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 md:mx-0 md:flex-wrap md:px-0">
      {shelves.map((item) => {
        const count = entries.filter((entry) => matchesShelf(entry, item.value)).length;
        const isActive = item.value === active;
        return (
          <button
            key={item.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(item.value)}
            className={`flex h-10 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-medium whitespace-nowrap transition ${
              isActive ? "bg-ink text-bg" : "bg-surface-2 text-ink hover:bg-line"
            }`}
          >
            {item.label}
            <span className={isActive ? "opacity-70" : "text-muted"}>{count}</span>
          </button>
        );
      })}
    </div>
  );
}

export function EmptyLibrary() {
  const [isAdding, setIsAdding] = useState(false);

  const addSample = async () => {
    setIsAdding(true);
    try {
      await importSampleBook();
      toast("Added Alice's Adventures in Wonderland", { tone: "success" });
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <EmptyState
      icon={<LibraryBig aria-hidden className="size-6" />}
      title="Your library is empty"
      action={
        <>
          <ButtonLink href="/add/">
            <Plus aria-hidden className="size-4" />
            Add a book
          </ButtonLink>
          <Button variant="secondary" onClick={() => void addSample()} disabled={isAdding}>
            <Sparkles aria-hidden className="size-4" />
            {isAdding ? "Adding…" : "Add a free sample book"}
          </Button>
        </>
      }
    >
      Scan a book&apos;s barcode, search by title or author, or upload a PDF, EPUB or TXT file.
    </EmptyState>
  );
}
