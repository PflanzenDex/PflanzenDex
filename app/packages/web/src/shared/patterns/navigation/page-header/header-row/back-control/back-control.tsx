import type { ComponentProps, CSSProperties, MouseEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { cn } from "@/shared/lib/utils";
import { inAppBelow } from "../../../pushed-page/pushed-page";

/**
 * The way back of a page (US-QS-14, SG-HEAD-04): the chevron and, when it fits, the title of the parent page (the label without
 * its "Zurück zu"), 44 px high (DS-15, DS-17); a ghost button because going back is a tertiary action (ADR 0017). Its
 * accessible name names the target in full, e.g. "Zurück zu Freunde", so the visible title is part of it (WCAG 2.5.3). It is a
 * link to an address, or a callback for a way back inside one view (the list of the species, the Sammlung).
 */
export type PageBack =
  | { label: string; to: string; state?: unknown; className?: string }
  | { label: string; onBack: () => void; className?: string };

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
export const BACK_ROW = "[container-type:inline-size] w-full";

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
    if (inAppBelow(state, typeof to === "string" ? to : to.pathname)) void navigate(-1);
    else void navigate(to, { replace: true, state: toState });
  };
  return <Link {...rest} to={to} state={toState} onClick={step} />;
}

/** The way back: the chevron, and the title of the parent when it fits. It carries no `title`: a native tooltip cannot be closed with Esc (US-QS-12, 1.4.13). */
export function BackControl(props: { back: PageBack; title: string | null }) {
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
