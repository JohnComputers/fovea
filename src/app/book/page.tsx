import { Suspense } from "react";
import { Spinner } from "@/components/ui/Feedback";
import { BookDetailsScreen } from "@/features/book/BookDetailsScreen";

export const metadata = { title: "Book" };

export default function BookPage() {
  return (
    <Suspense fallback={<Spinner className="mx-auto mt-24 size-6 text-muted" label="Loading book" />}>
      <BookDetailsScreen />
    </Suspense>
  );
}
