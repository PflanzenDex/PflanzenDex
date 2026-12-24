import { createContext, useContext, type ReactNode } from "react";
import { GROUP } from "@/shared/lists/grouped-list/group-classes";

// Whether a row that opens a layer stands in a group: it then is a flat row of the group and no surface of its own.
const InGroup = createContext(false);

export const useInLayerPartGroup = () => useContext(InGroup);

/**
 * Rows that open layers as one inset grouped list (US-QS-32, SG-SHAPE-03): one surface, a hairline between two rows and
 * their text 16 px inside (SG-SHAPE-08). A `LayerPart` or `LayerOpenRow` inside it draws no border of its own; every
 * child is one row or renders nothing. `bare` draws no box of its own: a scrolling list inside draws the group
 * (`ROW_GROUP` on `ScrollEntries`), and its rows are flat rows of that group.
 */
export function LayerPartGroup(props: { children: ReactNode; bare?: boolean }) {
  return (
    <InGroup.Provider value={true}>
      {props.bare ? props.children : <div className={GROUP}>{props.children}</div>}
    </InGroup.Provider>
  );
}

/** The content of a layer is no part of the group its opener row stands in. */
export function OutsideLayerPartGroup(props: { children: ReactNode }) {
  return <InGroup.Provider value={false}>{props.children}</InGroup.Provider>;
}
