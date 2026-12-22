import { isValidElement, type ReactElement, type ReactNode } from "react";
import { Link } from "react-router";
import type { MenuItem } from "@/shared/patterns/display/panels/menu/menu";
import { Button } from "@/shared/ui/button";

export type BarTextActionProps = {
  /** The word on the button, and the name of the entry when the row has no room for the button: "Bearbeiten". */
  label: string;
  /**
   * Runs when the keeper chooses the action. `from` is the control that holds the focus then: the button, or the trigger of the menu
   * when the action moved into it. A layer that this action opens returns the focus to it.
   */
  onSelect: (from: HTMLElement | null) => void;
  /** An address: the button is then a link to it. `onSelect` still runs when the action sits in the menu, where there is no link. */
  to?: string;
  variant?: "tinted" | "plain";
  size?: "default" | "sm";
  /** The action opens a dialog or sheet (`aria-haspopup="dialog"`). */
  opensDialog?: boolean;
};

/**
 * The trailing text action of a header, e.g. "Bearbeiten" (US-QS-15, SG-HEAD-04, SG-HEAD-05, issue 3067). In the top bar it is a
 * button as long as the row has room. When it has none, the row moves it into the "⋮" menu that follows it as the last action
 * (`yieldedEntries`), after the parent's title beside the chevron and before the title takes a second line, so the actions never
 * wrap to a second row. A row that has no menu after it hosts one itself for a text action that is alone.
 */
export function BarTextAction(props: BarTextActionProps) {
  const { label, onSelect, to, variant = "tinted", size = "default", opensDialog } = props;
  if (to !== undefined)
    return (
      <Button asChild variant={variant} size={size}>
        <Link to={to}>{label}</Link>
      </Button>
    );
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      {...(opensDialog ? { "aria-haspopup": "dialog" as const } : {})}
      onClick={(event) => onSelect(event.currentTarget)}
    >
      {label}
    </Button>
  );
}

/** Whether an action of a header row is a `BarTextAction`, the one kind that can move into the menu. */
export function isBarTextAction(node: ReactNode): node is ReactElement<BarTextActionProps> {
  return isValidElement(node) && node.type === BarTextAction;
}

/**
 * The menu entries of the text actions that moved out of the row. The menu has closed and given the focus back to its trigger when an
 * entry runs, so the focused element is the control a layer returns to.
 */
export function yieldedEntries(nodes: readonly ReactNode[]): MenuItem[] {
  return nodes.filter(isBarTextAction).map(({ props }) => ({
    label: props.label,
    onSelect: () =>
      props.onSelect(document.activeElement instanceof HTMLElement ? document.activeElement : null),
  }));
}
