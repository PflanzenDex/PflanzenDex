import {
  appError,
  calendarDateField,
  defineOperation,
  failed,
  idField,
  ok,
  orNull,
  shape,
  textField,
  timeZoneField,
  recentWriteDay,
  refusedDate,
  type AppError,
  type Result,
} from "../../../../kernel";
import {
  SPECIMEN_STATUS_ARCHIVED,
  specimenName,
  type SpeciesSource,
  type TargetLocationSource,
} from "../../../../collection";
import { OFFER_MODE_GIVE_AWAY, OFFER_TYPE_PLANT } from "../../../offer/types";
import type { Species } from "../../../../catalog";
import type { HandoverContext, HandoverSteps, HandoverStore } from "./ports";
import { plan } from "./plan";
import { beforeAcceptance, forCaller, REFUSAL, STORE_REFUSAL } from "./refusal";

const MARKER_LIMITS = { min: 1, max: 40 } as const;

export interface HandoverDependencies {
  readonly swaps: HandoverStore;
  readonly species: SpeciesSource;
  /** The recipient's own care profile decides where the new specimen stands (BES-02, FR-PHA-05); unknown without one (P-08). */
  readonly targetLocation: TargetLocationSource;
  /** The clock comes from outside so that "today" is testable (NFR-08). */
  readonly clock: () => Date;
}

/** `waiting`: my confirmation is recorded, the other side has not confirmed yet; `handed_over`: the handover is done. */
export interface HandoverResult {
  readonly status: "waiting" | "handed_over";
  /** The specimen the recipient received; set only by the confirmation that completed the handover. */
  readonly receivedSpecimenId?: string | null;
}

type Verdict = { readonly commit: boolean; readonly value: Result<HandoverResult> };
const refuse = (error: AppError, commit = false): Verdict => ({ commit, value: failed(error) });

interface Completion {
  readonly steps: HandoverSteps;
  readonly swapId: string;
  readonly ctx: HandoverContext;
  readonly userId: string;
  readonly today: string;
  readonly deps: HandoverDependencies;
  readonly prepared: {
    readonly species: Species;
    readonly speciesId: string;
    readonly name: string;
    readonly assignments: readonly { specimenId: string; name: string; marker: string }[];
  };
}

/** The new specimen belongs to the recipient: its id is not part of the giver's answer. */
const received = (role: HandoverContext["role"], id: string): HandoverResult => ({
  status: "handed_over",
  receivedSpecimenId: role === "giver" ? null : id,
});

/** The two sides of the swap, from the caller's point of view. */
const sides = (ctx: HandoverContext, userId: string) => ({
  giver: ctx.role === "giver" ? userId : (ctx.otherId as string),
  recipient: ctx.role === "giver" ? (ctx.otherId as string) : userId,
});

async function complete(c: Completion): Promise<Verdict> {
  const { steps, swapId, ctx, userId, prepared, today, deps } = c;
  const { giver, recipient } = sides(ctx, userId);
  // Only a plant leaves the giver's collection (Q-149); a cutting or offshoot keeps its mother plant (see `finish`).
  const plant = ctx.type === OFFER_TYPE_PLANT;
  if (plant) {
    // US-BES-07: the reason names the recipient whoever confirms last; `ctx.otherName` would name the giver then.
    const who = ctx.recipientName ?? "einem Freund";
    const reason =
      ctx.mode === OFFER_MODE_GIVE_AWAY ? `Verschenkt an ${who}` : `Getauscht mit ${who}`;
    await steps.archiveGiven(giver, ctx.specimenId as string, reason, today);
  }
  const status = plant ? "plant" : "cutting";
  // Same rule as a new specimen (US-BES-02/04): a cutting stands in cutting light, a plant at the target of its phase.
  // The status is `cutting` exactly when the offer is not a plant, so the plant branch is the only one to test.
  const locationId = plant
    ? await deps.targetLocation.targetLocation(recipient, prepared.species, today)
    : await deps.targetLocation.growthLocation(recipient, prepared.species);
  const made = await steps.createReceived(
    recipient,
    {
      speciesId: prepared.speciesId,
      name: specimenName(prepared.name, ctx.marker),
      marker: ctx.marker,
      locationId,
      caughtAt: today,
      status,
    },
    prepared.assignments,
  );
  await steps.finish(swapId, ctx.specimenId as string, made.id);
  return { commit: true, value: ok(received(ctx.role, made.id)) };
}

const schema = shape({
  swapId: idField("swapId"),
  timeZone: timeZoneField("timeZone"),
  marker: orNull(textField("marker", MARKER_LIMITS)),
  date: orNull(calendarDateField("date")),
});

interface Input {
  swapId: string;
  timeZone: string;
  marker: string | null;
  date: string | null;
}

/** Everything between the confirmation and the writes: the offered specimen, the species and the naming plan. */
async function prepare(
  deps: HandoverDependencies,
  steps: HandoverSteps,
  ctx: HandoverContext,
  userId: string,
) {
  const { giver, recipient } = sides(ctx, userId);
  const offered = await steps.giverSpecimen(giver, ctx.specimenId as string);
  if (!offered || offered.status === SPECIMEN_STATUS_ARCHIVED)
    return refuse(appError("specimen.not_found"));
  const species = await deps.species.find(recipient, offered.speciesId);
  if (!species) return refuse(appError("species.not_found"));
  const p = plan(species, ctx.marker, await steps.recipientSpecimens(recipient), offered.speciesId);
  if (p.plan.kind === "failed") return refuse(p.plan.error);
  return { species, speciesId: offered.speciesId, name: p.name, assignments: p.plan.assignments };
}

async function confirmed(
  deps: HandoverDependencies,
  steps: HandoverSteps,
  call: { input: Input; userId: string; today: string; role: HandoverContext["role"] },
): Promise<Verdict> {
  const { input, userId, today } = call;
  const ctx = await steps.confirm(input.swapId, input.marker);
  call.role = ctx.role;
  if (ctx.outcome === "already_handed_over")
    return { commit: false, value: ok({ status: "handed_over", receivedSpecimenId: null }) };
  if (ctx.outcome !== "ok")
    return refuse(appError(REFUSAL[ctx.outcome]), ctx.outcome === "friendship_ended");
  if (beforeAcceptance(input, ctx.acceptedAt)) return { commit: false, value: refusedDate() };
  // The giver's early confirmation needs no plan; the recipient's own and the completing one do.
  if (ctx.role === "giver" && !ctx.both) return { commit: true, value: ok({ status: "waiting" }) };
  const prepared = await prepare(deps, steps, ctx, userId);
  if ("commit" in prepared) return prepared;
  if (!ctx.both) return { commit: true, value: ok({ status: "waiting" }) };
  return complete({ steps, swapId: input.swapId, ctx, userId, today, prepared, deps });
}

/**
 * Confirms the handover of an accepted swap (US-SOZ-11, ADR 0012, FR-SOZ-05). It counts only when both sides confirmed:
 * the first confirmation is recorded and waits. The confirmation that completes it runs one transaction: for a plant the
 * giver's specimen is archived ("Getauscht mit <name>" or "Verschenkt an <name>", US-BES-07); a cutting or offshoot leaves
 * the mother plant active, and the swap row keeps the given specimen as its history entry (US-SOZ-11, Q-149). The
 * recipient gets a new specimen of the same species under the naming rule (DM-BES-03; a cutting or offshoot becomes a cutting, US-BES-04;
 * caught date = the local handover date in the confirming person's time zone, NFR-08, or the `date` of a waiting
 * confirmation, never after today, before the acceptance or over 90 days back, US-QS-30; location from the recipient's care profile, unknown without one, P-08; private,
 * no sharing row). Measurements, treatments and location of the giver are not passed on. The recipient names a marker
 * when the naming rule asks for one (assumption, decided by the PO: asked at the recipient's own confirmation; the
 * markers of further existing specimens are not asked here and refuse with `specimen.markers_missing`). If any step
 * is refused (taken name, species not visible to the recipient, specimen gone) nothing is written, the swap stays
 * `accepted` and the error says why (P-10); a refusal of the naming rule reaches the giver as
 * `swap.recipient_marker_needed`. The same Idempotency-Key replays the first answer (US-QS-03).
 */
export const swapHandover = (deps: HandoverDependencies) =>
  defineOperation<Input, HandoverResult>({
    name: "swap.handover",
    schema,
    run: async ({ userId }, input) => {
      // A confirmation that waited on a device keeps the day it was made (US-QS-30).
      const day = recentWriteDay(deps.clock(), input);
      if (!day.ok) return day;
      const call = { input, userId, today: day.value, role: null as HandoverContext["role"] };
      const done = await deps.swaps.handover<Result<HandoverResult>>(userId, (steps) =>
        confirmed(deps, steps, call),
      );
      const result =
        typeof done === "object" && "refused" in done
          ? failed(appError(STORE_REFUSAL[done.refused]))
          : done;
      return forCaller(call.role, result);
    },
  });
