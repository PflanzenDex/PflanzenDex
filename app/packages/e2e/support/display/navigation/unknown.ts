import type { Screen } from "../one-screen/register";

// The addresses that name nothing (US-QS-32, issue 2748; SG-STATE-01, SG-STATE-04, F-0103, F-0168): a made-up id on a detail route,
// a sheet of a thing that is not there, and a sheet with nothing to show (the empty account `test7`; the hints page returns to
// "Heute" without a plant, issue 3080, so it uses `test5`: one plant, no hint). Each one is opened by its
// address and judged by `judgeUnknown`: the address stays, the page has a heading and says why nothing is shown, and no sheet
// shows only its title. `id` is the name of its entry in navigation-baseline.json, so it never equals the id of a register screen.
// `home` is the register screen that it belongs to: the probe runs where that screen runs, so a pull request that touches the
// screen (UI_SCREENS), a shard and the full run all cover it, each once.

export interface UnknownAddress {
  id: string;
  home: string;
  account: Screen["account"];
  path: string;
}

/** An id that no row has (a version 4 UUID of zeros). */
const NOBODY = "00000000-0000-4000-8000-000000000000";

export const UNKNOWN_ADDRESSES: readonly UnknownAddress[] = [
  { id: "unknown:friend", home: "friend-collection", account: "test2", path: `/friends/${NOBODY}` },
  { id: "unknown:unlock", home: "unlock-unbekannt", account: "test2", path: "/unlock/unbekannt" },
  { id: "unknown:label", home: "label-unbekannt", account: "test2", path: "/label/unbekannt" },
  {
    id: "unknown:species-page",
    home: "species-profile",
    account: "test2",
    path: "/discover/species/unbekannt",
  },
  {
    id: "unknown:plant",
    home: "collection-plant-layer",
    account: "test2",
    path: `/collection/plant/${NOBODY}`,
  },
  {
    id: "unknown:species-sheet",
    home: "collection-species-layer",
    account: "test2",
    path: "/collection?view=species&sheet=species-Nirgendwo+nichts",
  },
  {
    id: "unknown:device",
    home: "collection-equipment-item",
    account: "test2",
    path: `/collection/device/${NOBODY}`,
  },
  {
    id: "unknown:wish",
    home: "wishlist-wish-page",
    account: "test2",
    path: `/collection/wish/${NOBODY}`,
  },
  { id: "unknown:path", home: "today", account: "test2", path: "/nirgendwo" },
  {
    id: "empty:anniversaries",
    home: "today-anniversaries",
    account: "test7",
    path: "/today/anniversaries",
  },
  { id: "empty:news", home: "today-news", account: "test7", path: "/today/news" },
  {
    id: "empty:bought",
    home: "wishlist-list-bought",
    account: "test7",
    path: "/collection?view=wishlist&list=bought",
  },
  { id: "empty:hints", home: "today-hints", account: "test5", path: "/today/hints" },
  {
    id: "empty:archive",
    home: "collection-view-plants-sheet-archive",
    account: "test7",
    path: "/collection?view=plants&sheet=archive",
  },
];
