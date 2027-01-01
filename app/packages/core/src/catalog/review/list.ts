import { appError, failed, ok, type Result } from "../../kernel";
import { checkApprovalReadiness, type ApprovalIssue } from "./approval";
import { tradeNamesOf, type ReviewTradeName } from "./trade-names";
import { normalize, withExactBeyondCap, type Species, type SpeciesStore } from "../species";
import { editDistanceWithin, NEAR_SPELLING_MAX_DISTANCE } from "../species/naming/distance";
import {
  isApprovedSpecies,
  OPEN,
  PROPOSAL_STATUS_AI_UNREVIEWED,
  type ApprovedDuplicate,
  type Reproposal,
  type ReviewCase,
  type ReviewStore,
} from "../types";

/** An existing approved species that looks like the proposal (duplicate hint, US-BES-10). */
export interface SimilarSpecies {
  readonly id: string;
  readonly latinName: string;
  readonly matchedOn: string;
}

/**
 * An approved species whose Latin name is one or two characters away from the proposal's (Q-164, issue 2081): a hint
 * only, nothing is blocked by it. `distance` is the number of single-character edits.
 */
export interface NearSpelling {
  readonly id: string;
  readonly latinName: string;
  readonly distance: number;
}

export interface ReviewEntry {
  readonly reviewCase: ReviewCase;
  /** The proposed profile; `null` for kinds other than species or if the content is gone. */
  readonly species: Species | null;
  /** AI-created and not yet reviewed by a human (FR-BES-06). */
  readonly aiCreated: boolean;
  /** Why it cannot be approved yet (missing fields, missing source). */
  readonly issues: readonly ApprovalIssue[];
  readonly similar: readonly SimilarSpecies[];
  /** Near-spelling duplicates (Q-164); the merge target of the reviewer's "Mit … zusammenführen" (US-BES-10). */
  readonly nearSpelling: readonly NearSpelling[];
  /** Earlier rejections of this case that the creator proposed again, oldest first (US-BES-10, Q-166). */
  readonly history: readonly Reproposal[];
  /** The trade names of the proposal with their sources; empty without species content (US-VAR-01). */
  readonly tradeNames: readonly ReviewTradeName[];
}

export interface ReviewList {
  /** Number of open proposals (the operator's weekly routine, US-DEV-03). */
  readonly open: number;
  /** Creation time of the oldest open proposal, `null` if none; the age is derived from it, never stored. */
  readonly oldestOpenAt: string | null;
  readonly entries: readonly ReviewEntry[];
  /** Approved species that share a Latin name, read-only: they cannot be merged yet (US-BES-10, issue 1583). */
  readonly duplicates: readonly ApprovedDuplicate[];
}

/** The name issue of an open entry: an approved species (in `similar`) holds the same Latin name (US-BES-10). */
function nameIssues(content: Species, similar: readonly SimilarSpecies[]): ApprovalIssue[] {
  const key = normalize(content.latinName);
  return similar.some((s) => normalize(s.latinName) === key)
    ? [{ field: "latinName", reason: "name_approved" }]
    : [];
}

/** The approved species whose normalized Latin name is one or two edits away (Q-164); an equal name is not here. */
async function nearSpellingOf(
  species: SpeciesStore,
  userId: string,
  s: Species,
): Promise<NearSpelling[]> {
  const key = normalize(s.latinName);
  if (key === "") return [];
  const window = NEAR_SPELLING_MAX_DISTANCE;
  const candidates = await species.latinCandidates(
    userId,
    Math.max(0, key.length - window),
    key.length + window,
  );
  const near: NearSpelling[] = [];
  for (const c of candidates) {
    const distance = c.id === s.id ? null : editDistanceWithin(key, c.norm, window);
    if (distance !== null && distance > 0)
      near.push({ id: c.id, latinName: c.latinName, distance });
  }
  return near.sort((a, b) => a.distance - b.distance || a.latinName.localeCompare(b.latinName));
}

async function similarTo(species: SpeciesStore, userId: string, s: Species) {
  const keys = new Set([s.latinName, ...s.synonyms].map(normalize).filter((n) => n !== ""));
  const found = new Map<string, SimilarSpecies>();
  for (const key of keys) {
    // An exact match beyond the cap of the search is similar too (FR-BES-24).
    const hits = await withExactBeyondCap(await species.search(userId, key), () =>
      species.exact(userId, key),
    );
    for (const hit of hits) {
      if (isApprovedSpecies(hit) && hit.id !== s.id && hit.hit && !found.has(hit.id)) {
        found.set(hit.id, { id: hit.id, latinName: hit.latinName, matchedOn: hit.hit.display });
      }
    }
  }
  return [...found.values()];
}

/**
 * The review list (US-BES-10): open user proposals and operator batches, per entry the problems that block approval
 * and the existing species it may duplicate. A read, so a plain function, not an operation. Reviewers only (P-04: a
 * plant keeper never sees foreign proposals).
 */
export async function catalogList(
  store: ReviewStore,
  species: SpeciesStore,
  userId: string | null,
): Promise<Result<ReviewList>> {
  if (userId === null) return failed(appError("access.not_signed_in"));
  if ((await store.roles(userId)).length === 0) return failed(appError("access.denied"));
  const cases = await store.listForReview(userId);
  const history = await store.reproposals(
    userId,
    cases.map((c) => c.id),
  );
  const names = await store.tradeNames(
    userId,
    cases.filter((c) => c.objectKind === "species").map((c) => c.objectId),
  );
  const entries = await Promise.all(
    cases.map(async (reviewCase): Promise<ReviewEntry> => {
      const content =
        reviewCase.objectKind === "species"
          ? await species.findForReview(userId, reviewCase.objectId)
          : null;
      const open = OPEN.includes(reviewCase.status);
      const similar = content && open ? await similarTo(species, userId, content) : [];
      const nearSpelling = content && open ? await nearSpellingOf(species, userId, content) : [];
      return {
        reviewCase,
        species: content,
        aiCreated: reviewCase.status === PROPOSAL_STATUS_AI_UNREVIEWED,
        issues:
          content && open
            ? [...checkApprovalReadiness(content), ...nameIssues(content, similar)]
            : [],
        similar,
        nearSpelling,
        history: history.filter((h) => h.caseId === reviewCase.id),
        tradeNames: tradeNamesOf(reviewCase, content, names, history),
      };
    }),
  );
  const stillOpen = cases.filter((c) => OPEN.includes(c.status));
  const oldest = stillOpen.map((c) => c.createdAt).sort()[0] ?? null;
  const duplicates = await store.approvedDuplicates(userId);
  return ok({ open: stillOpen.length, oldestOpenAt: oldest, entries, duplicates });
}
