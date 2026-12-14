import type { SensorView } from "@pflanzendex/core";
import { useChangeUndo } from "@/shared/feedback/change-line/use-change-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../equipment.de.json";
import { SensorCard, type Sensor } from "./sensor-card/sensor-card";
import { toTarget, valueOf, type Choice, type SensorTarget } from "./sensor-target";

const ui = texts(table);

export interface SensorActions {
  busy: boolean;
  /** Saves the place of a sensor; resolves with whether the server saved it (a refusal shows at the layer, P-10). */
  onTarget: (
    sensor: { id: string; name: string },
    target: { specimenId: string | null; locationId: string | null },
  ) => Promise<boolean>;
}

/**
 * The sensors and where each one sits (US-EQU-06): at a specimen, at a location or nowhere. The assignment is optional.
 * The layer that holds this list titles it, so the view renders no heading of its own: the title shows once (issue 2168,
 * SG-BASE-01). No sensor values are shown here; they are not part of equipment (FR-MON-07). The cards take their columns
 * from the width of the section, not the window: beside a 384 px pane the section is narrow and keeps one column
 * (US-QS-15, issue 1640). A saved assignment is shown once, at its card, as "Zugeordnet: <name> · Rückgängig" for the undo
 * window (`SensorCard`, SG-FEED-03); the live region says it (SG-FEED-04) and the line goes with the layer. The undo sets the
 * earlier place back through the same validating operation.
 */
export function SensorsView(props: { view: SensorView; actions: SensorActions }) {
  const { view, actions } = props;
  // What the undo of an assignment sets back is the place the sensor had.
  const changes = useChangeUndo<SensorTarget>();
  if (view.sensors.length === 0) return null;
  // The text depends on the choice only: an empty one reads "Nicht mehr zugeordnet", any other "Zugeordnet: <the name the
  // list showed>", so a place the data no longer lists never turns an assignment into a removal (P-10).
  const assign = async (s: Sensor, choice: Choice) => {
    // The place the sensor already has is no change: nothing is sent and nothing is announced.
    if (choice.value === valueOf(s.target)) return;
    const before = toTarget(valueOf(s.target));
    if (!(await actions.onTarget(s, toTarget(choice.value)))) return;
    const cleared = choice.value === "";
    const result = cleared ? ui("sensors.cleared") : ui("sensors.placed", { name: choice.name });
    // The live region says the saved assignment once, with the sensor's name; the write itself is quiet (`useLampActions`).
    // A removal says "ist nicht mehr zugeordnet", not "Zuordnung gesichert" (issue 2476).
    const said = ui(cleared ? "sensors.saidCleared" : "sensors.said", { name: s.name });
    changes.hold(s.id, before, { result, said });
  };
  return (
    <section className="@container flex min-w-0 flex-col">
      <ul className="m-0 grid list-none grid-cols-1 gap-3 p-0 @lg:grid-cols-2 @3xl:grid-cols-3">
        {view.sensors.map((s) => (
          <SensorCard
            key={s.id}
            sensor={s}
            view={view}
            busy={actions.busy}
            result={changes.resultOf(
              s.id,
              (before) => actions.onTarget(s, before),
              ui("sensors.undone", { name: s.name }),
            )}
            onAssign={(choice) => void assign(s, choice)}
          />
        ))}
      </ul>
    </section>
  );
}
