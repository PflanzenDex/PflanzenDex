import { OctagonAlert } from "lucide-react";
import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { REFUSAL } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import { DecisionRow } from "../decision-row/decision-row";
import { SwipeCard } from "../swipe-card";
import type { SwipeDirection } from "../swipe-gesture";
import table from "./refusal-card.de.json";

const t = texts(table);

/** A write that was refused, as it lies on a card stack (P-10). */
export interface Refusal {
  /** Changes with every refusal, so a second one with the same text is a new alert. */
  readonly id: number;
  readonly text: string;
}

/** The keys that pass the card: the arrows, which fly it their way, and Escape. */
const KEYS: Readonly<Record<string, SwipeDirection>> = {
  ArrowRight: "right",
  ArrowLeft: "left",
  ArrowUp: "up",
  ArrowDown: "down",
  Escape: "up",
};

/**
 * The refusal on top of a stack: "Weiter", a swipe or a key lets the card fly, and `onDismiss` runs once it has left.
 * Nothing is decided about the card under it (US-TAU-06, US-ENT-12).
 */
export function useRefusal(refusal: Refusal | null, onDismiss: () => void) {
  const [flight, setFlight] = useState<{ id: number; side: SwipeDirection } | null>(null);
  // A flight belongs to one refusal; a later one with the same number (a deck that starts again) does not inherit it.
  if (flight !== null && flight.id !== refusal?.id) setFlight(null);
  const exit = refusal !== null && flight?.id === refusal.id ? flight.side : null;
  const fly = (side: SwipeDirection) => {
    if (refusal !== null && exit === null) setFlight({ id: refusal.id, side });
  };
  return { refusal, exit, fly, done: onDismiss };
}

/**
 * The decision row while the refusal lies on the stack: "Weiter" alone, in the place of the buttons that decide, so nothing
 * can decide the covered card. A component of its own, so that the button the focus stands on never turns into one that
 * decides.
 */
export function RefusalRow({ state }: { state: ReturnType<typeof useRefusal> }) {
  return <DecisionRow yes={{ label: t("next"), onClick: () => state.fly("up") }} />;
}

/** The title of the card under the refusal, not the one of a card that waits below it. */
const titleOf = (card: HTMLElement | null) =>
  [...(card?.querySelectorAll<HTMLElement>("h2[tabindex]") ?? [])].find(
    (title) => !title.closest("[inert]"),
  );

/** When the refusal is gone, a focus that left with it goes to the title of the card under it, never to the page body. */
function useFocusAfter(id: number | undefined, covered: { current: HTMLElement | null }) {
  const lay = useRef(false);
  useLayoutEffect(() => {
    if (id !== undefined) {
      lay.current = true;
      return;
    }
    if (!lay.current) return;
    lay.current = false;
    const active = document.activeElement;
    if (active === null || active === document.body)
      titleOf(covered.current)?.focus({ preventScroll: true });
  }, [id, covered]);
}

/**
 * A card on top of a card stack that says why a write was refused (P-10, US-TAU-06, US-ENT-12, SG-FEED-05). It lies on the
 * card and is as high as it, so nothing moves and nothing lies over the card that follows; the card under it is inert and
 * hidden from assistive technology. Its top stays free for a line over the stack (`OverCard`, the "Rückgängig" of the last
 * decision), so the line does not cover the reason. It is an alert, read at once, and takes the focus when no control holds it (issue
 * 3228); a second refusal is a new card. It decides nothing: "Weiter" (`RefusalRow`), a swipe, an arrow key or Escape
 * pass it.
 */
export function RefusalCard(props: {
  state: ReturnType<typeof useRefusal>;
  /** The card stack that is covered (`SwipeCard`). */
  children: ReactNode;
}) {
  const { refusal, exit, fly, done } = props.state;
  const covered = useRef<HTMLDivElement>(null);
  const hidden = refusal !== null;
  useFocusAfter(refusal?.id, covered);
  const lay = useCallback((el: HTMLDivElement | null) => {
    REFUSAL.ref(el);
    // What held the focus on the covered card turns inert with it: the refusal takes the focus over.
    if (el && covered.current?.contains(document.activeElement)) el.focus({ preventScroll: true });
  }, []);
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    const side = KEYS[event.key];
    if (side === undefined || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    event.preventDefault();
    fly(side);
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)]">
      <div
        ref={covered}
        className="col-start-1 row-start-1 flex min-w-0 flex-col"
        inert={hidden}
        aria-hidden={hidden || undefined}
      >
        {props.children}
      </div>
      {refusal !== null && (
        <SwipeCard
          key={refusal.id}
          exit={exit}
          stamps={null}
          stacked={false}
          onSwipe={fly}
          onExited={done}
          className="col-start-1 row-start-1"
        >
          <div
            ref={lay}
            role="alert"
            tabIndex={REFUSAL.tabIndex}
            onKeyDown={keys}
            className="flex flex-1 touch-pan-y flex-col justify-center break-words rounded-card border border-destructive bg-card px-3 pb-3 pt-20 text-center text-card-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring forced-colors:border-[CanvasText]"
          >
            <Stack dense align="center">
              <OctagonAlert aria-hidden="true" className="size-6 text-destructive" />
              <p className="m-0 text-base">{refusal.text}</p>
            </Stack>
          </div>
        </SwipeCard>
      )}
    </div>
  );
}
