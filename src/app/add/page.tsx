import { Suspense } from "react";
import { Spinner } from "@/components/ui/Feedback";
import { AddBookScreen } from "@/features/add/AddBookScreen";

export const metadata = { title: "Add a book" };

export default function AddPage() {
  return (
    <Suspense fallback={<Spinner className="mx-auto mt-24 size-6 text-muted" label="Loading" />}>
      <AddBookScreen />
    </Suspense>
  );
}
