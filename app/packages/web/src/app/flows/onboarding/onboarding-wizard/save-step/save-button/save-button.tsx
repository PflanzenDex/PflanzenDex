import type { MouseEventHandler, ReactNode } from "react";
import { Button } from "@/shared/ui/button.with-write";
import { BUSY_LOOK } from "@/shared/lib/utils";
import type { useFirstPlant } from "../../use-first-plant";

/** What the button reads of the first-plant flow: the save and the three things it waits for. */
type Flow = Pick<
  ReturnType<typeof useFirstPlant>,
  "save" | "saving" | "zones" | "zonesError" | "marker"
>;

/**
 * The save of the first-plant steps (US-QS-03, US-ONB-01). It cannot run while the zones or the marker rule of the species
 * are read, or while the save runs (the press then does nothing). The button is `aria-disabled`, not `disabled`: it keeps
 * the keyboard focus (PF-045). While the wait is a load or the save itself it shows the spinner of every pending button and
 * `aria-busy`, so a press that is ignored is seen to wait and never a silent no-op (P-10). Waiting for zones that failed is
 * not busy: the zone block shows that reason with its retry. It writes at once, so offline it is inactive (US-QS-30).
 */
export function SaveButton(props: {
  f: Flow;
  onMouseDown?: MouseEventHandler<HTMLButtonElement> | undefined;
  children: ReactNode;
}) {
  const { f } = props;
  const waiting = f.zones === null || f.marker.rule === null;
  return (
    <Button
      type="button"
      needsNetwork
      blocked={waiting}
      pending={f.saving || (waiting && !f.zonesError)}
      writing={f.saving}
      className={BUSY_LOOK}
      onMouseDown={props.onMouseDown}
      onClick={() => void f.save()}
    >
      {props.children}
    </Button>
  );
}
