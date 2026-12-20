import type { Specimen } from "@pflanzendex/core";
import {
  entityKey,
  type ApiError,
  type Response,
  type useRepeatKey,
} from "../../../../shared/data";
import {
  correctCatchDate,
  locateKey,
  markSpecimen,
  setLightZone,
  setSpecimenLocation,
} from "../../model/specimens-api";
import type { KeepField, KeepStep } from "./plan-keep";

type Keys = ReturnType<typeof useRepeatKey>;

/** What the setters need: the API, the keeper's token and the repeat guard that gives each write its key. */
export interface KeepContext {
  api: string;
  token: string;
  keys: Keys;
}

/** One setter under its own fresh key; the scope names the plant and the chosen value, as the single-field forms do. */
function send(
  { api, token, keys }: KeepContext,
  id: string,
  step: KeepStep,
): Promise<Response<Specimen>> {
  switch (step.field) {
    case "marker":
      return keys.run(
        (key) => markSpecimen(api, token, { id, marker: step.marker }, { key }),
        entityKey("specimen", id, `marker:${step.marker}`),
      );
    case "location":
      return keys.run(
        (key) => setSpecimenLocation(api, token, { id, locationId: step.locationId }, { key }),
        locateKey(id, step.locationId),
      );
    case "lightZone":
      return keys.run(
        (key) => setLightZone(api, token, { id, lightZoneId: step.lightZoneId }, { key }),
        entityKey("specimen", id, `zone:${step.lightZoneId ?? ""}`),
      );
    case "catchDate":
      return keys.run(
        (key) => correctCatchDate(api, token, { id, catchDate: step.catchDate }, { key }),
        entityKey("specimen", id, `catch-date:${step.catchDate}`),
      );
  }
}

/** The outcome of the setters: the plant as it is now, and, when one was refused, its error and the fields not saved yet. */
export type KeepResult =
  | { ok: true; latest: Specimen }
  | { ok: false; latest: Specimen; error: ApiError; open: readonly KeepField[] };

/**
 * Runs the setters of "Änderung sichern" one after the other (US-QS-03, #2461), each with its own fresh key, and stops at the
 * first refusal. `latest` is the plant after the steps that went through, so a second tap plans against it and sends only
 * what is left (P-10).
 */
export async function runKeep(
  context: KeepContext,
  saved: Specimen,
  steps: readonly KeepStep[],
): Promise<KeepResult> {
  let latest = saved;
  for (const [i, step] of steps.entries()) {
    const r = await send(context, saved.id, step);
    if (!r.ok)
      return { ok: false, latest, error: r.error, open: steps.slice(i).map((s) => s.field) };
    latest = r.value;
  }
  return { ok: true, latest };
}
