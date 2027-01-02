import type { SharedVariegationEvent } from "@pflanzendex/core";
import { VARIEGATION_TYPE_NAME } from "@/care";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { dateText } from "../invite-card/invite-card";
import table from "../../social.de.json";

const tx = texts(table);

type Plant = {
  id: string;
  name: string;
  // `undefined` for a plant without events, and for an answer kept offline before the field existed.
  variegationEvents?: readonly SharedVariegationEvent[] | undefined;
};

/**
 * The variegation history of shared plants as a friend sees it (US-VAR-07, US-SOZ-04, owner decision 2026-12-31): for each
 * plant with events one group named after it, with the type and the date of every event, newest first. Nothing else: no
 * note, no photo. A friend's collection and "So sehen Freunde dich" show this one list, from the one projection.
 */
export function VariegationHistory(props: { plants: readonly Plant[]; level: 2 | 3 | 4 }) {
  return (
    <>
      {props.plants.map((plant) =>
        plant.variegationEvents?.length ? (
          <GroupedList
            key={plant.id}
            label={plant.name}
            secondary={tx("variegation.history")}
            level={props.level}
          >
            {plant.variegationEvents.map((event, index) => (
              <GroupedRow
                // Two events of one day and type are possible and alike; the order of the answer is stable.
                key={`${event.date}-${event.type}-${index}`}
                title={VARIEGATION_TYPE_NAME[event.type]}
                value={dateText(`${event.date}T12:00:00`)}
              />
            ))}
          </GroupedList>
        ) : null,
      )}
    </>
  );
}
