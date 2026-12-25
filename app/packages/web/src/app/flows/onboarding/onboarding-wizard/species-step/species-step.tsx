import { useRef } from "react";
import type { Species, SpeciesHit } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { OBJECT_GROUP } from "@/shared/lists/grouped-list/group-classes";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { SCIENTIFIC, germanNameOf } from "@/shared/species-name/species-name";
import { SearchInput } from "@/shared/ui/search-input";
import { Label } from "@/shared/ui/label";
import { RecentSearches } from "@/shared/lists/recent-searches/recent-searches";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./species-step.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { usePickSpecies, useSpeciesHits, type SpeciesLookup, type Token } from "./use-species-step";

export type { SpeciesLookup };

const ui = texts(table);

/**
 * The suggestions: one flat group of rows (SG-SHAPE-03, SG-LIST-03). The German name is the title and the scientific name
 * stands in italics on the meta line; a species without a German name has its scientific name alone, in italics, as the title
 * (Q-76, SG-TYPE-06). A tap on a row is the choice: it goes straight on, so a row has no picked state (SG-BTN-02, F-0181).
 */
function HitList(props: { hits: readonly SpeciesHit[]; onPick: (id: string) => void }) {
  if (props.hits.length === 0) return null;
  return (
    <ul className={OBJECT_GROUP} aria-label={ui("hitsLabel")}>
      {props.hits.slice(0, 8).map((h) => {
        const german = germanNameOf(h.latinName, h.germanName);
        const scientific = <i className={SCIENTIFIC}>{h.latinName}</i>;
        return (
          <li key={h.id}>
            <ObjectRow
              title={german ?? scientific}
              meta={german ? scientific : undefined}
              onClick={() => props.onPick(h.id)}
            />
          </li>
        );
      })}
    </ul>
  );
}

/**
 * The step's heading: "Schritt n von m" is said once, by the focused heading (US-ACC-03, issue 1612). `hidden` keeps it for
 * the screen reader and the focus only: the sheet shows the step in its own line and asks no question above the field (Q-118).
 */
function StepHeading(props: {
  title?: string | undefined;
  stepLabel?: string | undefined;
  hidden?: boolean | undefined;
}) {
  return (
    <h2 tabIndex={-1} className={props.hidden ? "sr-only" : "text-base font-semibold"}>
      {props.stepLabel && <span className="sr-only">{`${props.stepLabel}:`}</span>}
      {props.stepLabel && " "}
      {props.title ?? ui("title")}
    </h2>
  );
}

/**
 * The search's status: a search without a hit names the query in one visible line, with "Art vorschlagen" below it; any
 * other state says only the hit count to a screen reader (issue 1964).
 */
function SearchStatus(props: {
  noHit: boolean;
  query: string;
  hits: number;
  onCatalog: () => void;
}) {
  if (!props.noHit)
    return (
      <p role="status" className="sr-only">
        {props.hits > 0 ? ui("hits", { count: Math.min(props.hits, 8) }) : ""}
      </p>
    );
  return (
    <>
      <p role="status" className="m-0 text-sm">
        {ui("noHit", { query: props.query })}
      </p>
      <Stack dense align="start">
        <Button type="button" variant="secondary" onClick={props.onCatalog}>
          {ui("propose")}
        </Button>
      </Stack>
    </>
  );
}

/** Step 1 of the first plant (US-ONB-01): search the species by name; picking one loads its profile. */
export function SpeciesStep(props: {
  lookup: SpeciesLookup;
  api: string;
  token: Token;
  text: string;
  onText: (text: string) => void;
  /** A tap on a suggestion loaded its species: the flow goes on to step 2 with it (F-0181). */
  onPick: (species: Species) => void;
  onCatalog: () => void;
  title?: string | undefined;
  /** The heading is for the screen reader and the focus only (the sheet names the step in its caption, Q-118). */
  headingHidden?: boolean;
  /** "Schritt n von m": said once, by the focused heading (US-ACC-03, issue 1612). */
  stepLabel?: string;
}) {
  const { api, token, text } = props;
  const { hits, failed, answered, retry } = useSpeciesHits(props.lookup, api, token, text);
  const { refused, pick } = usePickSpecies(props);
  const field = useRef<HTMLInputElement>(null);
  // Only the answer for the text typed now counts: no no-hit line and no failure for an older text (issue 1964).
  const noHit = answered && hits.length === 0 && !failed;
  const alert = refused ?? (answered && failed ? ui("failed") : null);
  return (
    <section>
      <Stack>
        <StepHeading title={props.title} stepLabel={props.stepLabel} hidden={props.headingHidden} />
        <Label htmlFor="first-plant-search">{ui("label")}</Label>
        <SearchInput
          ref={field}
          id="first-plant-search"
          placeholder={ui("placeholder")}
          autoComplete="off"
          value={text}
          onChange={(e) => props.onText(e.target.value)}
          onClear={() => props.onText("")}
        />
        <p className="m-0 text-sm text-muted-foreground">{ui("help")}</p>
        <RecentSearches shown={text.trim() === ""} level={3} onPick={props.onText} field={field} />
        {alert && (
          <Banner
            variant="error"
            {...(refused ? {} : { action: { label: ui("retry"), onClick: retry } })}
          >
            {alert}
          </Banner>
        )}
        <SearchStatus
          noHit={noHit}
          query={text.trim()}
          hits={hits.length}
          onCatalog={props.onCatalog}
        />
        <HitList hits={hits} onPick={(id) => void pick(id)} />
      </Stack>
    </section>
  );
}
