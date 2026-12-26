import type { SpeciesHit } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { SpeciesNameInline } from "@/shared/species-name/species-name";
import { texts } from "@/shared/lib/text-rules/texts";
import { PROPOSE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import table from "../../../wishlist.de.json";
import type { Outcome } from "../use-species-search";

const ui = texts(table);

/**
 * What a search without a hit offers: the typed text as the own name, and the catalog's proposal (SG-SEARCH-02); what a
 * failed search offers: to ask again.
 */
export function Fallbacks(props: {
  outcome: Outcome;
  query: string;
  onOwnName: (text: string) => void;
  onRetry: () => void;
}) {
  if (props.outcome.kind === "failed")
    return (
      <Stack dense align="start">
        <Button type="button" variant="secondary" onClick={props.onRetry}>
          {ui("pick.retry")}
        </Button>
      </Stack>
    );
  if (props.outcome.kind !== "none") return null;
  return (
    <Stack dense align="start">
      <Button type="button" variant="secondary" onClick={() => props.onOwnName(props.query)}>
        {ui("pick.own")}
      </Button>
      <Button asChild variant="link">
        <a href={PROPOSE_ADDRESS}>{ui("pick.propose")}</a>
      </Button>
    </Stack>
  );
}

export function HitList(props: { hits: readonly SpeciesHit[]; onPick: (hit: SpeciesHit) => void }) {
  if (props.hits.length === 0) return null;
  return (
    <Stack as="ul" dense label={ui("pick.hits")}>
      {props.hits.slice(0, 8).map((h) => (
        <li key={h.id}>
          <Button
            type="button"
            variant="secondary"
            className="h-auto min-h-12 w-full justify-start whitespace-normal text-left"
            onClick={() => props.onPick(h)}
          >
            {/* One flex item: the button spreads its children with a gap, which must not fall inside the brackets. */}
            <span>
              <SpeciesNameInline scientific={h.latinName} german={h.germanName} />
            </span>
          </Button>
        </li>
      ))}
    </Stack>
  );
}
