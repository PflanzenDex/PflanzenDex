import { createContext, useContext, type ReactNode } from "react";
import { FLAT_GROUP, GROUP } from "../group-classes";

// Whether the groups stand on a card of their own colour.
const Flat = createContext(false);

/** The classes of the list of a group: without a surface of its own under `FlatGroups`. */
export const useGroupClass = () => (useContext(Flat) ? FLAT_GROUP : GROUP);

/**
 * The groups under it stand on a card of their own colour, the card of the side pane: a group would show no surface there, so
 * its rows stand on the edge of the text around them (SG-SHAPE-06, issue 3239).
 */
export function FlatGroups(props: { children: ReactNode }) {
  return <Flat.Provider value={true}>{props.children}</Flat.Provider>;
}
