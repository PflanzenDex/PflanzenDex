import {
  isValidElement,
  type ComponentProps,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { barRow, barTitle, contentRow, contentTitle } from "../../nav-item";
import { inAppBelow } from "../../pushed-page/pushed-page";
import { parentTitle } from "./back-title";

/**
 * The way back of a page (US-QS-14, SG-HEAD-04): the chevron and, when it fits, the title of the parent page (the label without
 * its "Zurück zu"), 44 px high (DS-15, DS-17); a ghost button because going back is a tertiary action (ADR 0017). Its
 * accessible name names the target in full, e.g. "Zurück zu Freunde", so the visible title is part of it (WCAG 2.5.3). It is a
 * link to an address, or a callback for a way back inside one view (the list of the species, the Sammlung).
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
/**
 * What the parent's title may take of the row (SG-HEAD-04): the chevron box (36 px wide, in px so a larger text size does not grow it), the room right of the title (12 px) and the
 * title at 0.62 em for each character, the widest average glyph of a regular face that was measured (nav-item `barWords`: 0.603
 * em semibold). When that is more than 45 % of the row, the width of the title is 0 and the chevron stands alone: all or nothing,
 * never a cut word. The sum is in `em`, so a larger text size hides the title sooner and the row never grows from it; the row
 * is the size container (`cqi`). The clamp turns a negative room into 0 and a positive one into "as wide as it is".
 */
const BACK_TITLE_WIDTH =
  "[max-width:clamp(0px,calc((45cqi_-_48px_-_var(--back-chars)_*_0.62em)_*_1000),1000px)]";
/** The row that holds a way back with a title is the size container the title measures itself by (`BACK_TITLE_WIDTH`). */
const BACK_ROW = "[container-type:inline-size] w-full";

/**
 * The link of a chevron that leads to an address does the step system Back does (SG-NAV-05, issue 2011): with an entry of the
 * app below the page it goes one entry back, so the history gets no entry and Back from the parent does not return to the
 * page the chevron left; without one (a direct link, a reload of the first entry) it replaces the page by its parent, so it
 * never leaves the app. A click that asks for something else (a new tab, a new window, a download: a modifier key or another
 * button) stays with the browser, and the `href` stays for it. It takes the props `Button asChild` passes to its child.
 */
function StepLink(props: ComponentProps<typeof Link>) {
  const { to, state: toState, onClick, ...rest } = props;
  const navigate = useNavigate();
  const { state } = useLocation();
  const step = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    if (inAppBelow(state)) void navigate(-1);
    else void navigate(to, { replace: true, state: toState });
  };
  return <Link {...rest} to={to} state={toState} onClick={step} />;
}

/** The way back: the chevron, and the title of the parent when it fits. It carries no `title`: a native tooltip cannot be closed with Esc (US-QS-12, 1.4.13). */
function BackControl(props: { back: PageBack; title: string | null }) {
  const { back, title } = props;
  const classes = cn("h-auto min-h-[44px] min-w-[44px] shrink-0 gap-0 px-0", back.className);
  const style = title ? ({ "--back-chars": [...title].length } as CSSProperties) : undefined;
  const content = (
    <>
      <span className="flex h-[44px] w-[36px] shrink-0 items-center justify-center">
        <ChevronLeft aria-hidden="true" className="size-5" />
      </span>
      {title ? (
        <span
          aria-hidden="true"
          className={cn("block h-[44px] overflow-hidden whitespace-nowrap", BACK_TITLE_WIDTH)}
        >
          <span className="flex h-[44px] items-center pr-3 text-base font-normal">{title}</span>
        </span>
      ) : null}
    </>
  );
  if ("to" in back)
    return (
      <Button asChild variant="ghost" size="sm" aria-label={back.label} className={classes}>
        <StepLink to={back.to} state={back.state} style={style}>
          {content}
        </StepLink>
      </Button>
    );
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={back.label}
      className={classes}
      style={style}
      onClick={back.onBack}
    >
      {content}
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
  const backTitle = back ? parentTitle(back.label) : null;
  const Heading = props.heading;
  const headingClass = inBar
    ? barTitleClass(actions.length > 0)
    : cn(
        titleMinimum(Boolean(back), actions.length > 0),
        "font-semibold",
        Heading === "h1" ? "text-xl" : "text-base",
      );
  return (
    <div
      data-page-header=""
      className={cn(inBar ? barRow : contentRow, backTitle && BACK_ROW, props.className)}
    >
      {back ? <BackControl back={back} title={backTitle} /> : null}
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
