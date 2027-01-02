import { useId, useRef, useState } from "react";
import type { LightLocation } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button.with-write";
import { Label } from "@/shared/ui/label";
import { Select } from "@/shared/ui/select";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { refusalText } from "@/shared/lib/error-text";
import type { ApiError } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { Quiet } from "../../../specimens/cards/parts/parts";
import table from "./locate-control.de.json";
import { useClipped } from "./use-clipped";
import { useLocateChoice } from "./use-locate-choice";

const t = texts(table);

/** The refusal of the last write under the button, read at once; a key conflict carries "Hinweis schließen" (US-QS-03). */
function Refusal(props: { error: ApiError; onClose: () => void }) {
  const { error, onClose } = props;
  const dismiss = error.dismiss;
  return (
    <Banner
      variant="error"
      {...(dismiss
        ? {
            onDismiss: () => {
              dismiss();
              onClose();
            },
          }
        : {})}
    >
      {refusalText(error)}
    </Banner>
  );
}

/** Without any location the control says what to do first (P-09). */
function NoLocation(props: { onCreate: () => void }) {
  return (
    <Stack dense>
      <Quiet>{t("none")}</Quiet>
      <ControlRow>
        <Button type="button" variant="tinted" onClick={props.onCreate}>
          {t("manage")}
        </Button>
      </ControlRow>
    </Stack>
  );
}

/**
 * The select of the own locations: "Standort wählen …" stands first, for a plant that has none and a choice not yet made. A name
 * that the select clips (200 % text) is told in full in the line under it (`useClipped`, SG-TYPE-05).
 */
function LocationSelect(props: {
  id: string;
  label: string;
  /** The accessible name where the visible label is the word alone (it keeps the plant's name, WCAG 2.5.3). */
  name?: string | undefined;
  value: string;
  locations: readonly LightLocation[];
  onChange: (id: string) => void;
}) {
  const select = useRef<HTMLSelectElement>(null);
  const chosen = props.locations.find((s) => s.id === props.value)?.name ?? "";
  const clipped = useClipped(select, chosen);
  return (
    <Stack dense>
      <Label htmlFor={props.id}>{props.label}</Label>
      <Select
        ref={select}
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
      {clipped ? <Quiet className="break-words">{chosen}</Quiet> : null}
    </Stack>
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
  const state = useLocateChoice(locations, props.current);
  const { choice, chosen, same } = state;
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const id = useId();
  const reasonId = `${id}-reason`;
  useUnsavedInput(state.changed);
  if (locations.length === 0) return <NoLocation onCreate={props.onCreateLocation} />;
  const reason = state.reasonKey === null ? null : t(state.reasonKey);
  const label = t("labelFor", { name });
  return (
    <Stack dense>
      <LocationSelect
        id={id}
        label={props.plainLabel ? t("label") : label}
        name={props.plainLabel ? label : undefined}
        value={choice}
        locations={locations}
        onChange={state.pick}
      />
      <ControlRow>
        <Button
          type="button"
          {...(props.variant === "tinted" ? { variant: "tinted" as const } : {})}
          blocked={reason !== null}
          writing={props.busy}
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
      </ControlRow>
      {reason !== null && (
        <Quiet>
          <span id={reasonId}>{reason}</span>
        </Quiet>
      )}
      {refusal && <Refusal error={refusal} onClose={() => setRefusal(null)} />}
    </Stack>
  );
}
