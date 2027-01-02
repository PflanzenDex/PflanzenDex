import { useLocation, useNavigate, useSearchParams } from "react-router";
import { modeChangeState } from "@/shared/platform/routing/tab-stack/tab-stack";
import { keptFocus, pushedFrom } from "@/shared/patterns/navigation/pushed-page/pushed-page.state";
import { readStored, writeStored } from "@/shared/platform/browser/storage";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { leaveShownPage } from "@/shared/platform/routing/leave-gate/leave-gate";
import {
  GROUP_PARAM,
  MANAGE_ADDRESS,
  MANAGE_PARAM,
  plantIdOfPath,
} from "../shared/patterns/navigation/navigation/navigation";
import { SAMMLUNG_VIEW_KEY } from "../shared/patterns/navigation/navigation/reselect-link/reselect-link";
import { dropLayerParts } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  VIEW_IDS,
  VIEW_PARAM,
  collectionShapeOf,
  sammlungViewOf,
  useOfferedView,
  type SammlungView,
} from "./destinations/collection-area/collection-mode";
import table from "./app.de.json";

const ui = texts(table);

// The mode itself lives in the light module the start frame reads (issue 2252).
export { VIEW_PARAM, sammlungViewOf, useOfferedView, type SammlungView };
/** How the species list of the species mode is ordered: by name, or from easy to hard (US-BES-05). */
export type SpeciesSort = "pokedex" | "difficulty";

/** Per-device convenience only: the address always wins, and a failing storage changes nothing (DS-10). The key lives in the navigation (SG-NAV-03). */
export const VIEW_KEY = SAMMLUNG_VIEW_KEY;

/**
 * The four modes of the switch. The labels are short so that the switch stands in one row on a 360 px phone at normal
 * text (issue 1100); the views keep their full names as headings ("Wunschliste", "Equipment").
 */
const VIEW_LABELS: Record<SammlungView, string> = {
  plants: ui("sammlung.view.plants"),
  species: ui("sammlung.view.species"),
  wishlist: ui("sammlung.view.wishlist"),
  equipment: ui("sammlung.view.equipment"),
};
export const SAMMLUNG_VIEWS: readonly { value: SammlungView; label: string }[] = VIEW_IDS.map(
  (value) => ({ value, label: VIEW_LABELS[value] }),
);

/** The query parameter of the arrangement of the species, e.g. `/collection?view=species&sort=difficulty` (US-QS-14). */
export const SORT_PARAM = "sort";
/** The name order is the arrangement that needs no address part. */
const DEFAULT_SORT: SpeciesSort = "pokedex";
export const SPECIES_SORTS: readonly { value: SpeciesSort; label: string }[] = [
  { value: "pokedex", label: ui("sammlung.sort.name") },
  { value: "difficulty", label: ui("sammlung.sort.difficulty") },
];

/** The arrangement of the species from the address: `sort=difficulty` or the name order (US-BES-05). */
const speciesSortOf = (params: URLSearchParams): SpeciesSort =>
  SPECIES_SORTS.find((o) => o.value === params.get(SORT_PARAM))?.value ?? DEFAULT_SORT;

/** The grouping of the plants from the address: `group=phase` or `group=location`, anything else shows all (US-QS-14). */
const plantGroupOf = (params: URLSearchParams): PlantGroup => {
  const raw = params.get(GROUP_PARAM);
  return PLANT_GROUPS.find((o) => o.value === raw)?.value ?? "all";
};

/** What "Sammlung" shows for an address (US-QS-14, issue 1727): the mode, the arrangement, the grouping and the open locations. */
export type SammlungShape = {
  view: SammlungView;
  sort: SpeciesSort;
  group: PlantGroup;
  /** The locations and light zones are open over the plants (`manage=locations`, US-LIC). */
  managing: boolean;
};

/** The shape of "Sammlung" the address, the device and the switches give, as a plain function (see `sammlungViewOf`). */
export function sammlungShapeOf(
  search: string,
  stored: string | null,
  offered: (v: SammlungView) => boolean,
): SammlungShape {
  const params = new URLSearchParams(search);
  const { view, managing } = collectionShapeOf(search, stored, offered);
  return { view, sort: speciesSortOf(params), group: plantGroupOf(params), managing };
}

/**
 * The mode of the destination "Sammlung" (US-QS-14): from the address, else the one remembered on this device, else
 * the plants. A mode that is not offered (US-ONB-09) falls back to the plants. Switching replaces the history entry, so one
 * Back leaves the Sammlung (SG-NAV-05), remembers the choice and tells screen readers; the state `keepFocus` leaves the focus
 * on the control (RouteFocus). A pushed species page beside the list (US-QS-32) changes nothing here: its address keeps the
 * mode of the list (`useOpenPage`), and one that names none shows the mode the device remembers, as every address of the
 * Sammlung does.
 */
export function useSammlungView(): { view: SammlungView; choose: (v: SammlungView) => void } {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const announce = useAnnounce();
  const offered = useOfferedView();
  const view = sammlungViewOf(params.toString(), readStored(VIEW_KEY) ?? null, offered);
  const choose = (next: SammlungView) => {
    if (next === view) return;
    // The switch replaces a page beside the list: with unsaved input there it asks first (SG-FORM-06).
    leaveShownPage(() => {
      writeStored(VIEW_KEY, next);
      setParams({ [VIEW_PARAM]: next }, { replace: true, state: modeChangeState(state) });
      announce?.announce(SAMMLUNG_VIEWS.find((o) => o.value === next)?.label ?? "");
    });
  };
  return { view, choose };
}

/**
 * The arrangement of the species mode (US-QS-14, US-BES-05): only the address decides, `sort=difficulty` orders the species
 * list from easy to hard, anything else is the name order. Choosing keeps the mode and the focus on the control.
 */
export function useSpeciesSort(): { sort: SpeciesSort; choose: (s: SpeciesSort) => void } {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const announce = useAnnounce();
  const sort = speciesSortOf(params);
  const choose = (next: SpeciesSort) => {
    // The same species list in another order: its search and filter stay (US-BES-05). The chosen order tapped again only
    // closes the layer, so a sorting chosen in the layer "Filter" stays too (US-QS-32, F-0143).
    const query = new URLSearchParams(params);
    query.set(VIEW_PARAM, "species");
    dropLayerParts(query);
    if (next !== sort && next === DEFAULT_SORT) query.delete(SORT_PARAM);
    else if (next !== sort) query.set(SORT_PARAM, next);
    // A change of the order replaces the history entry (SG-NAV-05); the chosen one tapped again only closes the layer.
    setParams(query, { replace: true, state: keptFocus(state) });
    if (next !== sort) announce?.announce(SPECIES_SORTS.find((o) => o.value === next)?.label ?? "");
  };
  return { sort, choose };
}

/** How the plants are arranged: all, grouped by care phase (US-PHA-01) or by location and zone (US-LIC). */
export type PlantGroup = "all" | "phase" | "location";
export const PLANT_GROUPS: readonly { value: PlantGroup; label: string }[] = [
  { value: "all", label: ui("sammlung.group.all") },
  { value: "phase", label: ui("sammlung.group.phase") },
  { value: "location", label: ui("sammlung.group.location") },
];

/**
 * The grouping of the plants (US-QS-14): only the address decides, `group=phase` or `group=location`, anything else
 * shows all plants. Choosing keeps the mode and the focus on the control, replaces the history entry and closes the layer
 * "Ansicht", also when the chosen grouping is chosen again (US-QS-32, SG-NAV-05).
 */
export function usePlantGroup(): { group: PlantGroup; choose: (g: PlantGroup) => void } {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const announce = useAnnounce();
  const group = plantGroupOf(params);
  const choose = (next: PlantGroup) => {
    const query: Record<string, string> = { [VIEW_PARAM]: "plants" };
    if (next !== "all") query[GROUP_PARAM] = next;
    // A change of the grouping replaces the history entry (SG-NAV-05); the chosen one tapped again only closes the layer.
    setParams(query, { replace: true, state: keptFocus(state) });
    if (next !== group) announce?.announce(PLANT_GROUPS.find((o) => o.value === next)?.label ?? "");
  };
  return { group, choose };
}

/**
 * The management of the locations and light zones (US-LIC, US-QS-14): an in-page view of the plants, open while the
 * address carries `manage=locations`. Opening and closing are navigations without `keepFocus`, so the focus moves to
 * the heading of the view that appears; the grouping stays in the address, so closing returns to where the user was. The
 * page of a plant never shows the view: from there it opens at the Sammlung as a step of its own that names the plant
 * below, so Back returns to it (US-PHA-03, SG-NAV-05, issue 3477). That way asks for the locations, so the view opens at
 * their section (issue 3514). Beside a species page it opens on that address.
 */
export function useManage(): { open: boolean; setOpen: (open: boolean) => void } {
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const open = params.get(MANAGE_PARAM) === "locations";
  const setOpen = (next: boolean) => {
    if (next && plantIdOfPath(pathname) !== null) {
      void navigate(`${MANAGE_ADDRESS}&list=locations`, { state: pushedFrom(pathname) });
      return;
    }
    const query = new URLSearchParams(params);
    query.set(VIEW_PARAM, "plants");
    query.delete("sheet");
    // `list` says where one arrival goes (US-QS-19); the next way in starts at the top.
    query.delete("list");
    if (next) query.set(MANAGE_PARAM, "locations");
    else query.delete(MANAGE_PARAM);
    setParams(query);
  };
  return { open, setOpen };
}
