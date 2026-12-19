import { topBar } from "../../../shared/patterns/navigation/nav-item";
import { useAppBarSlot } from "../../../shared/patterns/navigation/page-header/app-bar-slot/app-bar-slot";

/**
 * Top bar below `lg` (US-QS-07, US-QS-14, US-QS-32, DS-25), with the bottom bar: at 360 to 1023 px. A page with a header
 * (`PageHeader`) claims it: its title, its way back and its actions fill the bar (SG-HEAD-01). The bar shows no brand, claimed
 * or not (SG-HEAD-02): while no page claims it, it stays empty and holds the height of a title row, so it does not jump when a
 * page claims it. The destinations are in the bottom bar there. From `lg` (1024 px) the header is hidden, the page head
 * stands in the content, and the sidebar carries the brand and the destinations (US-QS-32, no rail). It scrolls with the
 * content (US-QS-14); from 30 rem of window height (the `tall-window` variant) it is sticky at the top.
 */
export function GlobalHeader() {
  const bar = useAppBarSlot();
  return (
    <header data-global-header="" className={topBar}>
      <div
        data-app-bar-slot=""
        ref={bar?.setElement}
        className="flex min-h-[44px] min-w-0 flex-1 items-center"
      />
    </header>
  );
}
