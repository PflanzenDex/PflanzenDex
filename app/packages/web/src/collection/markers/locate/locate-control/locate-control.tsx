import { useId, useState } from "react";
import type { LightLocation } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { Select } from "@/shared/ui/select";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { refusalText } from "@/shared/lib/error-text";
import type { ApiError } from "@/shared/data";
import { Actions, Quiet } from "../../../specimens/cards/parts/parts";

/** The refusal of the last write under the button, read at once; a key conflict carries "Hinweis schließen" (US-QS-03). */
function Refusal(props: { error: ApiError; onClose: () => void }) {
  const { error, onClose } = props;
  const dismiss = error.dismiss;
  return (
    <p role="alert" className="mt-2 text-sm text-destructive">
      {refusalText(error)}
      <RefusalClose
        error={
          dismiss
            ? {
                dismiss: () => {
                  dismiss();
                  onClose();
                },
              }
            : null
        }
      />
    </p>
  );
}

/** Without any location the control says what to do first (P-09). */
function NoLocation(props: { onCreate: () => void }) {
  return (
    <>
      <Quiet>
        Du hast noch keinen Standort angelegt. Lege zuerst in der Sammlung unter „Standorte
        verwalten“ einen Standort an.
      </Quiet>
      <Actions>
        <Button type="button" variant="tinted" onClick={props.onCreate}>
          Standorte verwalten
        </Button>
      </Actions>
    </>
  );
}

/**
 * Sets the location of a specimen (US-PHA-03, the action behind the hint "Standort fehlt"). The location is chosen from
 * the account's own locations, never typed (FR-PHA-03). Without any location the control says what to do first (P-09).
 * `onLocate` may resolve with the refusal of the write: it shows under the button with the German text of its code
 * (US-QS-32, P-10, never as a toast), and a key conflict carries "Hinweis schließen" (US-QS-03). A caller that shows the
 * refusal itself returns nothing.
 */
export function LocateControl(props: {
  specimenName: string;
  locations: readonly LightLocation[];
  busy: boolean;
  onLocate: (locationId: string, success: string) => Promise<ApiError | null> | undefined;
  onCreateLocation: () => void;
  /**
   * The role of "Standort setzen": filled (the default) where it is the one action of its view, `tinted` where the view has
   * a filled action of its own already, as the page of a plant has ("Messen"; SG-BTN-02).
   */
  variant?: "default" | "tinted";
}) {
  const { specimenName: name, locations } = props;
  const [choice, setChoice] = useState("");
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const id = useId();
  if (locations.length === 0) return <NoLocation onCreate={props.onCreateLocation} />;
  const chosen = locations.find((s) => s.id === choice);
  return (
    <>
      <div className="mt-2 grid gap-2">
        <Label htmlFor={id}>{`Standort für „${name}“`}</Label>
        <Select id={id} value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value="">Standort wählen …</option>
          {locations.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
      </div>
      <Actions>
        <Button
          type="button"
          {...(props.variant === "tinted" ? { variant: "tinted" as const } : {})}
          disabled={!chosen || props.busy}
          aria-label={`Standort setzen: ${name}`}
          onClick={() => {
            if (!chosen) return;
            setRefusal(null);
            const done = props.onLocate(
              chosen.id,
              `„${name}“ steht jetzt am Standort „${chosen.name}“.`,
            );
            if (done) void done.then(setRefusal);
          }}
        >
          Standort setzen
        </Button>
      </Actions>
      {refusal && <Refusal error={refusal} onClose={() => setRefusal(null)} />}
    </>
  );
}
