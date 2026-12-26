// Public interface of the locked rows (US-ONB-05): the page of the locked entries and the tile of "Heute".
// The routes import it directly: the shell's first load does not carry the rows (NFR-12).
export { LockedPage, LockedTile } from "./collapsed-rows/collapsed-rows";
