import { Check } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";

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
};

/** Every entry the keyboard can reach: the plain items and the radios, not a disabled one, never the separator. */
export const ITEM = '[role^="menuitem"]:not(:disabled)';

/** The line before an entry that starts a new group (SG-HEAD-05); no stop of the keyboard. */
export function MenuSeparator() {
  return <hr className="my-0.5 border-border" />;
}

/**
 * One entry of a `Menu`. A choice ends in a check mark that is always laid out and only shown on the current choice,
 * so the text does not move when the choice changes; the mark is decorative, the state is `aria-checked`.
 */
export function MenuRow(props: { item: MenuItem; onChoose: () => void }) {
  const { item } = props;
  const choice = item.checked !== undefined;
  return (
    <Button
      role={choice ? "menuitemradio" : "menuitem"}
      {...(choice ? { "aria-checked": item.checked } : {})}
      type="button"
      variant="ghost"
      tabIndex={-1}
      disabled={item.disabled ?? false}
      onClick={() => {
        props.onChoose();
        item.onSelect();
      }}
      className={cn(
        // The text wraps and the row grows with it: at 200 % text no entry is cut (US-QS-32, F-0209). A row keeps the
        // Button's min-height, not a fixed one, and `whitespace-normal` holds even under an inherited nowrap.
        "justify-start whitespace-normal rounded-control px-3 text-left",
        item.destructive && "text-destructive hover:text-destructive",
      )}
    >
      {choice ? (
        <>
          <span className="min-w-0 flex-1 break-words">{item.label}</span>
          <Check
            aria-hidden="true"
            className={cn(
              "size-5 text-primary forced-colors:text-[Highlight]",
              item.checked ? "opacity-100" : "opacity-0",
            )}
          />
        </>
      ) : (
        item.label
      )}
    </Button>
  );
}
