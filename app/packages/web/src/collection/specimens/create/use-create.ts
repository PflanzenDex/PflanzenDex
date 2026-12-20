import { useCallback, useState } from "react";
import type { LightZone, Species, Specimen } from "@pflanzendex/core";
import {
  createKey,
  REFERENCE_STALE_TIME,
  releaseRepeatKey,
  useRequest,
  useRepeatKey,
} from "../../../shared/data";
import { ZONES_KEY, loadZones } from "../../../light";
import { describeConflict } from "@/shared/data/write-action/conflict/describe-saved";
import type { ApiError } from "../../../shared/data";
import type { CreateInput } from "./create-input";
import { useKeepPlant } from "./create-keep/use-keep-plant";
import { createSpecimen } from "../model/specimens-api";
import { SIGN_IN, type Token } from "../hooks/use-collection";
import { texts } from "@/shared/lib/text-rules/texts";
import type { Say } from "@/shared/platform/announcer/use-say";
import table from "./create-form/create-form.de.json";

const tx = texts(table);
const CUTTING_STATUS = "cutting" as const;

/** What the page says after a specimen was created (US-BES-02, US-BES-04): one text for the live region, nothing inserted above the list. */
export function createdText(specimen: Specimen): string {
  const cutting = specimen.status === CUTTING_STATUS;
  const head = tx(cutting ? "cutting" : "plant", { name: specimen.name });
  const cuttingLight = cutting ? tx("cuttingLight") : "";
  const location = specimen.locationId === null ? tx("unknownLocation") : "";
  return head + cuttingLight + location;
}

/** The keeper's words for a plant that a key conflict saved: its name (US-QS-03). */
const describeCreated = (saved: unknown): string => (saved as Specimen).name;

/**
 * State and action for creating a specimen of the chosen species (US-BES-02, US-BES-03). After success the page reloads
 * (`after`), the result is said to the live region (`say`, DS-54, US-QS-32) and the caller learns that the creation is complete and gets the new
 * specimen (US-WUN-05 links it to its wish).
 */
export function useCreate(
  api: string,
  token: Token,
  newSpecies: Species | null,
  on: { after: () => void; completed: (specimen: Specimen) => void; say: Say },
) {
  const [created, setCreated] = useState<Specimen | null>(null);
  const keys = useRepeatKey();
  const { after, completed, say } = on;
  const zones = useZones(api, token, !!newSpecies);
  // The create is complete: said, the list reloads and the caller learns the plant (after a send and after a kept change).
  const finish = useCallback(
    (specimen: Specimen) => {
      say(createdText(specimen));
      setCreated(specimen);
      after();
      completed(specimen);
    },
    [after, completed, say],
  );
  const send = useCallback(
    async (input: CreateInput): Promise<ApiError | null> => {
      const t = await token();
      if (!t || !newSpecies) return SIGN_IN;
      const r = await keys.run(
        (key) => createSpecimen(api, t, { speciesId: newSpecies.id, ...input }, { key }),
        // A create: the operation only, the species and the form are the body (US-QS-03).
        createKey("specimen", "create"),
      );
      if (!r.ok) return describeConflict(r.error, describeCreated);
      finish(r.value);
      return null;
    },
    [api, token, newSpecies, finish, keys],
  );
  const { keep, forget } = useKeepPlant(api, token, finish);
  // Dismissing the conflict banner frees the create key, so the next send is a new specimen (US-QS-03).
  const dismissRefusal = useCallback(() => {
    forget();
    releaseRepeatKey(createKey("specimen", "create"));
  }, [forget]);
  return { created, send, keep, zones, dismissRefusal };
}

/**
 * The own light zones for the zone field of the create form; loaded only while the form is open (US-LIC-02). They share
 * the copy of the zones with the light page and the other screens (issue 1244), refreshed by writes of the light data.
 */
export function useZones(api: string, token: Token, enabled: boolean) {
  const request = useRequest({
    queryKey: ZONES_KEY,
    token,
    enabled,
    staleTime: REFERENCE_STALE_TIME,
    load: (t: string) => loadZones(api, t),
  });
  return {
    items: request.value ?? ([] as readonly LightZone[]),
    failed: request.status === "error",
  };
}
