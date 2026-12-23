import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { OPERATOR_HEADING } from "@/shared/patterns/navigation/nav-item";
import { OperatorRouteBody } from "@/account";
import { Stack } from "@/shared/patterns/layout/stack/stack";

/**
 * The route's fallback of "Betreiber" until its chunk is there (issue 2230): the title in the top bar below `lg` and in the
 * content from `md`, as the page puts it, then the body of the page's rows.
 */
export function OperatorRouteSkeleton() {
  return (
    <Stack fill>
      <PageHeader fallback title={OPERATOR_HEADING} />
      <OperatorRouteBody />
    </Stack>
  );
}
