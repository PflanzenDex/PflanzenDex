import { useLocation, useNavigate } from "react-router";
import { texts } from "@/shared/lib/text-rules/texts";
import { useIsLg } from "@/shared/platform/visibility/use-lg-breakpoint";
import { PARAM, withoutLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer.history";
import {
  CATALOG_ADDRESS,
  COLLECTION_CARD_BASE,
  COLLECTION_DEVICE_BASE,
  COLLECTION_DEVICES_PATH,
  COLLECTION_PLANT_BASE,
  COLLECTION_PROFILE_BASE,
  COLLECTION_WISH_BASE,
  DISCOVER_CARD_BASE,
  EQUIPMENT_MODE_ADDRESS,
  PLANTS_MODE_ADDRESS,
  PATHS,
  PROFILE_BASE,
  SPECIES_MODE_ADDRESS,
  SUGGESTIONS_ADDRESS,
  WISHLIST_MODE_ADDRESS,
} from "../navigation/navigation";
import table from "./pushed-page.de.json";

export { useCardPageId, useDevicePageId, usePlantPageId, useWishPageId } from "./pushed-page.ids";
export { useDevicesPage } from "./pushed-page.ids";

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
  card: { collection: SPECIES_MODE_ADDRESS, discover: SUGGESTIONS_ADDRESS },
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

/**
 * History state of an entry the app pushed for a page: the chevron then goes back. Browsers also record the position of an
 * entry (`history.state.idx`), which stays after a reload and which a layer of the page cannot drop; `inAppBelow` reads that first.
 */
export const PAGE_PUSHED = "pagePushed";
export const pushedState = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  [PAGE_PUSHED]: true,
  ...extra,
});

/** What the history state of a page pushed from another page names about it: the pathname of the page that lies below. */
const BELOW = "below";
/**
 * History state of a page that a page of its own pushes (a sub-page of a plant): it names the page it was opened from, so its
 * chevron goes one entry back only when that entry is the page it leads to (`belowIs`, SG-NAV-05).
 */
export const pushedFrom = (pathname: string): Record<string, unknown> =>
  pushedState({ [BELOW]: pathname });

/** The props of a `Link` that pushes a page of a tab (`search` is the part after the address, e.g. `?sheet=care`). */
export const pushedPageLink = (tab: PageTab, kind: PageKind, id: string, search = "") => ({
  to: `${pushedPageAddress(tab, kind, id)}${search}`,
  state: pushedState(),
});

/**
 * Whether an entry of the app lies below the current one (SG-NAV-05): a browser knows it by the position of the entry
 * (`idx` above 0 means the app pushed entries before this one, also after a reload); without a browser history (a test
 * router) the state flag of `pushedState` says it. Never true for a direct link or a reload of the first entry, so the
 * chevron never leaves the app.
 */
export function inAppBelow(state: unknown): boolean {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  if (typeof idx === "number") return idx > 0;
  return (state as Record<string, unknown> | null)?.[PAGE_PUSHED] === true;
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
 * focus (`keepFocus`); and choosing another page while one is open replaces it, as a change inside the view (one Back leaves
 * the view). From another tab, or from a place that is no tab (Heute), it is a step into the tab: a push with a clean address
 * and the focus on the page. `replace` in the options decides alone when it is given.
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
    void navigate(`${pushedPageAddress(tab, kind, id)}${beside ? withoutLayer(search) : ""}`, {
      replace,
      state: pushedState({ ...(beside ? { keepFocus: true } : {}), ...options.state }),
    });
  };
}

/**
 * The chevron of a pushed page (SG-NAV-05, SG-NAV-08): named after its parent, the tab ("Zurück zur Sammlung") or, for a
 * device, the list page ("Zurück zu Geräte", SG-HEAD-04), with the target of system Back. A pushed page goes one entry
 * back; a direct link, or a reload with no entry of the app below, replaces it by its parent, so it never leaves the app.
 */
export function useParentBack(
  tab: PageTab,
  kind: PageKind,
): { label: string; onBack: () => void; parent: string } {
  const parent = PARENT[kind][tab];
  return { ...usePlaceBack(t(kind === "device" ? "back.devices" : `back.${tab}`), parent), parent };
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
      if (inAppBelow(state)) void navigate(-1);
      else void navigate(address, { replace: true });
    },
  };
}

/** The chevron of the list "Geräte" (US-QS-32): one step back, or to the equipment for a direct link. */
export const useDevicesBack = () => usePlaceBack(t("back.collection"), EQUIPMENT_MODE_ADDRESS);

/** The chevrons of the lists of "Heute" and of the Prüfliste and Betreiber pages of "Konto" (US-QS-18, US-BES-10, US-ACC-05). */
export const useTodayBack = () => usePlaceBack(t("back.today"), PATHS.today);
export const useAccountBack = () => usePlaceBack(t("back.account"), PATHS.account);
