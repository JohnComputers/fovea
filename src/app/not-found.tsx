import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Feedback";
import { Page } from "@/components/ui/Page";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <Page>
      <EmptyState title="This page doesn't exist" action={<ButtonLink href="/">Go home</ButtonLink>}>
        The link may be broken or out of date.
      </EmptyState>
    </Page>
  );
}
