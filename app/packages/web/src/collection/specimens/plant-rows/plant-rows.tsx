// The plants as check rows (SG-CTRL-02): each titled as in the Sammlung (SG-TYPE-08), its species and location on the meta
// line. The picker of the label page (US-BES-17) and of the batch page (US-BES-20).
import type { SpecimenCard } from "@pflanzendex/core";
import { CheckRow } from "@/shared/lists/check-row/check-row";
import { ROW_GROUP } from "@/shared/lists/grouped-list/row-classes";
import type { EntriesPaging } from "@/shared/patterns/responsive/entry-list/paging/paging";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { texts } from "@/shared/lib/text-rules/texts";
import { plantLines } from "../model/plant-lines/plant-lines";
import table from "./plant-rows.de.json";

const ui = texts(table);

export function PlantRows(props: {
  cards: readonly SpecimenCard[];
  isChosen: (card: SpecimenCard) => boolean;
  onToggle: (card: SpecimenCard) => void;
  /** While the choice is read or written, no row takes a tick. */
  disabled: boolean;
  pageSize: number;
  /** The server paging of the list; without it every card is shown. */
  paging?: EntriesPaging;
}) {
  return (
    <ScrollEntries
      items={props.cards}
      pageSize={props.pageSize}
      label={ui("list")}
      getKey={(card) => card.id}
      {...(props.paging === undefined ? {} : { paging: props.paging })}
      listClassName={ROW_GROUP}
      renderItem={(card) => {
        const { title, species } = plantLines(card);
        return (
          <CheckRow
            bare
            plain
            title={title}
            meta={
              <>
                {species}
                {species !== null && " · "}
                {card.location ?? ui("unknownLocation")}
              </>
            }
            checked={props.isChosen(card)}
            disabled={props.disabled}
            onChange={() => props.onToggle(card)}
          />
        );
      }}
    />
  );
}
