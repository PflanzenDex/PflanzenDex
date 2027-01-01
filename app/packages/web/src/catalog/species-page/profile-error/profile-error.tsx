import type { ReactNode } from "react";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import type { ApiError } from "../../../shared/data";
import table from "../species-page.de.json";

const t = texts(table);

/**
 * The error of a species that cannot be read, with the link to its tab (SG-NAV-09, P-10). A page of its own has no other
 * heading than this title (SG-STATE-01); beside a list the list's page owns the h1. In the side pane the card has no
 * padding (US-QS-32, DS-59), so the error brings its own. A walked page keeps its `head` with the steps above the error,
 * so the walk goes on (US-QS-34).
 */
export function ProfileError(
  props: { error: ApiError; pane: boolean; notes: ReactNode; head?: ReactNode } & Pick<
    ReturnType<typeof useParentBack>,
    "label" | "parent"
  >,
) {
  const state = (
    <Stack>
      {props.pane && props.notes}
      <EmptyState
        variant="error"
        level={props.pane || props.head ? 2 : 1}
        title={t("error.title")}
        description={refusalText(props.error)}
        action={{ label: props.label, to: props.parent, replace: true }}
      />
    </Stack>
  );
  if (!props.head) return <div className={props.pane ? "p-6" : undefined}>{state}</div>;
  return props.pane ? (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {props.head}
      <div className="p-6">{state}</div>
    </div>
  ) : (
    <Stack>
      {props.head}
      {state}
    </Stack>
  );
}
