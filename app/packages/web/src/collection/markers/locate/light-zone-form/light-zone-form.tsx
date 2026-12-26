import { entityKey, useRepeatKey } from "@/shared/data";
import { useCallback, useState } from "react";
import { type Control } from "react-hook-form";
import type { LightZone, SpecimenCard } from "@pflanzendex/core";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormRoot,
  useFieldForm,
} from "@/shared/ui/form";
import { Select } from "@/shared/ui/select";
import type { ApiError } from "../../../../shared/data";
import { loadCard } from "../../../specimens/cards/cards-api";
import { PlantTask, ErrorNotice } from "../../../specimens/cards/parts/parts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { FormBar } from "@/shared/ui/form-bar";
import { useZones } from "../../../specimens/create/use-create";
import { SIGN_IN, type Token } from "../../../specimens/hooks/use-collection";
import { refusalText } from "@/shared/lib/error-text";
import { setLightZone } from "../../../specimens/model/specimens-api";
import { zoneText } from "../../../specimens/model/text";
import { zoneLabel } from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Say } from "@/shared/platform/announcer/use-say";
import table from "./light-zone-form.de.json";

type ZoneFields = { lightZoneId: string };

const tx = texts(table);

/** The id of the form; the bar of its sheet submits it through the `form` attribute (SG-SHEET-04). */
const FORM_ID = "light-zone-form";
/** The status of a cutting, compared as a value (FR-QG-12). */
const CUTTING_STATUS = "cutting" as const;
/** The light zone source of a zone that the keeper set on the plant (FR-LIC-02). */
const SPECIMEN_SOURCE = "specimen" as const;

/** What the keeper sees after clearing: which zone applies again, from the freshly loaded card (P-09, P-08). */
async function derivedText(api: string, token: string, id: string, name: string): Promise<string> {
  const head = tx("removedHead", { name });
  // The card of the one specimen, read again after the write: the zone that applies now (US-LIC-02).
  const r = await loadCard(api, token, id);
  const card = r.ok ? r.value : undefined;
  if (!card) return tx("removedReload", { head });
  if (!card.lightZone) return tx("removedUnknown", { head, next: tx("unknownNext") });
  return tx("removedDerived", { head, zone: zoneText(card) });
}

const setText = (card: SpecimenCard, zone: LightZone): string =>
  tx("set", {
    name: card.name,
    zone: zoneLabel(zone.name),
    effect: tx(card.status === CUTTING_STATUS ? "setCutting" : "setPlant"),
  });

/**
 * State and action for the own light zone of an existing specimen (US-LIC-02, US-BES-04). A zone is set or changed
 * with its ID; `null` clears it and the message names the zone that applies again (P-09). After success the page
 * reloads (`after`); a refusal stays in the form (P-10).
 */
export function useLightZone(api: string, token: Token, after: () => void, say: Say) {
  const [open, setOpen] = useState<SpecimenCard | null>(null);
  const keys = useRepeatKey();
  const zones = useZones(api, token, !!open);

  const send = useCallback(
    async (lightZoneId: string | null): Promise<ApiError | null> => {
      const t = await token();
      if (!t || !open) return SIGN_IN;
      const r = await keys.run(
        (key) => setLightZone(api, t, { id: open.id, lightZoneId }, { key }),
        entityKey("specimen", open.id, `zone:${lightZoneId ?? ""}`),
      );
      if (!r.ok) return r.error;
      const zone = zones.items.find((z) => z.id === lightZoneId);
      say(zone ? setText(open, zone) : await derivedText(api, t, open.id, open.name));
      setOpen(null);
      after();
      return null;
    },
    [api, token, open, zones.items, after, say, keys],
  );

  return { open, send, setOpen, zones };
}

/** The id of the own zone of the card (empty when the zone is derived). The card names the zone, not its id. */
const ownZoneId = (card: SpecimenCard, zones: readonly LightZone[]): string =>
  card.lightZoneSource === SPECIMEN_SOURCE
    ? (zones.find((z) => z.name === card.lightZone)?.id ?? "")
    : "";

/** The select of the own zones; the empty option clears the own zone (derived again). */
function ZoneSelect(props: { control: Control<ZoneFields>; zones: readonly LightZone[] }) {
  return (
    <FormField
      control={props.control}
      name="lightZoneId"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{tx("label")}</FormLabel>
          <FormControl>
            <Select {...field}>
              <option value="">{tx("derive")}</option>
              {props.zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {zoneLabel(z.name)}
                </option>
              ))}
            </Select>
          </FormControl>
          <FormDescription>{tx("hint")}</FormDescription>
        </FormItem>
      )}
    />
  );
}

/**
 * Set, change or clear the own light zone of an existing specimen (US-LIC-02, US-BES-04). The zone is chosen from the
 * own zones, never typed. "Aus Standort und Art ableiten" clears it; the form says which zone applies now.
 */
export function LightZoneForm(props: {
  state: Pick<ReturnType<typeof useLightZone>, "send" | "setOpen" | "zones"> & {
    open: SpecimenCard;
  };
  /** The question "Eingabe verwerfen?" is up (SG-FORM-06). */
  asking?: boolean;
}) {
  const { open: card, send, setOpen, zones } = props.state;
  const [error, setError] = useState<ApiError | null>(null);
  const form = useFieldForm<ZoneFields>({ values: { lightZoneId: ownZoneId(card, zones.items) } });
  useUnsavedInput(form.formState.isDirty);
  const submit = form.handleSubmit(async ({ lightZoneId }) =>
    setError(await send(lightZoneId === "" ? null : lightZoneId)),
  );
  return (
    <PlantTask
      title={tx("title")}
      name={card.name}
      scientific={card.speciesLatinName}
      quiet={tx("quiet", {
        zone: zoneText(card),
        rule: tx(card.status === CUTTING_STATUS ? "quietCutting" : "quietPlant"),
      })}
      onClose={() => setOpen(null)}
      asking={props.asking}
      editsStored
    >
      {zones.failed && (
        <ErrorNotice>
          <p>{tx("zonesFailed")}</p>
        </ErrorNotice>
      )}
      <Form {...form}>
        <FormRoot id={FORM_ID} onSubmit={submit} aria-label={tx("form")}>
          <Stack>
            <ZoneSelect control={form.control} zones={zones.items} />
            {error && (
              <ErrorNotice>
                <p>{refusalText(error)}</p>
              </ErrorNotice>
            )}
            <FormBar
              formId={FORM_ID}
              confirmName={tx("submitName")}
              pending={form.formState.isSubmitting}
              needsNetwork
            >
              {tx("submit")}
            </FormBar>
          </Stack>
        </FormRoot>
      </Form>
    </PlantTask>
  );
}
