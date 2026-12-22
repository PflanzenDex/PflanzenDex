import { isValidElement, type ReactNode, type Ref } from "react";
import { cn } from "@/shared/lib/utils";
import { contentRow, contentTitle } from "../../nav-item";
import { BACK_ROW, BackControl, type PageBack } from "./back-control/back-control";
import { parentTitle } from "./back-title";
import { KEEP_WORD } from "./bar-classes";
import { barHeadingClass, barRowClass } from "./bar-stage-classes";
import { useBarFit } from "./bar-fit";
import { BAR_STAGE } from "./bar-stage";
import { isBarTextAction, yieldedEntries } from "./bar-text-action/bar-text-action";
import { HeaderActions } from "./header-actions/header-actions";

export type { PageBack } from "./back-control/back-control";

/** At most two trailing actions (SG-HEAD-04, SG-HEAD-05). */
export type PageActions = readonly [ReactNode] | readonly [ReactNode, ReactNode];

/**
 * The minimum width of the title in the content (NFR-13). With an action the title is at least its longest word and no word breaks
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

/** What identifies the content of a bar row: another one starts the fit again from the full row (`useBarFit`). */
function barSignature(
  title: ReactNode,
  back: PageBack | undefined,
  actions: readonly ReactNode[],
): string {
  return JSON.stringify([
    typeof title === "string" || typeof title === "number" ? title : null,
    back?.label ?? null,
    actions.map((node, index) => {
      if (isBarTextAction(node)) return [node.key, node.props.label];
      return isValidElement(node) ? (node.key ?? index) : index;
    }),
  ]);
}

/** The one h1 (or h2) of the row; the loading page marks it as the route's fallback. */
function RowHeading(props: {
  as: "h1" | "h2";
  id: string | undefined;
  fallback: boolean;
  className: string;
  headingRef: Ref<HTMLHeadingElement>;
  children: ReactNode;
}) {
  const Heading = props.as;
  return (
    <Heading
      ref={props.headingRef}
      {...(props.id ? { id: props.id } : {})}
      {...(props.fallback ? { "data-route-fallback": "" } : {})}
      className={props.className}
    >
      {props.children}
    </Heading>
  );
}

/**
 * The row: the way back, the heading and the actions. In the bar it is the bar's row of 45 px, which yields in stages when the
 * title does not fit (US-QS-15, SG-HEAD-04, `useBarFit`); in the content it is the page's row.
 */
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
  const textActions = actions.filter(isBarTextAction);
  const { stage, rowRef, headingRef } = useBarFit({
    enabled: inBar,
    backTitle: backTitle !== null,
    textAction: textActions.length > 0,
    signature: barSignature(props.title, back, actions),
  });
  const yielded = inBar && stage >= BAR_STAGE.menu && textActions.length > 0;
  const shown = yielded ? actions.filter((node) => !isBarTextAction(node)) : actions;
  const showBackTitle = backTitle !== null && stage < BAR_STAGE.chevron;
  const content = cn(
    titleMinimum(Boolean(back), actions.length > 0),
    "font-semibold",
    props.heading === "h1" ? "text-xl" : "text-base",
  );
  return (
    <div
      ref={rowRef}
      data-page-header=""
      {...(inBar ? { "data-bar-stage": stage } : {})}
      className={cn(
        inBar ? barRowClass(stage) : contentRow,
        showBackTitle && BACK_ROW,
        props.className,
      )}
    >
      {back ? <BackControl back={back} title={showBackTitle ? backTitle : null} /> : null}
      <RowHeading
        as={props.heading}
        id={props.headingId}
        fallback={props.fallback}
        className={inBar ? barHeadingClass(stage, shown.length > 0) : content}
        headingRef={headingRef}
      >
        {props.title}
      </RowHeading>
      <HeaderActions nodes={shown} overflow={yielded ? yieldedEntries(textActions) : []} />
    </div>
  );
}
