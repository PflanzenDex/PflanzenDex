// What adopting an open Discover draft writes, for the inbox (US-KI-09, KI-R3, issue 3450). The values come from the
// module `discover` through a port, so `ai` does not depend on it (AB-7).
import { MATCH_ANSWER_NO } from "../../kernel";
import type { AiDraft } from "../drafts";

/** The values of the wish a Yes or a No writes; `null` = unknown (P-08). */
export interface WishPreview {
  readonly german: string | null;
  readonly zoneName: string | null;
  readonly difficulty: number | null;
  readonly reasoning: string;
  readonly imageUrl: string | null;
  readonly imageSource: string | null;
  readonly license: string | null;
}

export type DecisionPreview =
  | { readonly outcome: "writes"; readonly values: WishPreview }
  /** Adopting writes nothing: the species has a wish already. */
  | { readonly outcome: "already_wished" }
  /** Adopting is refused: Discover does not suggest the species any more. */
  | { readonly outcome: "not_suggested" };

export interface DecisionPreviewSource {
  /** One preview per species, in their order, from one read of the account (P-04, NFR-12). */
  previewDecisions(userId: string, species: readonly string[]): Promise<readonly DecisionPreview[]>;
}

/** The species of an open Discover draft with a Yes or a No; a decided draft says nothing about a coming write. */
function speciesOf(draft: AiDraft): string | undefined {
  if (draft.type !== "discover_decision" || draft.status !== "open") return undefined;
  const { species, decision } = (draft.content ?? {}) as Readonly<Record<string, unknown>>;
  if (decision !== "yes" && decision !== MATCH_ANSWER_NO) return undefined;
  return typeof species === "string" ? species : undefined;
}

export async function withDecisionPreviews(
  source: DecisionPreviewSource,
  userId: string,
  drafts: readonly AiDraft[],
): Promise<readonly AiDraft[]> {
  const asked = drafts.flatMap((draft) => {
    const species = speciesOf(draft);
    return species === undefined ? [] : [{ draft, species }];
  });
  if (asked.length === 0) return drafts;
  const previews = await source.previewDecisions(
    userId,
    asked.map((a) => a.species),
  );
  const added = new Map(asked.map((a, i) => [a.draft, previews[i]] as const));
  return drafts.map((d) => {
    const decisionPreview = added.get(d);
    return decisionPreview ? { ...d, decisionPreview } : d;
  });
}
