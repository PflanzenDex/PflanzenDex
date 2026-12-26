import { accountAddress } from "@/shared/patterns/navigation/navigation/paths";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../calm-mode.de.json";

const ui = texts(table);

/**
 * What the page of an achievement topic shows while the quiet mode is on (US-ACH-08): the rows are not shown then, so the
 * page says why and leads to the switch (P-09, P-10).
 */
export function CalmNote() {
  return (
    <EmptyState
      title={ui("note.title")}
      description={ui("note.description")}
      action={{ label: ui("note.action"), to: accountAddress("settings") }}
    />
  );
}
