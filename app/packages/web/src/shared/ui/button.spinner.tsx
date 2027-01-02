import { cn } from "@/shared/lib/utils";

/**
 * The one sign of a running write or wait (US-QS-32, SG-BTN-04): a ring in the text colour, still under reduced motion. It is
 * decoration: the control it stands at says `aria-busy`. A caller may only change its size and its colour.
 */
export function Spinner(props: { className?: string | undefined }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none",
        props.className,
      )}
    />
  );
}
