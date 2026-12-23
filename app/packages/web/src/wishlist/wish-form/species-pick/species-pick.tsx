import { useId, useState, type Ref } from "react";
import type { SpeciesHit } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { SearchInput } from "@/shared/ui/search-input";
import { Label } from "@/shared/ui/label";
import { texts } from "@/shared/lib/text-rules/texts";
import { PROPOSE_ADDRESS } from "@/shared/patterns/navigation/navigation/navigation";
import table from "../../wishlist.de.json";
import { statusText, useSearch, type Outcome } from "./use-species-search";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

/** The refusal of the pick, at the field it belongs to (SG-FORM-03). */
function FieldError({ id, text }: { id: string; text: string | null }) {
  if (!text) return null;
  return (
    <p id={id} role="alert" className="m-0 text-sm font-semibold text-destructive">
      {text}
    </p>
  );
}

/**
 * What a search without a hit offers: the typed text as the own name, and the catalog's proposal (SG-SEARCH-02); what a
 * failed search offers: to ask again.
 */
function Fallbacks(props: {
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

function HitList(props: { hits: readonly SpeciesHit[]; onPick: (hit: SpeciesHit) => void }) {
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
            <i>{h.latinName}</i>
            {h.germanName ? ` (${h.germanName})` : ""}
          </Button>
        </li>
      ))}
    </Stack>
  );
}

/** A species of the catalog the keeper picked: its two names, as the pick shows them. */
export type PickedSpecies = { latin: string; german: string | null };

/** The pick as the value of its field (F-0171): the names at 16 px, and "Art ändern" to search again. */
function Chosen(props: {
  chosen: PickedSpecies;
  error: string | null;
  onChange: () => void;
  changeRef: Ref<HTMLButtonElement> | undefined;
}) {
  const { chosen } = props;
  const errorId = useId();
  return (
    <Stack dense>
      <Label>{ui("pick.chosenLabel")}</Label>
      <ControlRow justify="split">
        <p className="m-0 min-w-0 text-base [overflow-wrap:anywhere]">
          <i>{chosen.latin}</i>
          {chosen.german ? ` (${chosen.german})` : ""}
        </p>
        <Button
          ref={props.changeRef}
          type="button"
          variant="plain"
          aria-describedby={props.error ? errorId : undefined}
          onClick={props.onChange}
        >
          {ui("pick.change")}
        </Button>
      </ControlRow>
      <FieldError id={errorId} text={props.error} />
    </Stack>
  );
}

/**
 * The main way to a wish (US-WUN-01): pick the species from the catalog, as with the first plant. The pick fills the
 * names of the wish and then stands as the value of the field with "Art ändern" (F-0171). A search without a hit offers the
 * typed text as the wish's own name and the catalog's proposal (issue 1964, SG-SEARCH-02). `error` is the refusal of the
 * pick: no species yet, or a wish for this species that exists (it stands at the field it belongs to, SG-FORM-03).
 */
export function SpeciesPick(props: {
  api: string;
  token: Token;
  chosen: PickedSpecies | null;
  error: string | null;
  onPick: (hit: SpeciesHit) => void;
  /** Takes the searched text as the name of the wish; the form shows its own-name field (issue 1964). */
  onOwnName: (text: string) => void;
  /** "Art ändern": the pick is dropped and the search starts again. */
  onChange: () => void;
  searchRef?: Ref<HTMLInputElement>;
  changeRef?: Ref<HTMLButtonElement>;
}) {
  const [text, setText] = useState("");
  const { outcome, lastHits, retry } = useSearch(props.api, props.token, text);
  const errorId = useId();
  if (props.chosen)
    return (
      <Chosen
        chosen={props.chosen}
        error={props.error}
        onChange={props.onChange}
        changeRef={props.changeRef}
      />
    );
  const query = text.trim();
  const hits = outcome.kind === "hits" ? outcome.hits : lastHits;
  return (
    <Stack dense>
      <Label htmlFor="wish-species-search">{ui("pick.label")}</Label>
      <SearchInput
        id="wish-species-search"
        ref={props.searchRef}
        autoComplete="off"
        value={text}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={props.error ? errorId : undefined}
        onChange={(e) => setText(e.target.value)}
        onClear={() => setText("")}
      />
      <FieldError id={errorId} text={props.error} />
      {/* The status line is the one message for the screen reader too (issue 1964). */}
      <p role="status" className="m-0 text-sm text-muted-foreground">
        {statusText(outcome, query)}
      </p>
      <Fallbacks outcome={outcome} query={query} onOwnName={props.onOwnName} onRetry={retry} />
      <HitList
        hits={hits}
        onPick={(h) => {
          props.onPick(h);
          setText("");
        }}
      />
    </Stack>
  );
}
