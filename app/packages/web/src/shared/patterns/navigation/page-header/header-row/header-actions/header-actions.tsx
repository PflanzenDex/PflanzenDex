import { isValidElement, type ReactNode } from "react";
import { Menu, type MenuItem } from "@/shared/patterns/display/panels/menu/menu";
import { MenuOverflow } from "@/shared/patterns/display/panels/menu/menu.overflow";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./header-actions.de.json";

const t = texts(table);

const ACTION_SLOT = "min-w-0 max-w-full shrink-0 [&>*]:max-w-full";

/** One object for "no entries", so that the context of the other actions never changes. */
const NO_ENTRIES: readonly MenuItem[] = [];

/**
 * The trailing actions of a header, each in a wrapper that keeps its place by the key of its element. `overflow` holds the
 * entries of the text actions that moved out of a bar row (US-QS-15, issue 3067): the menu after them, the last action, takes
 * them in front of its own entries; a row with no action left hosts a menu for them itself.
 *
 * Every action sits in a `MenuOverflow`, also without any entry: a wrapper that came and went with the entries would mount
 * the action again each time the row yields, which closes an open menu and drops the focus.
 */
export function HeaderActions(props: {
  nodes: readonly ReactNode[];
  overflow?: readonly MenuItem[];
}) {
  const { nodes, overflow = NO_ENTRIES } = props;
  if (nodes.length === 0 && overflow.length > 0)
    return (
      <div className={ACTION_SLOT}>
        <Menu label={t("more")} items={overflow} />
      </div>
    );
  return nodes.map((node, index) => (
    // An action keeps its place by the key of its element: when a further action joins the row ("+" before "Ansicht"),
    // the ones that were there are not mounted again, and a focused one keeps its focus (US-QS-32).
    <div key={isValidElement(node) && node.key !== null ? node.key : index} className={ACTION_SLOT}>
      <MenuOverflow value={index === nodes.length - 1 ? overflow : NO_ENTRIES}>{node}</MenuOverflow>
    </div>
  ));
}
