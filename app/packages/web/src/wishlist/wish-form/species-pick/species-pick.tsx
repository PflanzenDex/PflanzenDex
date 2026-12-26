import { useId, useMemo, useRef, useState, type Ref } from "react";
import type { SpeciesHit } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { SearchInput } from "@/shared/ui/search-input";
import { Label } from "@/shared/ui/label";
import { texts } from "@/shared/lib/text-rules/texts";
import { mergeRefs } from "@/shared/lib/utils";
import { RecentSearches, useRememberSearch } from "@/shared/lists/recent-searches/recent-searches";
import table from "../../wishlist.de.json";
import { Fallbacks, HitList } from "./pick-results/pick-results";
import { statusText, useSearch } from "./use-species-search";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { SpeciesName } from "@/shared/species-name/species-name";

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

/** A species of the catalog the keeper picked: its two names, as the pick shows them. */
export type PickedSpecies = { latin: string; german: string | null };

/**
 * The pick as the value of its field (F-0171), named as a species is everywhere (F-0174, Q-76): the German name at 16 px
 * with the scientific one in italics below, or the scientific one alone; "Art ändern" beside it starts the search again.
 */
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
      <ControlRow justify="split" nowrap>
        <TextPair>
          <SpeciesName
            scientific={chosen.latin}
            german={chosen.german}
            titleClassName="text-base"
          />
        </TextPair>
        <Button
          ref={props.changeRef}
          type="button"
          variant="plain"
          className="shrink-0"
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
 * The search of the catalog: the field, the recent searches under it while it is empty (US-ENT-13), the status and the
 * hits. A picked hit counts as opening it, so the typed query is saved.
 */
function PickSearch(props: {
  api: string;
  token: Token;
  error: string | null;
  onPick: (hit: SpeciesHit) => void;
  onOwnName: (text: string) => void;
  searchRef: Ref<HTMLInputElement> | undefined;
}) {
  const [text, setText] = useState("");
  const { outcome, lastHits, retry } = useSearch(props.api, props.token, text);
  const errorId = useId();
  const field = useRef<HTMLInputElement>(null);
  const ref = useMemo(() => mergeRefs(field, props.searchRef), [props.searchRef]);
  const remember = useRememberSearch();
  const query = text.trim();
  const hits = outcome.kind === "hits" ? outcome.hits : lastHits;
  return (
    <Stack dense>
      <Label htmlFor="wish-species-search">{ui("pick.label")}</Label>
      <SearchInput
        id="wish-species-search"
        ref={ref}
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
      <RecentSearches shown={query === ""} level={3} onPick={setText} field={field} />
      <Fallbacks outcome={outcome} query={query} onOwnName={props.onOwnName} onRetry={retry} />
      <HitList
        hits={hits}
        onPick={(h) => {
          remember(text);
          props.onPick(h);
          setText("");
        }}
      />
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
  if (props.chosen)
    return (
      <Chosen
        chosen={props.chosen}
        error={props.error}
        onChange={props.onChange}
        changeRef={props.changeRef}
      />
    );
  return (
    <PickSearch
      api={props.api}
      token={props.token}
      error={props.error}
      onPick={props.onPick}
      onOwnName={props.onOwnName}
      searchRef={props.searchRef}
    />
  );
}
