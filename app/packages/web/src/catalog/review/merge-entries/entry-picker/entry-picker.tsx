import { isApprovedSpecies, type SpeciesHit } from "@pflanzendex/core";
import { useEffect, useRef, useState, type Ref } from "react";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { GROUP } from "@/shared/lists/grouped-list/group-classes";
import { texts } from "@/shared/lib/text-rules/texts";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { nameInText, namedSpecies } from "@/shared/species-name/species-name";
import { Button } from "@/shared/ui/button";
import { SearchInput } from "@/shared/ui/search-input";
import { refusalText } from "@/shared/lib/error-text";
import { useSearch } from "../../../species-hooks";
import table from "./entry-picker.de.json";

const t = texts(table);

/** The entry a reviewer picked: only what the page shows of it. */
export interface PickedEntry {
  readonly id: string;
  readonly latinName: string;
  readonly germanName: string | null;
}

/** The name of an entry with the scientific part in italics (SG-TYPE-06). */
export const entryName = (latinName: string) =>
  nameInText(latinName, namedSpecies(latinName, null));

const NO_FILTERS = { difficulty: null, own: false, uncaught: false } as const;

/** An approved cultivar entry, the only kind that can be merged (US-VAR-03); the server checks the same. */
const isEntry = (s: SpeciesHit) => isApprovedSpecies(s) && s.cultivar !== null;

type Token = () => Promise<string | undefined>;

/** The hits below the field: a row picks the entry, an empty list and a failed search say so (P-09, P-10). */
function Hits(props: {
  api: string;
  token: Token;
  text: string;
  exclude: string | undefined;
  onPick: (entry: PickedEntry) => void;
}) {
  const search = useSearch(props.api, props.token, props.text, NO_FILTERS);
  if (search.error)
    return (
      <Banner variant="error" action={{ label: t("retry"), onClick: search.retry }}>
        {refusalText(search.error)}
      </Banner>
    );
  if (search.loading) return <p className="m-0 text-sm text-muted-foreground">{t("loading")}</p>;
  const hits = search.hit.filter((s) => isEntry(s) && s.id !== props.exclude);
  return (
    <Stack dense>
      {hits.length === 0 && !search.more.available && (
        <p role="status" className="m-0 text-sm text-muted-foreground">
          {t("none")}
        </p>
      )}
      {hits.length > 0 && (
        <ul className={GROUP}>
          {hits.map((s) => (
            <GroupedRow
              key={s.id}
              variant="object"
              title={entryName(s.latinName)}
              meta={s.germanName ?? undefined}
              onClick={() => props.onPick(s)}
            />
          ))}
        </ul>
      )}
      {search.more.available && (
        <Button type="button" variant="plain" size="touch" onClick={search.more.onMore}>
          {t("more")}
        </Button>
      )}
    </Stack>
  );
}

/** The search for one of the two entries; hits show once the reviewer has typed. */
function EntrySearch(props: {
  api: string;
  token: Token;
  label: string;
  exclude: string | undefined;
  onPick: (entry: PickedEntry) => void;
  field: Ref<HTMLInputElement>;
}) {
  const [text, setText] = useState("");
  return (
    <Stack dense>
      <SearchInput
        ref={props.field}
        aria-label={props.label}
        placeholder={t("placeholder")}
        autoComplete="off"
        maxLength={120}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onClear={() => setText("")}
      />
      {text.trim() !== "" && (
        <Hits
          api={props.api}
          token={props.token}
          text={text.trim()}
          exclude={props.exclude}
          onPick={props.onPick}
        />
      )}
    </Stack>
  );
}

/**
 * A pick and the way back swap the content of a side and take the focused control with them: the focus moves to the way
 * back after a pick and to the search field after it, and nowhere on the first render (2.4.3).
 */
function useFocusAfterSwap(value: PickedEntry | null, onPick: (entry: PickedEntry | null) => void) {
  const field = useRef<HTMLInputElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const swapped = useRef(false);
  useEffect(() => {
    if (swapped.current) (value === null ? field : back).current?.focus();
  }, [value]);
  const swap = (entry: PickedEntry | null) => {
    swapped.current = true;
    onPick(entry);
  };
  return { field, back, swap };
}

/**
 * One side of the merge (US-VAR-03): the entry that goes or the one that stays. Before a pick the reviewer searches by name;
 * after it the entry stands there with the way back to the search.
 */
export function EntryPicker(props: {
  api: string;
  token: Token;
  section: string;
  searchLabel: string;
  value: PickedEntry | null;
  /** The entry of the other side: never offered twice. */
  exclude: string | undefined;
  onPick: (entry: PickedEntry | null) => void;
}) {
  const { value } = props;
  const { field, back, swap } = useFocusAfterSwap(value, props.onPick);
  return (
    <GroupedList label={props.section} free>
      {value === null ? (
        <EntrySearch
          api={props.api}
          token={props.token}
          label={props.searchLabel}
          exclude={props.exclude}
          onPick={swap}
          field={field}
        />
      ) : (
        <Stack dense>
          <ul className={GROUP}>
            <GroupedRow
              variant="object"
              title={entryName(value.latinName)}
              meta={value.germanName ?? undefined}
            />
          </ul>
          <Button ref={back} type="button" variant="plain" size="touch" onClick={() => swap(null)}>
            {t("change")}
          </Button>
        </Stack>
      )}
    </GroupedList>
  );
}
