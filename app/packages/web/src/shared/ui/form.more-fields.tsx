import * as React from "react";
import {
  useFormState,
  useWatch,
  type Control,
  type FieldPath,
  type FieldValues,
} from "react-hook-form";
import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import table from "./more-help.de.json";

const ui = texts(table);

type MoreFieldsProps = {
  /** Open while true: a field inside holds a value or a refusal (P-10). */
  forced?: boolean;
  /** Open at the start, closed again by a click: a form that opens on a field of the group, e.g. the photo (US-QS-15). */
  defaultOpen?: boolean;
  /** The summary; "Mehr Angaben" for every optional group of a form (US-QS-24). */
  label?: string;
  className?: string | undefined;
  children: React.ReactNode;
};

/**
 * The optional fields of a form behind "Mehr Angaben" (US-QS-15, US-QS-24, DS-66): closed by default, opened by a click.
 * While a field inside holds a value or a refusal (`forced`), it stays open and its summary does not close it, so nothing
 * is hidden silently (P-10). A refused field takes the focus when the group opens by itself.
 */
export function MoreFields({
  forced = false,
  defaultOpen = false,
  label = ui("fields"),
  className,
  children,
}: MoreFieldsProps) {
  const [manual, setManual] = React.useState(defaultOpen);
  const box = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (forced) box.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [forced]);
  return (
    <details
      open={manual || forced}
      onToggle={(event) => setManual(event.currentTarget.open)}
      className={cn("rounded-lg border border-border", className)}
    >
      <DisclosureSummary
        onClick={(event) => {
          if (forced) event.preventDefault();
        }}
        className="rounded-lg px-3 font-semibold"
      >
        {label}
      </DisclosureSummary>
      {/*
        One column that may shrink (US-QS-15, DS-61): an auto column grows to the widest min-content of a field, so a
        textarea at a large text size pushed the group past the edge of the phone.
      */}
      <div ref={box} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 px-3 pb-3">
        {children}
      </div>
    </details>
  );
}

/** A value that counts as filled: text with a visible character, a number, a chosen option, a file. */
function isFilled(value: unknown): boolean {
  if (typeof value === "string") return value.trim() !== "";
  return value !== undefined && value !== null && value !== false;
}

type FormMoreFieldsProps<T extends FieldValues> = Omit<MoreFieldsProps, "forced"> & {
  control: Control<T>;
  /** The optional fields inside; each one that holds a value or a refusal opens the group. */
  names: readonly FieldPath<T>[];
  /** Further reasons to open, for state outside the form (a chosen photo, a refused upload). */
  forced?: boolean;
};

/** `MoreFields` bound to a react-hook-form control: it opens by itself while one of `names` is filled or refused. */
export function FormMoreFields<T extends FieldValues>({
  control,
  names,
  forced = false,
  ...rest
}: FormMoreFieldsProps<T>) {
  const { errors } = useFormState({ control, name: names });
  const values: unknown = useWatch({ control, name: names });
  const refused = names.some((name) => Boolean((errors as Record<string, unknown>)[name]));
  const filled = (Array.isArray(values) ? values : [values]).some(isFilled);
  return <MoreFields {...rest} forced={forced || refused || filled} />;
}
