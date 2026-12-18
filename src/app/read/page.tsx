import { Suspense } from "react";
import { Spinner } from "@/components/ui/Feedback";
import { ReaderScreen } from "@/features/reader/ReaderScreen";

export const metadata = { title: "Reading" };

export default function ReadPage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh items-center justify-center text-muted">
          <Spinner className="size-6" label="Opening book" />
        </div>
      }
    >
      <ReaderScreen />
    </Suspense>
  );
}
