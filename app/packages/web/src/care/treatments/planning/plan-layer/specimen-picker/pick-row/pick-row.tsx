import { Check } from "lucide-react";
import { forwardRef, type ChangeEventHandler, type FocusEventHandler } from "react";
import { Thumbnail } from "@/shared/lists/object-row/object-row";
import { Checkbox } from "@/shared/ui/checkbox";

/**
 * One plant of the pick list of "Behandlung planen" (F-0109, US-BEH-01): the shape of the object rows of the app (a 56 px
 * thumbnail, the plant's name, the location as the meta line) and one check mark at the trailing edge. The row is the label of a
 * real checkbox that is transparent and lies over the whole row (so a keyboard probe finds it, not covered), so the keyboard, the screen reader and the form keep a checkbox; the whole row is the
 * hit area (SG-TOUCH-01). The mark is drawn from the state of the box, so it is never the only cue: the box says "checked".
 */
export const PickRow = forwardRef<
  HTMLInputElement,
  {
    name: string;
    /** The meta line: the location, or "Standort unbekannt" (P-08). */
    place: string;
    /** The field's name, so the form and the tests reach the box by it. */
    field: string;
    checked: boolean;
    invalid: boolean;
    onChange: ChangeEventHandler<HTMLInputElement>;
    onBlur: FocusEventHandler<HTMLInputElement>;
  }
>(function PickRow(props, ref) {
  return (
    <Checkbox
      ref={ref}
      name={props.field}
      className="absolute inset-0 m-0 size-full cursor-pointer opacity-0"
      rowClassName="group relative min-h-14 min-w-0 gap-0 rounded-control p-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
      checked={props.checked}
      invalid={props.invalid}
      onChange={props.onChange}
      onBlur={props.onBlur}
    >
      <span className="flex min-w-0 items-center gap-3">
        <Thumbnail src={undefined} alt="" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="break-words font-semibold">{props.name}</span>
          <span className="break-words text-sm text-muted-foreground">{props.place}</span>
        </span>
        <span
          aria-hidden="true"
          className="flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-border text-primary-foreground group-has-[:checked]:border-primary group-has-[:checked]:bg-primary group-has-[:checked]:[&>svg]:opacity-100 group-has-[[aria-invalid]]:border-destructive forced-colors:group-has-[:checked]:border-[Highlight] forced-colors:group-has-[:checked]:bg-[Highlight]"
        >
          <Check className="size-4 opacity-0" />
        </span>
      </span>
    </Checkbox>
  );
});
