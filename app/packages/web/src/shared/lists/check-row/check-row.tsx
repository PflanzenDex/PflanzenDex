import { Check } from "lucide-react";
import { forwardRef, type ChangeEventHandler, type FocusEventHandler, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { Checkbox } from "@/shared/ui/checkbox";
import { HAIRLINE } from "../grouped-list/group-classes";
import { metaParts } from "../grouped-list/row-parts/row-parts.meta";
import { Thumbnail } from "../object-row/object-row";

export type CheckRowProps = {
  /** The name of the entry: it wraps and is never cut (SG-LIST-03). */
  title: ReactNode;
  /** The meta line under the name: it wraps too (a place, a fact), between its " · " parts (SG-TYPE-05). */
  meta?: ReactNode;
  /** The picture's address; the drawn placeholder shows while there is none (SG-PHOTO-02). */
  src?: string | undefined;
  /** No picture box: a list of facts and no objects (SG-LIST-03), for example the signs of a repot. */
  plain?: boolean | undefined;
  /** The field's name, so a form and the tests reach the box by it. */
  name?: string | undefined;
  checked: boolean;
  /** The refused choice (P-10): the row shows a destructive ring, the message stands at the field. */
  invalid?: boolean | undefined;
  disabled?: boolean | undefined;
  onChange: ChangeEventHandler<HTMLInputElement>;
  onBlur?: FocusEventHandler<HTMLInputElement> | undefined;
  /** The host already wraps the row (the `li` of a `ScrollEntries` list); without it the row is an `li` of a `GroupedList`. */
  bare?: boolean | undefined;
  className?: string | undefined;
};

/**
 * One row of a list in which the keeper chooses several entries (US-QS-32, SG-CTRL-02, SG-TOUCH-01): the name, an optional
 * meta line and, on a chosen row only, a check mark at the trailing edge. The row is the label of a real checkbox that is
 * transparent and lies over the whole row, so the whole row is the target (44 px high at least), a keyboard probe finds the box
 * and the keyboard, the screen reader and the form keep a checkbox. The mark is drawn from the state of the box and is never the
 * only cue: the box says "checked". Its room stays reserved, so a choice moves no text. A control that a form sends
 * as a consent stays a `Checkbox` with its label (SG-CTRL-02).
 */
export const CheckRow = forwardRef<HTMLInputElement, CheckRowProps>(function CheckRow(props, ref) {
  const row = (
    <Checkbox
      ref={ref}
      name={props.name}
      // The box lies over the whole row and shows nothing of its own (`appearance-none`): its ring is the row's ring, and it lies
      // inside the row (`ring-inset`, an inset outline in forced colors), so a group that clips its rows never cuts it (WCAG 2.4.7).
      className="absolute inset-0 m-0 size-full cursor-pointer appearance-none rounded-control bg-transparent focus-visible:ring-inset focus-visible:ring-offset-0 aria-invalid:outline-offset-[-2px]"
      rowClassName={cn(
        "group relative min-w-0 gap-0 rounded-control py-2 pr-4 [&>span]:min-w-0 [&>span]:flex-1",
        // A row of an inset group (SG-SHAPE-08): the text 16 px inside, or the thumbnail 8 px inside and the text at 72 px.
        props.plain === true ? "min-h-11 pl-4" : "min-h-14 pl-2",
        props.className,
      )}
      checked={props.checked}
      invalid={props.invalid === true}
      disabled={props.disabled}
      onChange={props.onChange}
      onBlur={props.onBlur}
    >
      <span className="flex min-w-0 items-center gap-2">
        {props.plain === true ? null : <Thumbnail src={props.src} alt="" />}
        <span data-check-text="" className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="hyphens-auto break-words">{props.title}</span>
          {props.meta === undefined ? null : (
            <>
              {/* Renders nothing in the flex column; the row's name reads "Aloe Bad", not "AloeBad" (WCAG 2.5.3). */}{" "}
              <span className="break-words text-sm text-muted-foreground">
                {metaParts(props.meta)}
              </span>
            </>
          )}
        </span>
        {/* In px, not rem, as `RowChevron`: a mark does not double with the text size, so the name keeps the room at 200 %. */}
        <Check
          aria-hidden="true"
          className="size-[24px] shrink-0 text-primary opacity-0 group-has-[:checked]:opacity-100 forced-colors:text-[Highlight]"
        />
      </span>
    </Checkbox>
  );
  if (props.bare === true) return row;
  // The hairline starts where the text starts (SG-SHAPE-08).
  return (
    <li
      className={cn(
        "min-w-0",
        HAIRLINE,
        props.plain !== true && "before:left-[72px] flat:before:left-[64px]",
      )}
    >
      {row}
    </li>
  );
});
