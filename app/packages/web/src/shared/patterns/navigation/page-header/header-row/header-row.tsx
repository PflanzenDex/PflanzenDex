import { isValidElement, type ReactNode } from "react";
import { Link } from "react-router";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { barRow, barTitle, contentRow, contentTitle } from "../../nav-item";

/**
 * The way back of a page (US-QS-14): an icon-only chevron of 44 px (DS-15, DS-17), a ghost button because going back is a
 * tertiary action (ADR 0017). Its accessible name names the target in full, e.g. "Zurück zu Freunde". It is a link to an
 * address, or a callback for a way back inside one view (the list of the species, the Sammlung).
 */
export type PageBack =
  | { label: string; to: string; state?: unknown; className?: string }
  | { label: string; onBack: () => void; className?: string };

/** At most two trailing actions (SG-HEAD-04, SG-HEAD-05). */
export type PageActions = readonly [ReactNode] | readonly [ReactNode, ReactNode];

const KEEP_WORD = "hyphens-manual"; // a hyphenation point would lower the minimum to a syllable: "Samm-lung" (issue 2231)

/**
 * The minimum width of the title (NFR-13). With an action the title is at least its longest word and no word breaks
 * inside (issue 1230): the row wraps and the action goes under the title (issue 1177). The longest word grows with the
 * text, so the action wraps instead of squeezing the title. A title beside a way back without an action claims 230 px or
 * its longest word, whichever is more: when the row cannot give that, it wraps and the back control sits above the title
 * (issues 1226, 1254). The 230 px do not grow with the text, the longest word does; `break-word` keeps that word in the
 * minimum (`anywhere` would remove it) and `max-w-full` caps it, so only a word wider than the whole column breaks. Both
 * keep the word whole (KEEP_WORD). Any other title keeps 5 rem and the hyphenation of every h1 (issue 1315).
 */
function titleMinimum(hasBack: boolean, hasAction: boolean): string {
  if (hasAction) return `min-w-min flex-1 [overflow-wrap:normal] ${KEEP_WORD}`;
  if (hasBack) return `max-w-full grow basis-[230px] [overflow-wrap:break-word] ${KEEP_WORD}`;
  return contentTitle;
}

/**
 * The title in the bar beside an action: at least its longest word, as in the content (issue 1230). Shrinking it to zero
 * made the bar 616 px tall at 200 % text (the title wrapped letter by letter), and the page grew past the window (FX-44).
 */
const BAR_TITLE_WITH_ACTION = `min-w-min flex-1 [overflow-wrap:normal] ${KEEP_WORD} text-base font-semibold`;
/** The title in the bar: Headline (17 px semibold) without an action (`barTitle`, nav-item), with one the longer variant. */
export const barTitleClass = (hasAction: boolean): string =>
  hasAction ? BAR_TITLE_WITH_ACTION : barTitle;
/** The icon-only way back. It carries no `title`: a native tooltip cannot be closed with Esc (US-QS-12, 1.4.13). */
function BackControl(props: { back: PageBack }) {
  const { back } = props;
  const classes = cn("shrink-0", back.className);
  if ("to" in back)
    return (
      <Button asChild variant="ghost" size="icon" aria-label={back.label} className={classes}>
        <Link to={back.to} state={back.state}>
          <ChevronLeft aria-hidden="true" className="size-5" />
        </Link>
      </Button>
    );
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={back.label}
      className={classes}
      onClick={back.onBack}
    >
      <ChevronLeft aria-hidden="true" className="size-5" />
    </Button>
  );
}

/** The trailing actions of a header, each in a wrapper that keeps its place by the key of its element. */
export function HeaderActions(props: { nodes: readonly ReactNode[] }) {
  return props.nodes.map((node, index) => (
    // An action keeps its place by the key of its element: when a further action joins the row ("+" before "Ansicht"),
    // the ones that were there are not mounted again, and a focused one keeps its focus (US-QS-32).
    <div
      key={isValidElement(node) && node.key !== null ? node.key : index}
      className="min-w-0 max-w-full shrink-0 [&>*]:max-w-full"
    >
      {node}
    </div>
  ));
}

/** The row: the way back, the heading and the actions. In the bar it is the bar's row; in the content it is the page's. */
export function HeaderRow(props: {
  inBar: boolean;
  heading: "h1" | "h2";
  title: ReactNode;
  headingId: string | undefined;
  fallback: boolean;
  back: PageBack | undefined;
  actions: readonly ReactNode[];
  className: string | undefined;
}) {
  const { inBar, back, actions } = props;
  const Heading = props.heading;
  const headingClass = inBar
    ? barTitleClass(actions.length > 0)
    : cn(
        titleMinimum(Boolean(back), actions.length > 0),
        "font-semibold",
        Heading === "h1" ? "text-xl" : "text-base",
      );
  return (
    <div data-page-header="" className={cn(inBar ? barRow : contentRow, props.className)}>
      {back ? <BackControl back={back} /> : null}
      <Heading
        {...(props.headingId ? { id: props.headingId } : {})}
        {...(props.fallback ? { "data-route-fallback": "" } : {})}
        className={headingClass}
      >
        {props.title}
      </Heading>
      <HeaderActions nodes={actions} />
    </div>
  );
}
