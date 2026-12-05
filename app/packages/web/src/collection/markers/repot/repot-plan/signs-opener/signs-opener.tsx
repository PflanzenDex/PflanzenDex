import { useLocation } from "react-router";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { PLANT_SUBPAGE_PARAM } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedFrom } from "@/shared/patterns/navigation/pushed-page/pushed-page";

/**
 * The row that opens the page "Beobachtungen" of the plant (`?page=signs`, US-BES-19, US-QS-32): a pushed page, Back returns.
 * A row that opens a page is a neutral row with the chevron, not a button (SG-BTN-01, SG-COLOR-02, SG-TOUCH-02). The page
 * names the plant's page it was opened from, so its chevron goes back to it with one step (SG-NAV-05).
 */
export function SignsOpener(props: { children: string }) {
  const { pathname, search } = useLocation();
  const next = new URLSearchParams(search);
  next.set(PLANT_SUBPAGE_PARAM, "signs");
  return (
    <GroupedList>
      <GroupedRow
        to={`${pathname}?${next}`}
        linkState={pushedFrom(pathname)}
        title={props.children}
      />
    </GroupedList>
  );
}
