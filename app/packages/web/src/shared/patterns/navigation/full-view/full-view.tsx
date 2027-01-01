import { useId, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { PageHeader, type PageHeaderProps } from "../page-header/page-header";

/** `Omit` for each member of a union, so the two kinds of header stay apart. */
type OmitEach<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

type FullViewProps = OmitEach<PageHeaderProps, "headingId" | "className"> & {
  /** The id of the heading; generated when left out, so the region is always named by the h1. */
  headingId?: string;
  className?: string;
  /** What the bar may cut from the title, uncut as the first line of the page (SG-TYPE-05): a meta line, no heading. */
  metaLine?: ReactNode;
  children: ReactNode;
};

/**
 * The frame of a sub-page or a full-view page (US-QS-14, US-QS-15, issue 1031): the `PageHeader` first, then the content
 * region below it. The header has no card around it; the content region fills the rest of the screen and the page keeps
 * its one h1 while the content loads or fails.
 */
export function FullView(props: FullViewProps) {
  const { children, className, headingId, metaLine, ...header } = props;
  const generated = useId();
  const id = headingId ?? generated;
  return (
    <section
      aria-labelledby={id}
      className={cn("flex min-h-0 min-w-0 flex-1 flex-col gap-3", className)}
    >
      <PageHeader {...header} headingId={id} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
        {metaLine ? (
          <p className="m-0 break-words text-sm text-muted-foreground">{metaLine}</p>
        ) : null}
        {children}
      </div>
    </section>
  );
}
