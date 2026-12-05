import { useId, useState } from "react";
import type { LightLocation } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { Select } from "@/shared/ui/select";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { refusalText } from "@/shared/lib/error-text";
import type { ApiError } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { Actions, Quiet } from "../../../specimens/cards/parts/parts";
import table from "./locate-control.de.json";

const t = texts(table);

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
      <Quiet>{t("none")}</Quiet>
      <Actions>
        <Button type="button" variant="tinted" onClick={props.onCreate}>
          {t("manage")}
        </Button>
      </Actions>
    </>
  );
}

/** The id the select starts on (SG-FORM-04): the current location by its name, else the only location of the account, else none. */
function startChoice(
  locations: readonly LightLocation[],
  current: string | null | undefined,
): string {
  const here = current ? locations.find((s) => s.name === current) : undefined;
  if (here) return here.id;
  return !current && locations.length === 1 ? (locations[0]?.id ?? "") : "";
}

/** The select of the own locations: "Standort wählen …" stands first, for a plant that has none and a choice not yet made. */
function LocationSelect(props: {
  id: string;
  label: string;
  /** The accessible name where the visible label is the word alone (it keeps the plant's name, WCAG 2.5.3). */
  name?: string | undefined;
  value: string;
  locations: readonly LightLocation[];
  onChange: (id: string) => void;
}) {
  return (
    <div className="mt-2 grid gap-2">
      <Label htmlFor={props.id}>{props.label}</Label>
      <Select
        id={props.id}
        value={props.value}
        {...(props.name ? { "aria-label": props.name } : {})}
        onChange={(e) => props.onChange(e.target.value)}
      >
        <option value="">{t("choose")}</option>
        {props.locations.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </Select>
    </div>
  );
}

/**
 * Sets the location of a specimen (US-PHA-03, the action behind the hint "Standort fehlt"). The location is chosen from
 * the account's own locations, never typed (FR-PHA-03). Without any location the control says what to do first (P-09).
 * The select starts on the current location (`current`, its name) or on the only location there is, so it never reads "Standort
 * wählen …" while the plant has one (issue 1889, F-0042); "Standort setzen" waits until the choice is another location and says
 * so in a line the button names (SG-BTN-05).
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
  /** The name of the location the specimen stands at now; `null` or absent when it has none. */
  current?: string | null | undefined;
  /**
   * The label is the word "Standort" alone, where the page already names the plant (its title); the accessible name keeps it
   * (issue 1967, F-0196). Without it the label names the plant, as on a card among others.
   */
  plainLabel?: boolean;
  /**
   * The role of "Standort setzen": filled (the default) where it is the one action of its view, `tinted` where the view has
   * a filled action of its own already, as the page of a plant has ("Messen"; SG-BTN-02).
   */
  variant?: "default" | "tinted";
}) {
  const { specimenName: name, locations } = props;
  const [choice, setChoice] = useState(() => startChoice(locations, props.current));
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const id = useId();
  const reasonId = `${id}-reason`;
  if (locations.length === 0) return <NoLocation onCreate={props.onCreateLocation} />;
  const chosen = locations.find((s) => s.id === choice);
  const same = chosen !== undefined && chosen.name === props.current;
  const reason = chosen === undefined ? t("reasonNone") : same ? t("reasonSame") : null;
  const label = t("labelFor", { name });
  return (
    <>
      <LocationSelect
        id={id}
        label={props.plainLabel ? t("label") : label}
        name={props.plainLabel ? label : undefined}
        value={choice}
        locations={locations}
        onChange={setChoice}
      />
      <Actions>
        <Button
          type="button"
          {...(props.variant === "tinted" ? { variant: "tinted" as const } : {})}
          disabled={reason !== null || props.busy}
          {...(reason === null ? {} : { "aria-describedby": reasonId })}
          aria-label={t("setLabel", { name })}
          onClick={() => {
            if (!chosen || same) return;
            setRefusal(null);
            const done = props.onLocate(chosen.id, t("done", { name, place: chosen.name }));
            if (done) void done.then(setRefusal);
          }}
        >
          {t("set")}
        </Button>
      </Actions>
      {reason !== null && (
        <Quiet>
          <span id={reasonId}>{reason}</span>
        </Quiet>
      )}
      {refusal && <Refusal error={refusal} onClose={() => setRefusal(null)} />}
    </>
  );
}
