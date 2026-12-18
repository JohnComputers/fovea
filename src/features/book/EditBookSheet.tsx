"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Controls";
import { Sheet } from "@/components/ui/Dialog";
import { toast } from "@/components/ui/Toast";
import { updateBook } from "@/lib/db/books";
import { errorMessage } from "@/lib/errors";
import type { Book } from "@/lib/types";

const MAX_TITLE_LENGTH = 300;

/** Authors are separated by semicolons, because names like "Tolkien, J. R. R." contain commas. */
export function parseAuthors(input: string): string[] {
  return input
    .split(/[;\n]/)
    .map((name) => name.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

type EditBookSheetProps = { book: Book; onClose: () => void };

/** Mounted only while open, so it always starts from the saved values. */
export function EditBookSheet({ book, onClose }: EditBookSheetProps) {
  const [title, setTitle] = useState(book.title);
  const [authors, setAuthors] = useState(book.authors.join("; "));
  const [error, setError] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);

  const save = async (event?: FormEvent) => {
    event?.preventDefault();
    const cleanTitle = title.replace(/\s+/g, " ").trim();
    if (!cleanTitle) {
      setError("Enter a title.");
      return;
    }
    if (cleanTitle.length > MAX_TITLE_LENGTH) {
      setError(`Keep the title under ${MAX_TITLE_LENGTH} characters.`);
      return;
    }
    setIsSaving(true);
    try {
      await updateBook(book.id, { title: cleanTitle, authors: parseAuthors(authors) });
      toast("Saved", { tone: "success" });
      onClose();
    } catch (saveError) {
      toast(errorMessage(saveError), { tone: "error" });
      setIsSaving(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Edit book"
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
      <form onSubmit={(event) => void save(event)} className="space-y-4">
        <TextField
          label="Title"
          value={title}
          maxLength={MAX_TITLE_LENGTH + 50}
          error={error}
          onChange={(event) => {
            setTitle(event.target.value);
            setError(undefined);
          }}
        />
        <TextField
          label="Author"
          value={authors}
          hint="Separate several authors with a semicolon (;)."
          onChange={(event) => setAuthors(event.target.value)}
        />
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}
