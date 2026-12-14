import type { MouseEventHandler, ReactNode } from "react";
import { Link } from "react-router";
import { ChevronRight } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { metaParts } from "./row-parts.meta";

/**
 * An object's name wraps to two lines before it is cut (SG-TYPE-05) and breaks at German syllables, not at any letter, when
 * one word is wider than the column at 200 % text ("Schmetterlings-orchidee", `lang="de"` on the document, issue 2366). A
 * scientific name in the title is italic and carries `hyphens-manual` itself. Its meta line wraps to further lines when it is
 * long (issue 2599): nothing is hidden and the row grows only when needed. It breaks between its " · "
 * parts and not inside one, and never before a dot (`metaParts`, issue 2606); a part wider than the column wraps at its own
 * spaces, and `break-word` lets one word wider than the column break as the last resort only. `text-pretty` keeps a single
 * word from standing alone on the last line of such a part. The meta line of a settings row (the `list` variant) keeps the
 * same parts whole (`metaParts`, SG-TYPE-05, issue 2640); it keeps its own wrap rule, `anywhere`, and its title no clamp.
 */
export const OBJECT_TITLE = "line-clamp-2 hyphens-auto";
export const OBJECT_META = "text-pretty [overflow-wrap:break-word]";
/**
 * The meta line of a settings row breaks at German syllables first, so "überfällig" wraps as "überfäl-lig" and not inside a
 * letter, when one part is wider than the column at 200 % text (`hyphens-auto` with `lang="de"`, issue 2661, as the title and
 * the label); `anywhere` stays the last resort.
 */
const META_LIST = "hyphens-auto [overflow-wrap:anywhere]";

export type RowContentProps = {
  leading: ReactNode;
  title: ReactNode;
  meta: ReactNode;
  trailing: ReactNode;
  current: boolean;
  destructive: boolean;
  /** The amber row of the most urgent item: its meta line and chevron take the warning text colour. */
  warning: boolean;
  chevron: boolean;
  object: boolean;
};

/**
 * The chevron of a row that opens a view or a layer (SG-TOUCH-02, SG-ICON-01): 16 px, neutral, decorative, at the trailing
 * edge. One part for every row, so a row of another look (`LayerRow` of Freunde) draws the same mark (issue 2355). The size is
 * px, not rem: a mark does not double with the text size, so at 200 % text the room is the text's (the text column of a row on a
 * 360 px phone gains 16 px, and a meta part such as "Pflanzen ·" keeps its dot on its line, SG-TYPE-05).
 */
export function RowChevron(props: { warning?: boolean | undefined }) {
  return (
    <ChevronRight
      aria-hidden="true"
      className={cn(
        "size-[16px] shrink-0",
        props.warning ? "text-warning-foreground" : "text-muted-foreground",
      )}
    />
  );
}

/**
 * The inside of a row: the leading mark, the title and meta line, the trailing value and the chevron. The accessible name of
 * a link or button comes from this content, so it holds every visible text in its visible order (WCAG 2.5.3, US-QS-32).
 */
export function RowContent(props: RowContentProps) {
  return (
    <>
      {props.leading !== undefined && (
        <span className="flex shrink-0 items-center">{props.leading}</span>
      )}
      <span className={cn("flex min-w-0 flex-1 flex-col gap-0.5", props.object && "basis-[96px]")}>
        <span
          data-row-name={props.object ? "" : undefined}
          className={cn(
            "text-base [overflow-wrap:anywhere]",
            // A name of an object wraps to two lines (OBJECT_TITLE); the title of a settings row hyphenates at German syllables
            // first, so "Beobachtungen" breaks as "Beobach-tungen" at 200 % text, not "Beobachtun-gen" (issue 1889, SG-TYPE-05).
            props.object ? OBJECT_TITLE : "hyphens-auto",
            props.current ? "font-semibold" : "font-normal",
            props.destructive && "text-destructive",
          )}
        >
          {props.title}
        </span>
        {props.meta !== undefined && (
          <>
            {" "}
            <span
              data-row-meta={props.object ? "" : undefined}
              className={cn(
                "text-sm",
                props.object ? OBJECT_META : META_LIST,
                !props.warning && "text-muted-foreground",
              )}
            >
              {metaParts(props.meta)}
            </span>
          </>
        )}
      </span>
      {props.trailing !== undefined && (
        <>
          {" "}
          <span className="ml-auto max-w-[60%] shrink-0 text-right text-base tabular-nums text-foreground [overflow-wrap:anywhere]">
            {props.trailing}
          </span>
        </>
      )}
      {props.chevron && <RowChevron warning={props.warning} />}
    </>
  );
}

/** The focusable element of a row: a link (`to`), a button (`onClick`) or plain content. */
export function RowElement(props: {
  id: string | undefined;
  to: string | undefined;
  /** The history state of the link (`to`): what the page it opens may read about where it was opened from. */
  linkState?: Record<string, unknown> | undefined;
  /** The link replaces the entry of the current address instead of adding one (a page that a layer opens, SG-NAV-05). */
  replace?: boolean | undefined;
  onClick: MouseEventHandler<HTMLButtonElement> | undefined;
  haspopup: "dialog" | undefined;
  expanded: boolean | undefined;
  current: boolean | undefined;
  look: string;
  children: ReactNode;
}) {
  // The id sits on the focusable element, so a view can return the focus to the row (the Konto index does).
  if (props.to !== undefined)
    return (
      <Link
        id={props.id}
        to={props.to}
        state={props.linkState}
        {...(props.replace ? { replace: true } : {})}
        aria-current={props.current ? "page" : undefined}
        className={props.look}
      >
        {props.children}
      </Link>
    );
  if (props.onClick !== undefined)
    return (
      <Button
        id={props.id}
        type="button"
        variant="ghost"
        size="row"
        onClick={props.onClick}
        aria-haspopup={props.haspopup}
        aria-expanded={props.expanded}
        className={props.look}
      >
        {props.children}
      </Button>
    );
  return (
    <div id={props.id} className={props.look}>
      {props.children}
    </div>
  );
}
