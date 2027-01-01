import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { Skeleton } from "@/shared/ui/skeleton";

/** An A4 sheet holds labels of 70 x 37 mm, three in a row; the single format is one 62 mm label per page. */
export type PrintLabelFormat = "sheet" | "single";

// Tailwind reads class names as literals, so the sizes are written out here, not built from variables.
const SIZE: Record<PrintLabelFormat, string> = {
  sheet: "h-[37mm] w-[70mm]",
  single: "h-[37mm] w-[62mm] [&:not(:last-child)]:break-after-page",
};

/**
 * The place of one label on screen while it loads (US-QS-14, DS-52, issue 1697): a block in the size of the label, which
 * the label owns, so what follows does not move when the label arrives. Decorative, as every skeleton block is.
 */
export function PrintLabelSkeleton({ format = "sheet" }: { format?: PrintLabelFormat }) {
  return <Skeleton data-skeleton="print-label" className={cn("max-w-full", SIZE[format])} />;
}

/**
 * One printed label in millimeters (US-BES-17, US-QS-15, issue 3121): the code on the left, a title and a line below it on
 * the right, black on white in both colour schemes. The label owns its sizes: the code gets the class of its 30 mm box.
 */
export function PrintLabel(props: {
  format: PrintLabelFormat;
  code: (className: string) => ReactNode;
  /** The name; a part of it may stand in italics (a scientific name, SG-TYPE-06). */
  title: ReactNode;
  subtitle?: string | null;
}) {
  return (
    <article
      data-format={props.format}
      className={cn(
        "flex items-center gap-[2mm] overflow-hidden bg-white p-[2mm] text-black",
        SIZE[props.format],
      )}
    >
      {props.code("size-[30mm] shrink-0")}
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-semibold leading-tight">{props.title}</p>
        {props.subtitle ? (
          <p className="break-words text-xs leading-tight">{props.subtitle}</p>
        ) : null}
      </div>
    </article>
  );
}
