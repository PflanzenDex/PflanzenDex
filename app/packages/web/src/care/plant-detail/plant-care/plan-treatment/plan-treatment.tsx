import { useRef, useState } from "react";
import { useReturnFocus } from "@/shared/feedback/undo-row/use-undo";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useLayerLeave } from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";
import { Button } from "@/shared/ui/button";
import { keepFieldWhilePressed } from "@/shared/ui/form.keep-focus";
import { texts } from "@/shared/lib/text-rules/texts";
import { useInvalidate } from "../../../../shared/data";
import { TREATMENTS } from "../../../shared/api/query-keys";
import { RefusalAlert, StatusNote } from "../../../shared/notices/notices";
import { usePlanning } from "../../../treatments/planning/planning";
import { useTermSuggestions } from "../../../treatments/treatment-form/term-suggestions";
import { TreatmentForm } from "../../../treatments/treatment-form/treatment-form";
import table from "../plant-care.de.json";

const ui = texts(table);

/**
 * "Behandlung planen" for this plant, ticked at the start (US-BEH-01): the form closes after a save. "Planen abbrechen"
 * discards what was typed, so it goes through the guard of the page and asks first (SG-FORM-06). The focus that sat on a
 * part of the form, or on the question, goes back to the button (WCAG 2.4.3).
 */
export function PlanTreatment(props: {
  api: string;
  token: () => Promise<string | undefined>;
  specimen: { id: string; name: string };
}) {
  const { api, token, specimen } = props;
  const [open, setOpen] = useState(false);
  // Read only once the form is asked for: a plant page that is only looked at loads nothing for it.
  const suggestions = useTermSuggestions(api, token, open);
  const planning = usePlanning(api, token, useInvalidate(TREATMENTS));
  const leave = useLayerLeave();
  const toggle = useRef<HTMLButtonElement>(null);
  useReturnFocus(open, toggle);
  const send: typeof planning.send = async (input) => {
    const ok = await planning.send(input);
    if (ok) setOpen(false);
    return ok;
  };
  return (
    <Stack dense>
      {planning.message ? <StatusNote>{planning.message}</StatusNote> : null}
      {planning.error ? <RefusalAlert error={planning.error} /> : null}
      {open ? (
        <TreatmentForm
          specimens={[specimen]}
          chosen={[specimen.id]}
          suggestions={suggestions}
          running={planning.running}
          onSend={send}
        />
      ) : null}
      <Button
        ref={toggle}
        type="button"
        variant={open ? "plain" : "tinted"}
        aria-expanded={open}
        onMouseDown={keepFieldWhilePressed}
        onClick={() => (open ? leave(() => setOpen(false)) : setOpen(true))}
      >
        {open ? ui("planCancel") : ui("plan")}
      </Button>
    </Stack>
  );
}
