import { useLocation, useNavigate } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import { RESUME_PLACE } from "@/shared/platform/routing/scroll-memory/tab-places";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { PARAM } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import {
  CARDS_PATH,
  CATALOG_ADDRESS,
  COLLECTION_CARD_BASE,
  COLLECTION_DEVICE_BASE,
  COLLECTION_DEVICES_PATH,
  COLLECTION_PLANT_BASE,
  COLLECTION_PROFILE_BASE,
  COLLECTION_WISH_BASE,
  DISCOVER_CARD_BASE,
  EQUIPMENT_MODE_ADDRESS,
  MANAGE_ADDRESS,
  PLANTS_MODE_ADDRESS,
  PATHS,
  PROFILE_BASE,
  PROGRESS_PATH,
  SPECIES_MODE_ADDRESS,
  SUGGESTIONS_ADDRESS,
  WISHLIST_MODE_ADDRESS,
  ZONES_PATH,
} from "../navigation/navigation";
import table from "./pushed-page.de.json";
import { listParts } from "./pushed-page.ids";
import { BELOW, BESIDE_FLAGS, PAGE_PUSHED, pushedState } from "./pushed-page.state";

export * from "./pushed-page.ids";
export * from "./pushed-page.state";

const t = texts(table);

/**
 * The pages that are pushed in the stack of a tab (US-QS-32, SG-NAV-04, SG-NAV-08, DS-58): the detail of an object stays in
 * the tab it was opened from, so a species opened from "Sammlung" lives at `/collection/species/<id>` and the same species
 * opened from "Entdecken" at `/discover/species/<id>`. The bottom bar keeps the tab selected, because both addresses lie
 * below the path of their tab (`isActivePath`). A later step adds its kind of page here and its parent below; the helpers
 * do not change. The plant (`/collection/plant/<id>`, FX-41.2), the wish (`/collection/wish/<id>`, F-0163) and the device
 * (`/collection/device/<id>`, US-EQU-01) are pages of the Sammlung only: their kinds have the same base in both tabs, because
 * they belong to no other stack. The details of a card ("Mehr") are the `card` kind, one per tab (US-QS-32).
 */
export type PageTab = "collection" | "discover";
export type PageKind = "species" | "plant" | "wish" | "device" | "card";

/** The tabs that hold pushed pages; a link from a place that belongs to no tab keeps "Entdecken" (`DEFAULT_TAB`). */
export const PAGE_TABS: readonly PageTab[] = ["collection", "discover"];
export const DEFAULT_TAB: PageTab = "discover";

/** The route parameter that carries the id of a pushed page. */
export const PAGE_ID = "pageId";

/**
 * The address a kind of page has below each tab, without its id. The `plant` kind has one address for both tabs and ignores
 * `PageTab`: only the Sammlung has a page of a plant (FX-41.2), so there is no plant page of "Entdecken" to tell apart.
 */
const BASE: Record<PageKind, Record<PageTab, string>> = {
  species: { collection: COLLECTION_PROFILE_BASE, discover: PROFILE_BASE },
  plant: { collection: COLLECTION_PLANT_BASE, discover: COLLECTION_PLANT_BASE },
  wish: { collection: COLLECTION_WISH_BASE, discover: COLLECTION_WISH_BASE },
  device: { collection: COLLECTION_DEVICE_BASE, discover: COLLECTION_DEVICE_BASE },
  card: { collection: COLLECTION_CARD_BASE, discover: DISCOVER_CARD_BASE },
};

/**
 * The address the chevron leads to when no entry of the app lies below the page (a direct link, a reload of the first
 * entry): the place of the tab the page belongs to, as its list shows it. The `plant` kind leads to the plants of the
 * Sammlung for either tab, for the reason given at `BASE`; the `device` kind to the page of the list "Geräte".
 */
const PARENT: Record<PageKind, Record<PageTab, string>> = {
  species: { collection: SPECIES_MODE_ADDRESS, discover: CATALOG_ADDRESS },
  plant: { collection: PLANTS_MODE_ADDRESS, discover: PLANTS_MODE_ADDRESS },
  wish: { collection: WISHLIST_MODE_ADDRESS, discover: WISHLIST_MODE_ADDRESS },
  device: { collection: COLLECTION_DEVICES_PATH, discover: COLLECTION_DEVICES_PATH },
  card: { collection: CARDS_PATH, discover: SUGGESTIONS_ADDRESS },
};

/** The route pattern of a kind of page in a tab, e.g. `/collection/species/:pageId`. */
export const pushedPagePattern = (tab: PageTab, kind: PageKind): string =>
  `${BASE[kind][tab]}/:${PAGE_ID}`;

/** The address of one page: `/collection/species/<id>`, the id URI-encoded. */
export const pushedPageAddress = (tab: PageTab, kind: PageKind, id: string): string =>
  `${BASE[kind][tab]}/${encodeURIComponent(id)}`;

/** The kind of page an address names, in whichever tab; `null` for every other address. */
export function pushedPageKindOf(pathname: string): PageKind | null {
  for (const kind of Object.keys(BASE) as PageKind[])
    if (PAGE_TABS.some((tab) => pathname.startsWith(`${BASE[kind][tab]}/`))) return kind;
  return null;
}

/** The props of a `Link` that pushes a page of a tab (`search` is the part after the address, e.g. `?page=care-profile`). */
export const pushedPageLink = (tab: PageTab, kind: PageKind, id: string, search = "") => ({
  to: `${pushedPageAddress(tab, kind, id)}${search}`,
  state: pushedState(),
});

/**
 * Whether an entry of the app lies below the current one (SG-NAV-05): a browser knows it by the position of the entry
 * (`idx` above 0 means the app pushed entries before this one, also after a reload); without a browser history (a test
 * router) the state flag of `pushedState` says it. Never true for a direct link or a reload of the first entry, so the
 * chevron never leaves the app.
 *
 * `to` is the place a step leads to. A page a tab brought back lies on the tab's start page (`below`), which need not be
 * that place (a device under "Geräte"): then this is `false`, and the step replaces the page by the place it names.
 */
export function inAppBelow(state: unknown, to?: string): boolean {
  const flags = state as Record<string, unknown> | null;
  const below = flags?.[BELOW];
  if (to !== undefined && flags?.[RESUME_PLACE] === true && typeof below === "string")
    if (to.split(/[?#]/, 1)[0] !== below) return false;
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  if (typeof idx === "number") return idx > 0;
  return flags?.[PAGE_PUSHED] === true;
}

/**
 * Whether the entry below the current one is the page that `isPage` accepts (it gets the pathname the state names), and the
 * app pushed the current entry from it (`pushedFrom`): that is known, not guessed, so a chevron that says "back to <page>"
 * goes there with one step back. For any other history (a link opened in a new tab, a page below that is another one) it is
 * `false`.
 */
export function belowIs(state: unknown, isPage: (pathname: string) => boolean): boolean {
  const below = (state as Record<string, unknown> | null)?.[BELOW];
  return typeof below === "string" && inAppBelow(state) && isPage(below);
}

/**
 * Opens a page of a tab (US-QS-32, SG-NAV-05, DS-59). Below 1024 px the page is a page of its own: a step that pushes, with
 * the focus moving to it, and it replaces the entry of a layer that it leaves behind (Back then lands on the list, not on the
 * layer). From 1024 px, and from a place of the same tab, it opens beside its list, as in a split view: the address keeps the
 * parts of the list (the mode, the sort, the search text), so the list shows what it showed; the row that was chosen keeps the
 * focus (`keepFocus`) and the mark `besideList`, which alone makes its Back and a tap on its tab cut; choosing another page
 * while one is open replaces it, as a change inside the view. From another tab or from Heute it is a step into the tab: a push
 * with a clean address and the focus on the page. `replace` in the options decides alone when it is given.
 */
export function useOpenPage() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const wide = useIsLg();
  return (
    tab: PageTab,
    kind: PageKind,
    id: string,
    options: { replace?: boolean; state?: Record<string, unknown> } = {},
  ): void => {
    const beside = wide && (pathname === PATHS[tab] || pathname.startsWith(`${PATHS[tab]}/`));
    const leavesLayer = new URLSearchParams(search).has(PARAM);
    const replace =
      options.replace ?? (leavesLayer || (beside && pushedPageKindOf(pathname) !== null));
    void navigate(`${pushedPageAddress(tab, kind, id)}${beside ? listParts(search) : ""}`, {
      replace,
      state: pushedState({ ...(beside ? BESIDE_FLAGS : {}), ...options.state }),
    });
  };
}

/**
 * The chevron of a pushed page (SG-NAV-05, SG-NAV-08): named after its parent, the tab ("Zurück zur Sammlung") or the list
 * page of a device or a collector card ("Zurück zu Geräte", SG-HEAD-04), with the target of system Back. A pushed page goes one entry
 * back; a direct link, or a reload with no entry of the app below, replaces it by its parent, so it never leaves the app.
 */
export function useParentBack(
  tab: PageTab,
  kind: PageKind,
): { label: string; onBack: () => void; parent: string } {
  const parent = PARENT[kind][tab];
  // A list page as parent names the chevron; else the tab does (SG-HEAD-04).
  const tabLabel = t(kind === "device" ? "back.devices" : `back.${tab}`);
  return { ...usePlaceBack(parent === CARDS_PATH ? t("back.cards") : tabLabel, parent), parent };
}

/**
 * The chevron of a page that leads back to one fixed place (SG-NAV-05, DS-58): "Zurück zu Konto". When the app pushed the page
 * it goes one entry back; for a direct link or a reload with no entry of the app below, it replaces the page by the place.
 */
export function usePlaceBack(label: string, address: string) {
  const navigate = useNavigate();
  const { state } = useLocation();
  return {
    label,
    onBack: () => {
      if (inAppBelow(state, address)) void navigate(-1);
      else void navigate(address, { replace: true });
    },
  };
}

/** The chevrons to one fixed place: "Sammlung" (its species or its plants), a page of the Sammlung, "Heute", "Konto" (US-QS-32, US-QS-18, SG-HEAD-04). */
export const useSpeciesModeBack = () => usePlaceBack(t("back.collection"), SPECIES_MODE_ADDRESS);
export const usePlantsBack = () => usePlaceBack(t("back.collection"), PLANTS_MODE_ADDRESS);
export const useProgressBack = () => usePlaceBack(t("back.progress"), PROGRESS_PATH);
export const useZonesBack = () => usePlaceBack(t("back.zones"), ZONES_PATH);
export const useDevicesBack = () => usePlaceBack(t("back.collection"), EQUIPMENT_MODE_ADDRESS);
export const useLightReferenceBack = () => usePlaceBack(t("back.locations"), MANAGE_ADDRESS);
export const useTodayBack = () => usePlaceBack(t("back.today"), PATHS.today);
export const useAccountBack = () => usePlaceBack(t("back.account"), PATHS.account);
