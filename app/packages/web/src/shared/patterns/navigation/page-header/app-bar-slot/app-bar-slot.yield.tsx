import { useContext, type ReactNode } from "react";
import { YieldedContext } from "./app-bar-slot";

/**
 * A part of the page that stays mounted but is hidden (`hidden`, `display: none`): the headers inside it do not claim the bar and
 * stay in their own content, so the visible header of the page is the one that shows (US-QS-32, SG-HEAD-01). "Heute" keeps its
 * tasks mounted and hidden while the first-plant guide shows: the guide's title is the page's one h1 then, not the hidden tasks'.
 * A part that is shown inside a hidden one stays hidden. The hook `useBarYielded` that the header reads is in `app-bar-slot.tsx`.
 */
export function BarYield(props: { hidden: boolean; children: ReactNode }) {
  const outer = useContext(YieldedContext);
  return (
    <YieldedContext.Provider value={outer || props.hidden}>
      {props.children}
    </YieldedContext.Provider>
  );
}
