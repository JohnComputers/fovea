"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Controls";
import { Sheet } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/Toast";
import { listCollections, setCollections } from "@/lib/db/books";
import { errorMessage } from "@/lib/errors";
import type { Book } from "@/lib/types";

const MAX_NAME_LENGTH = 40;

type CollectionsSheetProps = { book: Book; onClose: () => void };

/** Picks which of your collections (shelves you name yourself) a book belongs to. Mounted only while open. */
export function CollectionsSheet({ book, onClose }: CollectionsSheetProps) {
  const existing = useLiveQuery(() => listCollections(), []);
  const [selected, setSelected] = useState<string[]>(book.collections);
  const [added, setAdded] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const names = Array.from(new Set([...(existing ?? []), ...book.collections, ...added])).sort((a, b) => a.localeCompare(b));

  const toggle = (collection: string) =>
    setSelected((current) => (current.includes(collection) ? current.filter((item) => item !== collection) : [...current, collection]));

  const addNew = (event: FormEvent) => {
    event.preventDefault();
    const clean = name.replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
    if (!clean) return;
    const match = names.find((item) => item.toLowerCase() === clean.toLowerCase()) ?? clean;
    if (!names.includes(match)) setAdded((current) => [...current, match]);
    if (!selected.includes(match)) setSelected((current) => [...current, match]);
    setName("");
  };

  const save = async () => {
    setIsSaving(true);
    try {
      await setCollections(book.id, selected);
      onClose();
    } catch (error) {
      toast(errorMessage(error), { tone: "error" });
      setIsSaving(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Collections"
      description="Group books into your own shelves, like “Holiday reads” or “Book club”."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={isSaving}>
            {isSaving ? "Saving…" : "Save"}
          </Button>
        </>
      }
    >
      {names.length > 0 && (
        <ul className="-mx-2 mb-4">
          {names.map((collection) => (
            <li key={collection}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-surface-2">
                <input
                  type="checkbox"
                  className="size-5 accent-accent"
                  checked={selected.includes(collection)}
                  onChange={() => toggle(collection)}
                />
                <span className="min-w-0 flex-1 truncate">{collection}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={addNew} className="flex items-end gap-2">
        <TextField
          label="New collection"
          placeholder="Name"
          value={name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(event) => setName(event.target.value)}
          className="min-w-0 flex-1"
        />
        <Button type="submit" variant="secondary" disabled={!name.trim()} className="h-12">
          <Plus aria-hidden className="size-4" />
          Add
        </Button>
      </form>
    </Sheet>
  );
}
