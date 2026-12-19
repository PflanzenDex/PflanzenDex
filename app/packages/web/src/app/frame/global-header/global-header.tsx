import { DISPLAY_NAME, brandLink, topBar } from "../../../shared/patterns/navigation/nav-item";
import { BRAND_LINK_LABEL } from "../../../shared/patterns/navigation/navigation/navigation";
import { HomeLink } from "../home-link/home-link";
import { useAppBarSlot } from "../../../shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot";

/**
 * Top bar below `lg` (US-QS-07, US-QS-14, US-QS-32, DS-25), with the bottom bar: at 360 to 1023 px. It shows the brand, which
 * links home, while no page claims the bar. A page with a header (`PageHeader`) claims it: its title, its way back and its
 * actions then fill the bar, and the brand waits (SG-HEAD-01, SG-HEAD-02). The destinations are in the bottom bar there. From
 * `lg` (1024 px) the header is hidden, the page head stands in the content, and the sidebar carries the brand and the
 * destinations (US-QS-32, no rail). It scrolls with the content (US-QS-14); from 30 rem of window height (the `tall-window`
 * variant) it is sticky at the top.
 */
export function GlobalHeader() {
  const bar = useAppBarSlot();
  return (
    <header data-global-header="" className={topBar}>
      {bar?.claimed ? null : (
        <HomeLink aria-label={BRAND_LINK_LABEL} className={brandLink}>
          {DISPLAY_NAME}
        </HomeLink>
      )}
      <div
        data-app-bar-slot=""
        ref={bar?.setElement}
        className="flex min-w-0 flex-1 items-center empty:hidden"
      />
    </header>
  );
}
