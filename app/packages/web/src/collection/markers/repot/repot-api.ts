import type { RepotPlan, RepotSign } from "@pflanzendex/core";
import {
  call,
  createWrite,
  currentTimeZone,
  type Response,
  type WriteOptions,
} from "../../../shared/data";
import { COLLECTION_KEY } from "../../specimens/hooks/use-collection";

type FetchFn = typeof fetch;

/**
 * The repot plan of a plant as the API answers it (US-BES-19, FR-BES-27): the plan itself and the switches. `hidden` while
 * the keeper switch "repot_planner" is off (no hints, observations or pots); `equipmentOff` while "equipment" is off.
 */
export type RepotPlanView = RepotPlan & {
  readonly specimenId: string;
  readonly status: "plant" | "cutting";
  readonly hidden: boolean;
  readonly equipmentOff: boolean;
};

/** The query of one plant's plan. It sits under the collection key, so a write there reloads it too (P-10). */
export const REPOT_PLAN_KEY = (specimenId: string) =>
  [...COLLECTION_KEY, "repot-plan", specimenId] as const;

/** The plan of one plant, derived live by the API for the keeper's local day (NFR-08). */
export async function loadRepotPlan(
  api: string,
  token: string,
  specimenId: string,
  fetchFn: FetchFn = fetch,
): Promise<Response<RepotPlanView>> {
  return call<RepotPlanView>(
    fetchFn,
    `${api}/specimens/${encodeURIComponent(specimenId)}/repot-plan?timeZone=${encodeURIComponent(currentTimeZone())}`,
    token,
  );
}

/** Ticks or clears one observation of a plant (US-BES-19); the repeat-guard key is the caller's (`options.key`, US-QS-03). */
export async function setRepotSign(
  api: string,
  token: string,
  input: { id: string; sign: RepotSign; ticked: boolean },
  options: WriteOptions,
): Promise<Response<unknown>> {
  return createWrite(api, token, options)(
    "POST",
    `/specimens/${encodeURIComponent(input.id)}/repot-signs`,
    { sign: input.sign, ticked: input.ticked, timeZone: currentTimeZone() },
  );
}

/** The equipment type "Topf", as the API names it (core `EQUIPMENT_TYPES`; the web does not import the equipment module). */
const POT_TYPE = "Pot";

/**
 * Records a pot (US-BES-19, DM-EQU-05) through the validating operation of the equipment (`POST /equipment`, the one that
 * "Gerät erfassen" uses, P-03): a name and the optional diameter in centimetres; what is unknown stays out (P-08). The
 * repeat-guard key is the caller's (`options.key`, US-QS-03).
 */
export async function recordPot(
  api: string,
  token: string,
  input: { name: string; diameterCm?: number },
  options: WriteOptions,
): Promise<Response<unknown>> {
  return createWrite(api, token, options)("POST", "/equipment", { type: POT_TYPE, ...input });
}
