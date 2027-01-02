import type { TreatmentListRow } from "@pflanzendex/core";
import { keepTogether, overdueChip } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { pushedPageLink } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { dateText } from "../../../shared/text";
import table from "../treatment-page.de.json";

const ui = texts(table);

/** What one open treatment is (US-BEH-02): the plant, with the way to its page, the reason, the agent, the date and the status. */
export function TreatmentFacts({ row }: { row: TreatmentListRow }) {
  const plant = pushedPageLink("collection", "plant", row.specimenId);
  return (
    <GroupedList>
      <GroupedRow
        title={ui("plant")}
        value={row.specimenName}
        to={plant.to}
        linkState={plant.state}
      />
      <GroupedRow title={ui("reason")} value={row.reason} />
      <GroupedRow title={ui("agent")} value={row.agent ?? ui("noAgent")} />
      <GroupedRow title={ui("due")} value={dateText(row.dueAt)} />
      <GroupedRow
        title={ui("status")}
        value={overdueChip(row.status.text) ?? keepTogether(row.status.text)}
      />
    </GroupedList>
  );
}
