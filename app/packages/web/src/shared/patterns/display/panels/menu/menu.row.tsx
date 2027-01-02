import * as React from "react";
import { Check } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { NetworkReason, useNetworkGate } from "@/shared/ui/button.network-gate";

export type MenuItem = {
  label: string;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /**
   * A choice among the entries that carry this flag (SG-CTRL-02, SG-HEAD-05): the entry is a `menuitemradio`, and the
   * one with `true` shows the check mark. An entry without the flag is a plain `menuitem` (an action or a page).
   */
  checked?: boolean;
  /** A separator stands before this entry: it divides the choices from the secondary lists (SG-HEAD-05). */
  separated?: boolean;
  /** The entry writes at once: offline it is inactive and says why below its label (US-QS-30, SG-BTN-05). */
  needsNetwork?: boolean;
};

/** Every entry the keyboard can reach: the plain items and the radios, not a disabled one, never the separator. */
export const ITEM = '[role^="menuitem"]:not(:disabled)';

/** The line before an entry that starts a new group (SG-HEAD-05); no stop of the keyboard. */
export function MenuSeparator() {
  return <hr className="my-1 border-border" />;
}

/**
 * One entry of a `Menu`. A choice ends in a check mark that is always laid out and only shown on the current choice,
 * so the text does not move when the choice changes; the mark is decorative, the state is `aria-checked`. An entry that
 * writes at once (`needsNetwork`) stays reachable offline, is shown inactive and names the reason; its press does nothing
 * and the menu stays open (US-QS-30).
 */
export function MenuRow(props: { item: MenuItem; onChoose: () => void }) {
  return props.item.needsNetwork ? <NetworkMenuRow {...props} /> : <Entry {...props} />;
}

/** The entry that writes at once: the gate is set here, so a plain entry subscribes to nothing. */
function NetworkMenuRow(props: { item: MenuItem; onChoose: () => void }) {
  const gate = useNetworkGate(undefined, undefined);
  return <Entry {...props} offline={gate.offline ? gate.reasonId : undefined} />;
}

/** `offline` is the id of the reason line of an entry that cannot run now, else `undefined`. */
function Entry(props: { item: MenuItem; onChoose: () => void; offline?: string | undefined }) {
  const { item, offline } = props;
  const choice = item.checked !== undefined;
  const labelId = React.useId();
  return (
    <Button
      role={choice ? "menuitemradio" : "menuitem"}
      {...(choice ? { "aria-checked": item.checked } : {})}
      type="button"
      variant="ghost"
      tabIndex={-1}
      disabled={item.disabled ?? false}
      {...(offline === undefined
        ? {}
        : { "aria-disabled": true, "aria-labelledby": labelId, "aria-describedby": offline })}
      onClick={() => {
        if (offline !== undefined) return;
        props.onChoose();
        item.onSelect();
      }}
      className={cn(
        // The text wraps and the row grows with it: at 200 % text no entry is cut (US-QS-32, F-0209). A row keeps the
        // Button's min-height, not a fixed one, and `whitespace-normal` holds even under an inherited nowrap.
        "justify-start whitespace-normal rounded-control px-3 text-left",
        item.destructive && "text-destructive hover:text-destructive",
        // Offline the reason stands below the label; the entry is neutral, not faded (SG-BTN-05).
        offline !== undefined && "flex-col items-start gap-0 py-2",
      )}
    >
      {offline === undefined ? (
        <Label item={item} off={item.disabled ?? false} />
      ) : (
        <>
          <span id={labelId} className="flex w-full items-center gap-2">
            <Label item={item} off />
          </span>
          <NetworkReason id={offline} className="font-normal" />
        </>
      )}
    </Button>
  );
}

/** The word of an entry, with the check mark of a choice; the mark of an entry that takes no press is neutral too. */
function Label({ item, off }: { item: MenuItem; off: boolean }) {
  if (item.checked === undefined) return item.label;
  return (
    <>
      <span className="min-w-0 flex-1 break-words">{item.label}</span>
      <Check
        aria-hidden="true"
        className={cn(
          "size-5",
          off
            ? "forced-colors:text-[color:GrayText]"
            : "text-primary forced-colors:text-[Highlight]",
          item.checked ? "opacity-100" : "opacity-0",
        )}
      />
    </>
  );
}
