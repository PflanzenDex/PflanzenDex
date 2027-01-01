import { useLocation, useSearchParams } from "react-router";
import { Button } from "@/shared/ui/button";
import { Select } from "@/shared/ui/select";
import { Checkbox } from "@/shared/ui/checkbox";
import { LayerSheet, useLayer } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import {
  BESIDE_LIST,
  isBesideList,
  keptFocus,
} from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import { dropPageParts, PAGE_PARAM } from "@/shared/patterns/responsive/entry-list/paging/address";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { DIFFICULTY } from "../../shared/text";
import table from "../search-view.de.json";

const t = texts(table);

/** The layer id of the filters: the address holds `?sheet=filters` while it is open (US-QS-21). */
export const FILTERS_LAYER = "filters";
const DIFFICULTY_PARAM = "difficulty";
const OWN_PARAM = "own";
const UNCAUGHT_PARAM = "uncaught";

export type Filters = { difficulty: 1 | 2 | 3 | null; own: boolean; uncaught: boolean };

/** A changed filter moves the focus to the heading, unless the control stays and passes `keepFocus` (US-QS-15, issue 2628). */
export type FilterChange = (patch: Partial<Filters>, options?: { keepFocus?: boolean }) => void;

function difficultyOf(raw: string | null): Filters["difficulty"] {
  return raw === "1" ? 1 : raw === "2" ? 2 : raw === "3" ? 3 : null;
}

/**
 * The chosen filters live in the address (`?difficulty=1&own=1&uncaught=1`), so a copied link shows the same list
 * (US-QS-21, FR-BES-24). The server applies them (`useSearch`); the list is its answer, never filtered again in the browser.
 * `canUncaught` says whether "Noch nicht gefangen" is a filter of this page (the quick filters of "Entdecken", issue 2587,
 * are on): without it the filter reads as off, so no view claims a filter that the page does not offer; the address keeps
 * its choice.
 */
export function useCatalogFilters(canUncaught: boolean) {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const chosen: Filters = {
    difficulty: difficultyOf(params.get(DIFFICULTY_PARAM)),
    own: params.get(OWN_PARAM) === "1",
    uncaught: params.get(UNCAUGHT_PARAM) === "1",
  };
  const filters: Filters = { ...chosen, uncaught: chosen.uncaught && canUncaught };
  const change: FilterChange = (patch, options) => {
    const next = new URLSearchParams(params);
    const merged = { ...chosen, ...patch };
    if (merged.difficulty === null) next.delete(DIFFICULTY_PARAM);
    else next.set(DIFFICULTY_PARAM, String(merged.difficulty));
    if (merged.own) next.set(OWN_PARAM, "1");
    else next.delete(OWN_PARAM);
    if (merged.uncaught) next.set(UNCAUGHT_PARAM, "1");
    else next.delete(UNCAUGHT_PARAM);
    // A changed filter starts the list at the first entry (US-QS-15).
    dropPageParts(next, PAGE_PARAM);
    // The state is the flag alone, never the old one: with `layerFromApp` kept, "Fertig" would go back and undo the choice.
    // A page beside its list keeps its mark on either write (`besideList`); only the focus is asked for.
    const beside = isBesideList(state) ? { [BESIDE_LIST]: true } : undefined;
    setParams(next, { replace: true, state: options?.keepFocus ? keptFocus(state) : beside });
  };
  return {
    filters,
    change,
    clear: () => change({ difficulty: null, own: false, uncaught: false }),
    /** Changes with every filter, so the pages start again at the first entry. */
    key: `${filters.difficulty ?? "-"}|${filters.own ? "own" : "-"}|${filters.uncaught ? "uncaught" : "-"}`,
    /** The filters in force, each counted once ("Filter (n)"). */
    active:
      (filters.difficulty === null ? 0 : 1) + (filters.own ? 1 : 0) + (filters.uncaught ? 1 : 0),
  };
}

/**
 * The chosen filters as removable chips, each a 44 px target with its own name (US-QS-21). With the quick filters on
 * (`quick`) "Leicht" and "Noch nicht gefangen" are pressed chips above the list and are not repeated here (SG-LIST-07);
 * "Noch nicht gefangen" is only in force with the quick filters, so it has no entry of its own.
 */
export function FilterChips(props: { filters: Filters; quick?: boolean; onChange: FilterChange }) {
  const { filters, onChange } = props;
  const chips: { name: string; remove: () => void }[] = [];
  if (filters.difficulty !== null && !(props.quick && filters.difficulty === 1))
    chips.push({
      name: t("chip.difficulty", { difficulty: DIFFICULTY[filters.difficulty] ?? "" }),
      remove: () => onChange({ difficulty: null }),
    });
  if (filters.own) chips.push({ name: t("chip.own"), remove: () => onChange({ own: false }) });
  if (chips.length === 0) return null;
  return (
    <ControlRow as="ul" label={t("chips.label")}>
      {chips.map((chip) => (
        <li key={chip.name}>
          <Button
            type="button"
            variant="tinted"
            size="sm"
            aria-label={t("chip.remove", { name: chip.name })}
            onClick={chip.remove}
          >
            {chip.name} <span aria-hidden="true">×</span>
          </Button>
        </li>
      ))}
    </ControlRow>
  );
}

function Done() {
  const { closeLayer } = useLayer(FILTERS_LAYER);
  return (
    <Button type="button" onClick={closeLayer}>
      {t("filters.done")}
    </Button>
  );
}

const CHOICES: readonly { value: Filters["difficulty"]; label: string }[] = [
  { value: null, label: t("filters.all") },
  { value: 1, label: DIFFICULTY[1] ?? "" },
  { value: 2, label: DIFFICULTY[2] ?? "" },
  { value: 3, label: DIFFICULTY[3] ?? "" },
];

/**
 * The layer with the filters of the catalog list; the one filled action is "Fertig" (US-QS-21, US-QS-15). With the quick
 * filters on (`quick`) it also holds the checkbox "Noch nicht gefangen", the same filter as the chip.
 */
export function FiltersLayer(props: { filters: Filters; quick: boolean; onChange: FilterChange }) {
  // The controls stay in the layer after a change, so the focus stays on the one that was used (issue 2628).
  const change = (patch: Partial<Filters>) => props.onChange(patch, { keepFocus: true });
  return (
    <LayerSheet id={FILTERS_LAYER} title={t("filter")} primaryAction={<Done />} editsStored>
      <Stack>
        <label className="text-sm font-semibold">
          <Stack as="span" dense>
            {t("filters.difficulty")}
            <Select
              value={props.filters.difficulty === null ? "" : String(props.filters.difficulty)}
              onChange={(e) => change({ difficulty: difficultyOf(e.target.value || null) })}
            >
              {CHOICES.map((c) => (
                <option key={c.label} value={c.value === null ? "" : String(c.value)}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Stack>
        </label>
        <Checkbox checked={props.filters.own} onChange={(e) => change({ own: e.target.checked })}>
          {t("chip.own")}
        </Checkbox>
        {props.quick && (
          <Checkbox
            checked={props.filters.uncaught}
            onChange={(e) => change({ uncaught: e.target.checked })}
          >
            {t("quick.uncaught")}
          </Checkbox>
        )}
      </Stack>
    </LayerSheet>
  );
}
