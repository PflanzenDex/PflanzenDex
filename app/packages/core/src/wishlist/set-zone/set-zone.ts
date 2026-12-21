import {
  appError,
  defineOperation,
  described,
  failed,
  idField,
  jsonSchemaOf,
  nullable,
  ok,
  shape,
} from "../../kernel";
import { titleOf } from "../candidates";
import type { WishChange, WishRow, WishStore } from "../types";

export interface WishSetZoneDependencies {
  readonly wishes: Pick<WishStore, "setZone">;
}

/** What "Ziel-Lichtzone ändern" did and what comes next (P-09, P-10): the wish with its new zone. */
export interface WishSetZoneResult extends WishChange {
  /** `changed` is `false` when the wish had this zone already and nothing was written. */
  readonly hint: { readonly text: string; readonly nextAction: string };
}

const ZONE = idField("targetZoneId");

/** The zone is always given: an id sets it, `null` clears it. A missing key is refused, not read as "clear" (P-03). */
const zoneField = described(
  (value: unknown) => (value === null ? null : ZONE(value)),
  () => nullable(jsonSchemaOf(ZONE) ?? {}),
);

const schema = shape({ wishId: idField("wishId"), targetZoneId: zoneField });

const ERROR = {
  not_found: "wish.not_found",
  not_open: "wish.not_open_for_zone",
  zone_unknown: "light_zone.not_found",
} as const;

function hintFor(wish: WishRow, changed: boolean): WishSetZoneResult["hint"] {
  const title = titleOf(wish);
  const unknown = wish.targetZoneId === null;
  return {
    text: !changed
      ? `„${title}“ hat diese Ziel-Lichtzone schon; es wurde nichts geändert.`
      : unknown
        ? `„${title}“ hat jetzt keine Ziel-Lichtzone mehr; sie ist unbekannt.`
        : `„${title}“ hat jetzt eine neue Ziel-Lichtzone.`,
    nextAction: unknown
      ? "Wähle eine Lichtzone 2 bis 4, damit der Wunsch bei der Platzfrage mitzählt."
      : "Die Wunschliste ordnet den Wunsch jetzt nach dieser Zone ein.",
  };
}

/**
 * Changes the target light zone of an open wish, or clears it with `null` (US-WUN-01, US-QS-32): only the zone is
 * written, every other field stays (P-10). Only an open wish (`status = wishlist`) changes: a bought or discarded wish
 * is refused with `wish.not_open_for_zone` and keeps its zone. A zone that does not exist, or belongs to another
 * account, is `light_zone.not_found` and the wish keeps its zone: no silent correction (P-03, P-04); a wish of another
 * account looks like an unknown one (`wish.not_found`). `targetZoneId` must be given, `null` means "unknown" (P-08).
 * Idempotent: the zone the wish has already answers `changed: false` and writes nothing; the same Idempotency-Key
 * replays the first answer (US-QS-03). Not offered to the AI client.
 */
export const wishSetZone = (deps: WishSetZoneDependencies) =>
  defineOperation({
    name: "wish.set_zone",
    schema,
    run: async ({ userId }, input) => {
      const answer = await deps.wishes.setZone(userId, input.wishId, input.targetZoneId);
      if (typeof answer === "string") return failed(appError(ERROR[answer]));
      return ok<WishSetZoneResult>({ ...answer, hint: hintFor(answer.wish, answer.changed) });
    },
  });
