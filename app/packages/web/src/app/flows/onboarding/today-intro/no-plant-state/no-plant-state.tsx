import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./no-plant-state.de.json";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";

const t = texts(table);

/**
 * "Heute" while the account has no plant (US-QS-32, F-0335, SG-STATE-01, P-08, P-09): the page does not know that nothing is
 * due or missing, because there is nothing to be due. It says what is missing, why, and offers the one filled action, the
 * first plant (`onCreate`: step 1 of the introduction). No count tile, no summary and no task stand beside it, and a zero is
 * not shown as an answer.
 */
export function NoPlantState(props: { onCreate: () => void }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <PageSections>
        <PageHeader large headingId="today-title" title={t("page.title")} />
        <EmptyState
          level={2}
          title={t("empty.title")}
          description={t("empty.line")}
          action={{ label: t("empty.action"), onClick: props.onCreate }}
        />
      </PageSections>
    </div>
  );
}
