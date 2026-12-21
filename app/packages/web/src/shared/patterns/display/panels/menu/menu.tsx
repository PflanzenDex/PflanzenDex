import * as React from "react";
import { cn } from "@/shared/lib/utils";
import { ITEM, MenuRow, MenuSeparator, type MenuItem } from "./menu.row";
import { useMenuOverflow } from "./menu.overflow";
import { MenuTrigger } from "./menu.trigger";
import { popupAlignClass, popupPanelClass, usePopup, type PopupAlign } from "../popover/use-popup";

export type { MenuItem } from "./menu.row";

export type MenuProps = {
  /** Accessible name of the menu and, without `triggerText`, of the icon trigger, e.g. "Weitere Aktionen" (German). */
  label: string;
  /** A visible word on the trigger instead of the icon, e.g. "Ansicht" (SG-HEAD-05); the word is the trigger's name. */
  triggerText?: string;
  items: readonly MenuItem[];
  align?: PopupAlign;
  className?: string;
};

/** Opening puts the focus on the current choice, else on the first entry (SG-CTRL-02). */
const entryToFocus = (panel: HTMLElement | null) =>
  panel?.querySelector<HTMLElement>(`${ITEM}[aria-checked="true"]`) ??
  panel?.querySelector<HTMLElement>(ITEM);

/** Moves focus over the enabled items for Up, Down, Home and End (wrapping). */
function moveFocus(event: React.KeyboardEvent<HTMLElement>) {
  const list = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(ITEM));
  const at = list.indexOf(document.activeElement as HTMLElement);
  const to = {
    ArrowDown: (at + 1) % list.length,
    ArrowUp: (at <= 0 ? list.length : at) - 1,
    Home: 0,
    End: list.length - 1,
  }[event.key];
  if (to === undefined) return;
  event.preventDefault();
  list[to]?.focus();
}

/** The entries that a header row handed over, then the menu's own after a separator (SG-HEAD-05); unchanged without any. */
function withOverflow(handed: readonly MenuItem[], own: readonly MenuItem[]): readonly MenuItem[] {
  if (handed.length === 0) return own;
  return [...handed, ...own.map((item, at) => (at === 0 ? { ...item, separated: true } : item))];
}

/**
 * Dropdown menu for overflow actions (US-QS-07, DS-34): an icon button with `aria-haspopup="menu"` and a `menu` of
 * `menuitem` buttons with roving focus. Enter, Space, a click or ArrowDown on the trigger opens it on the first item;
 * Up, Down, Home and End move; choosing runs the action and returns focus to the trigger; Escape does the same
 * without an action; Tab leaves and closes. Only for secondary actions: the main action stays a visible button.
 *
 * US-QS-32 (SG-HEAD-05, SG-CTRL-02): `triggerText` makes the trigger a tinted text button (the menu "Ansicht" of the
 * Sammlung bar). An entry with `checked` is a `menuitemradio` with the check mark of the icon set at its end (the current
 * arrangement; the mark is invisible on the others, so the labels stay aligned); opening puts the focus on the checked
 * entry. An entry with `separated` stands after a separator (the secondary lists below the arrangement).
 *
 * US-QS-32 (F-0209, F-0356, SG-SHEET-02, SG-TOUCH-01, issue 2700): the menu stays at least 16 px inside both window edges,
 * its width is at most 100vw minus 32 px and its entries wrap instead of being cut. It stays inside the visible window
 * vertically too: when it does not fit below the trigger (the "Mehr" menu of a plant in a layer at half height) it opens
 * above it, and when it fits in neither place it takes the side with more room, is cut to that room and scrolls, so
 * every entry stays reachable (`placeInWindow`). Escape and a press outside close the menu only, not a dialog or sheet
 * around it (`usePopup`).
 *
 * US-QS-15 (SG-HEAD-04, issue 3067): in the row of a top bar the menu also takes the entries that the row could not fit as
 * buttons (`MenuOverflow`); they stand first, and a separator divides them from the menu's own entries.
 */
export function Menu(props: MenuProps) {
  const { open, setOpen, close, rootRef, triggerRef, panelRef } = usePopup();
  const id = React.useId();
  const items = withOverflow(useMenuOverflow(), props.items);
  React.useEffect(() => {
    if (open) entryToFocus(panelRef.current)?.focus();
  }, [open, panelRef]);

  return (
    <div ref={rootRef} className={cn("relative inline-block", props.className)}>
      <MenuTrigger
        triggerRef={triggerRef}
        label={props.label}
        text={props.triggerText}
        open={open}
        controls={open ? id : undefined}
        onToggle={() => setOpen(!open)}
        onOpen={() => setOpen(true)}
      />
      {open ? (
        <div
          ref={panelRef}
          id={id}
          role="menu"
          aria-label={props.label}
          onKeyDown={moveFocus}
          className={cn(
            popupPanelClass,
            popupAlignClass(props.align ?? "end"),
            // A rem minimum grows with the text size and would exceed the window at 200 %; the px cap keeps it inside.
            "grid min-w-[min(12rem,calc(100vw-32px))] gap-1",
          )}
        >
          {items.map((item) => (
            <React.Fragment key={item.label}>
              {item.separated ? <MenuSeparator /> : null}
              <MenuRow item={item} onChoose={close} />
            </React.Fragment>
          ))}
        </div>
      ) : null}
    </div>
  );
}
