// "Gegossen" or "Gedüngt" for several plants at once and its undo (US-BES-20). The server saves the plants that pass and
// names the others (`refused`), so the answer is read in full, never only its status (P-10).
import type { BatchWriteResult } from "@pflanzendex/core";
import { createWrite, currentTimeZone, type Response, type WriteOptions } from "../../shared/data";
import { unwaterPlants } from "./reminders-api";

export type BatchEvent = "water" | "fertilize";

const PATHS_OF: Readonly<Record<BatchEvent, string>> = {
  water: "/watering/batch",
  fertilize: "/fertilizing/batch",
};

/**
 * Logs `event` for every plant of `specimenIds`, today in the zone of the profile. The buffer of the caller is left out on
 * purpose: a write that is delivered later has nobody to show the refused plants to (P-10), so offline nothing is sent.
 */
export async function logForPlants(
  api: string,
  token: string,
  input: { event: BatchEvent; specimenIds: readonly string[] },
  options: WriteOptions,
): Promise<Response<BatchWriteResult>> {
  const send = createWrite(api, token, { ...options, buffer: undefined });
  const r = await send("POST", PATHS_OF[input.event], {
    specimenIds: input.specimenIds,
    timeZone: currentTimeZone(),
  });
  return r as Response<BatchWriteResult>;
}

/**
 * Takes back the entries a batch made: only those of `specimenIds` (the answer's `createdSpecimenIds`) and of `date`, so an
 * earlier entry of that day stays (UW-8). The answer names how many entries it removed.
 */
export async function undoForPlants(
  api: string,
  token: string,
  input: { event: BatchEvent; specimenIds: readonly string[]; date: string },
  options: WriteOptions,
): Promise<Response<{ removed?: number }>> {
  const { event, specimenIds, date } = input;
  const unbuffered = { ...options, buffer: undefined };
  const r =
    event === "water"
      ? await unwaterPlants(api, token, { specimenIds, date }, unbuffered)
      : await createWrite(api, token, unbuffered)("POST", "/fertilizing/unfertilize", {
          specimenIds,
          date,
          timeZone: currentTimeZone(),
        });
  return r as Response<{ removed?: number }>;
}
