import type { ArchivedEntry } from "@pflanzendex/core";
import type { ApiError } from "@/shared/data";
import type { Held } from "@/shared/feedback/undo-row/use-undo";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { PLANTS_MODE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import { useParentBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import { ArchivedList } from "../archived-list/archived-list";
import table from "./archive-page.de.json";

const t = texts(table);

/**
 * The archive as a page of the Sammlung at `/collection/archive` (US-BES-07, US-QS-32, SG-NAV-04, issue 1855), opened from the
 * menu "Ansicht": one row per archived plant, each leading to the page of the plant. The chevron leads back to the Sammlung.
 * An archive with nothing in it keeps its page and says what the archive is for (P-09, P-10). A plant that was restored a
 * moment ago keeps its place with the undo (`held`, SG-FEED-03), also when it was the last one.
 */
export function ArchivePage(props: {
  entries: readonly ArchivedEntry[];
  held?: readonly Held<ArchivedEntry>[] | undefined;
  refusals?: Readonly<Record<string, ApiError>> | undefined;
  access?: PhotoAccess | undefined;
  onUndo?: ((e: ArchivedEntry) => void) | undefined;
}) {
  const parent = useParentBack("collection", "plant");
  const held = props.held ?? [];
  return (
    <FullView title={t("title")} back={{ label: parent.label, onBack: parent.onBack }}>
      {props.entries.length === 0 && held.length === 0 ? (
        <EmptyState
          level={2}
          title={t("empty.title")}
          description={t("empty.description")}
          action={{ label: t("empty.action"), to: PLANTS_MODE_ADDRESS, replace: true }}
        />
      ) : (
        <ArchivedList
          entries={props.entries}
          held={held}
          refusals={props.refusals ?? {}}
          access={props.access}
          {...(props.onUndo ? { onUndo: props.onUndo } : {})}
        />
      )}
    </FullView>
  );
}
