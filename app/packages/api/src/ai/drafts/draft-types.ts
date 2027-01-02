import {
  appError,
  discoverDecisionDraftSchema,
  execute,
  failed,
  measurementAssess,
  ok,
  speciesExisting,
  speciesPropose,
  wishCreate,
  type DiscoverSource,
  type DraftTypes,
  type ClientWriteSource,
} from "@pflanzendex/core";
import {
  IdempotencyPostgres,
  MeasurementsPostgres,
  SpecimenPostgres,
  SpeciesPostgres,
  WishesPostgres,
} from "@pflanzendex/db";
import type { Pool } from "pg";

/** The fields the server sets on a photo assessment: a client never sends them (US-KI-09, issue 3540). */
export const PHOTO_ASSESSMENT_SERVER_SET: readonly string[] = ["aiSuggestion"];

/**
 * The kinds of draft the AI interface accepts (KI-R3). Each one names the validating operation of the form that checks
 * the content when it is delivered and runs again when the keeper adopts it (KI-R1, P-03). Later stories add the species
 * profile (US-KI-03) and the photo assessment (US-KI-04).
 * - `species`: a species profile with all required fields of DM-BES-01 and a mandatory source (US-KI-03), adopted through
 *   `species.propose` like the form, so it starts as a proposal that only a reviewer approves (FR-BES-06, FR-KI-09). A
 *   species that is already visible is refused with `species.duplicate` and its id before a draft is stored (US-KI-11).
 * - `photo_assessment`: quality and note for the photo of a measurement (US-KI-04), adopted through `measurement.assess`
 *   with `Assessed_By: AI suggestion accepted`; the code writes only after the keeper adopts it.
 * - `wish`: a wish candidate (US-KI-05, US-WUN-04), adopted through `wish.create` like the wishlist form.
 * - one type per write tool (US-KI-14, US-KI-15), named after the tool: a connection with "create drafts" only leaves
 *   its write as a draft, adopted through the very operation the tool would have run (`clientWrites`). Only the
 *   tool creates these: `propose_draft` refuses them and `GET /mcp/draft-types` leaves them out.
 */
export function draftTypes(
  pool: Pool,
  discover: DiscoverSource,
  clientWrites: ClientWriteSource,
): DraftTypes {
  const wishes = new WishesPostgres(pool);
  const writes = { idempotency: new IdempotencyPostgres(pool) };
  const create = wishCreate({ wishes });
  const species = new SpeciesPostgres(pool);
  const propose = speciesPropose(species);
  const assess = measurementAssess({
    measurements: new MeasurementsPostgres(pool),
    specimens: new SpecimenPostgres(pool),
  });
  // The client never sets who rated: adopting a draft always means "AI suggestion accepted".
  const asSuggestion = (content: unknown) => ({ ...(content as object), aiSuggestion: true });
  const writeTypes = Object.fromEntries(
    Object.entries(clientWrites).map(([type, w]) => [
      type,
      w.draft ?? { schema: w.schema, adopt: w.run },
    ]),
  );
  return {
    ...writeTypes,
    species: {
      // Incomplete profiles are not stored: the schema of the form decides; statements need a source (US-KI-03).
      schema: (input) => {
        const r = propose.schema(input);
        return r.ok && !r.value.source
          ? failed(
              appError("input.invalid", { details: [{ field: "source", code: "input.invalid" }] }),
            )
          : r;
      },
      adopt: (userId, content, key) =>
        execute(propose, writes, { context: { userId }, input: content, idempotencyKey: key }),
      // US-KI-11: a species that already exists is named with its id at once, the same refusal adopting would give.
      check: async (userId, content) => {
        const existing = await speciesExisting(species, userId, content);
        return existing ? failed(appError("species.duplicate", { data: { existing } })) : ok(null);
      },
    },
    photo_assessment: {
      serverSet: PHOTO_ASSESSMENT_SERVER_SET,
      schema: (input) => assess.schema(asSuggestion(input)),
      adopt: (userId, content, key) =>
        execute(assess, writes, {
          context: { userId },
          input: asSuggestion(content),
          idempotencyKey: key,
        }),
    },
    // A "Yes"/"No" on a suggestion of Discover (US-ENT-08): adopting runs `discover.decide` like the swipe buttons.
    // "later" is refused here (US-ENT-12): a draft stores no postponement, and the check runs again on adoption.
    discover_decision: {
      schema: discoverDecisionDraftSchema,
      adopt: (userId, content, key) => discover.decide(userId, content, key),
    },
    wish: {
      schema: create.schema,
      adopt: (userId, content, key) =>
        execute(create, writes, { context: { userId }, input: content, idempotencyKey: key }),
    },
  };
}
