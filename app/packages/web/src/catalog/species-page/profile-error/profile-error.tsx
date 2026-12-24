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
 * padding (US-QS-32, DS-59), so the error brings its own.
 */
export function ProfileError(
  props: { error: ApiError; pane: boolean; notes: ReactNode } & Pick<
    ReturnType<typeof useParentBack>,
    "label" | "parent"
  >,
) {
  return (
    <div className={props.pane ? "p-6" : undefined}>
      <Stack>
        {props.pane && props.notes}
        <EmptyState
          variant="error"
          level={props.pane ? 2 : 1}
          title={t("error.title")}
          description={refusalText(props.error)}
          action={{ label: props.label, to: props.parent, replace: true }}
        />
      </Stack>
    </div>
  );
}
