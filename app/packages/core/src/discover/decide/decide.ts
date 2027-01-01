// Decision on a suggestion (US-ENT-04): Yes puts the species on the wishlist, No keeps it there as discarded, Later
// puts it off (a postponement, US-ENT-12, no wish). The wish takes its values from the suggestion the server derives
// itself (P-01, P-03): the client names only the species and the decision, so a made-up card cannot be written.
import {
  choiceField,
  appError,
  defineOperation,
  failed,
  localToday,
  MATCH_ANSWER_LATER,
  ok,
  shape,
  textField,
  timeZoneField,
} from "../../kernel";
import { wishNameKey, type WishStore } from "../../wishlist";
import { candidatesFor } from "../suggestions/suggestions";
import type { SuggestionsDependencies } from "../suggestions";
import type { PostponementStore } from "../postponement";
import { suggestedCard, wishValuesOf } from "./wish-of";

export interface DecideDependencies extends Omit<SuggestionsDependencies, "wishes"> {
  readonly wishes: Pick<WishStore, "open" | "bought" | "discarded" | "create">;
  readonly postponements: Pick<PostponementStore, "postpone">;
  readonly clock: () => Date;
}

export interface DecideResult {
  readonly decision: "yes" | "no" | "later";
  /** False only when the species had a wish already: nothing was written (FR-WUN-06). */
  readonly saved: boolean;
}

/** The input of `discover.decide` (also the content of a `discover_decision` draft, US-ENT-08). */
export const discoverDecideSchema = shape({
  species: textField("species", { min: 1, max: 200 }),
  decision: choiceField("decision", ["yes", "no", "later"] as const),
  timeZone: timeZoneField("timeZone"),
});

/**
 * The content of a `discover_decision` draft (US-ENT-08, US-ENT-12): "yes" or "no" only. A postponement is never stored
 * by an adopted draft, because the app names none for it; "later" is saved by `discover.decide` on the write path only.
 * Checked when the draft is proposed and again when the keeper adopts it, so an old draft cannot slip through either.
 */
export const discoverDecisionDraftSchema = shape({
  species: textField("species", { min: 1, max: 200 }),
  decision: choiceField("decision", ["yes", "no"] as const),
  timeZone: timeZoneField("timeZone"),
});

/**
 * `discover.decide` (US-ENT-04, US-ENT-12). Assumptions, decided by the PO: the "catalog reference" of the wish is the Latin
 * name (the wish has no species column yet; the name key makes it unique, FR-WUN-06); its other values come from
 * `wishValuesOf`. A species that already has a wish of any status gets no second one (`saved: false`); a species that is
 * not among the account's suggestions is refused with `discover.not_suggested`. A Later records one postponement per
 * species (the same record counts one more time and takes the new moment).
 */
export const discoverDecide = (deps: DecideDependencies) =>
  defineOperation({
    name: "discover.decide",
    schema: discoverDecideSchema,
    run: async ({ userId }, input) => {
      const account = await candidatesFor(deps, userId, input.timeZone);
      const key = wishNameKey(input.species);
      const found = suggestedCard(account, input.species);
      if (found === "already_wished")
        return ok<DecideResult>({ decision: input.decision, saved: false });
      if (found === "not_suggested") return failed(appError("discover.not_suggested"));
      if (input.decision === MATCH_ANSWER_LATER) {
        await deps.postponements.postpone(userId, {
          name: found.species,
          nameKey: key,
          at: deps.clock(),
        });
        return ok<DecideResult>({ decision: MATCH_ANSWER_LATER, saved: true });
      }
      const r = await deps.wishes.create(userId, {
        name: found.species,
        nameKey: key,
        ...wishValuesOf(found, account.stock),
        source: "discover",
        decidedAt: localToday(deps.clock(), input.timeZone),
        status: input.decision === "yes" ? "wishlist" : "discarded",
        lastDecision: input.decision,
      });
      if (r === "name_taken") return ok<DecideResult>({ decision: input.decision, saved: false });
      // The zone comes from the account's own stock; if it vanished meanwhile nothing is written (P-10).
      if (r === "zone_unknown") return failed(appError("light_zone.not_found"));
      return ok<DecideResult>({ decision: input.decision, saved: true });
    },
  });
