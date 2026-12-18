// The start list as a resolve stage (TE-12, #2967): the curated Latin names go through GBIF like the candidates do. The
// accepted GBIF keys and the name keys of the list are the starts that dedupe and the pool cap keep out of the write
// (rows/dedupe.ts, pool/cap.ts). The log line stays with the caller.
import { START_SPECIES } from "../../start-species.ts";
import type { Candidate } from "../collect/collect.ts";
import { readName } from "../identity.ts";
import type { NameParts } from "../identity.ts";
import type { FeedClient } from "../source/client.ts";
import { startKeys } from "../rows/dedupe.ts";
import type { StartKeys } from "../rows/row-types.ts";
import { resolveAll } from "./match.ts";
import type { MatchRun } from "./match.ts";

export interface StartList {
  readonly match: MatchRun;
  readonly starts: StartKeys;
}

/** The Latin names the start list holds (rows and synonyms), read by the name rule. */
function startListParts(): NameParts[] {
  const parts: NameParts[] = [];
  for (const row of START_SPECIES) {
    for (const text of [row.latin, ...row.synonyms]) {
      const reading = readName(text);
      if (reading.kind === "name") parts.push(reading.parts);
    }
  }
  return parts;
}

/** Resolves the start list through GBIF; `starts` holds the accepted keys and the name keys of the list. */
export async function resolveStartList(client: FeedClient): Promise<StartList> {
  const candidates: Candidate[] = START_SPECIES.map((s) => ({
    name: s.latin,
    wikidataId: null,
    refs: [],
    listedBy: [],
  }));
  const match = await resolveAll(client, candidates);
  return {
    match,
    starts: startKeys(
      startListParts(),
      match.matched.map((m) => m.gbif.key),
    ),
  };
}
