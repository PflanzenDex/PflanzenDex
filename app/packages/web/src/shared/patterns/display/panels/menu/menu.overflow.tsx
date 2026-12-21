import { createContext, useContext, type ReactNode } from "react";
import type { MenuItem } from "./menu.row";

const MenuOverflowContext = createContext<readonly MenuItem[]>([]);

/**
 * The entries that a header row hands to the menu in it, because the top bar has no room for them as buttons (US-QS-15,
 * SG-HEAD-04, issue 3067): the text action "Bearbeiten" yields into the "⋮" menu. The `Menu` below reads them and shows
 * them in front of its own entries. Only the row's own provider sets them; a menu elsewhere sees none.
 */
export function MenuOverflow(props: { value: readonly MenuItem[]; children: ReactNode }) {
  return (
    <MenuOverflowContext.Provider value={props.value}>
      {props.children}
    </MenuOverflowContext.Provider>
  );
}

/** The entries a header row handed to this menu: none outside such a row. */
export function useMenuOverflow(): readonly MenuItem[] {
  return useContext(MenuOverflowContext);
}
