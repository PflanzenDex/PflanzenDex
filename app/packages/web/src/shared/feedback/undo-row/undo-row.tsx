import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { Button } from "@/shared/ui/button.with-write";
import { NetworkSlot, useInNetworkSlot } from "@/shared/ui/button.network-gate";
import { texts } from "@/shared/lib/text-rules/texts";
import { mergeRefs } from "@/shared/lib/utils";
import { useFocusNear } from "./use-focus-near";
import table from "./undo-row.de.json";

const ui = texts(table);

/** The visible word of the undo, for a caller that keeps the width of the button free at rest (`ChangeLine`). */
export function UndoWord() {
  return <>{ui("undo")}</>;
}

/**
 * The undo itself (SG-FEED-03): a real button whose name starts with the visible word (2.5.3). While a write of the undo runs
 * it stays focusable (F-0094), the tapped one shows the spinner and a tap does nothing (US-QS-32). When it goes away while it holds the focus, the
 * focus goes to the row or control it belonged to (`useFocusNear`, US-QS-15), unless the caller moves it itself
 * (`ownsFocus`). Its place and size are the caller's: at the end of a result line (`UndoRow`) or alone at the end of a
 * label row (`ChangeLine`).
 */
export function UndoButton(props: {
  ref?: Ref<HTMLButtonElement>;
  subject: string;
  onUndo: () => void;
  busy?: boolean | undefined;
  ownsFocus?: boolean | undefined;
  /** The undo writes at once: offline it is inactive and says why (US-QS-30). */
  needsNetwork?: boolean | undefined;
  className: string;
  children?: ReactNode;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const ref = useMemo(() => mergeRefs(button, props.ref), [props.ref]);
  useFocusNear(button, !props.ownsFocus);
  return (
    <Button
      ref={ref}
      type="button"
      variant="plain"
      size="sm"
      className={props.className}
      needsNetwork={props.needsNetwork === true}
      {...(props.busy === undefined ? {} : { writing: props.busy })}
      aria-label={ui("undoLabel", { subject: props.subject })}
      onClick={props.onUndo}
    >
      {props.children ?? <UndoWord />}
    </Button>
  );
}

/**
 * A changed row in its place for the undo window (SG-FEED-03, US-QS-32): "<result> · Rückgängig". The undo is a real
 * button with a 44 px hit area, and its name starts with the visible word (2.5.3). When the row turns into the undo row
 * from a control that is gone, the focus goes to the undo, so it is not lost to the body; a focus another control holds
 * stays where it is. A control that stays on the page (`from`, the button that caused the change) holds the focus until the
 * undo appears: the undo takes it from there too, unless the row sets `keepFocus`: it never takes the focus, so the keeper's
 * place and the scroll position of the view stay (the select of the keeper style; US-QS-15, SG-FEED-05, issue 2536); the
 * undo is the next stop of the keyboard, and the screen reader hears the result from the shared live region, not from the
 * row. Without `onUndo` the row says its result only, because a bulk write shows its undo on one row. No animation: the
 * change is a text, reduced motion needs nothing more.
 */
export function UndoRow(props: {
  /** The sentence of the result; a node where a species name in it is set in italics (SG-TYPE-06). */
  result: ReactNode;
  /** What the undo is about, for the name of the button ("Gießen bei Aloe"). */
  subject: string;
  onUndo?: (() => void) | undefined;
  /** A write of the undo runs: the button stays focusable (aria-disabled), a second tap does nothing. */
  busy?: boolean | undefined;
  /** The control that caused the change and stays on the page: when it holds the focus as the row mounts, the undo takes it. */
  from?: RefObject<HTMLElement | null> | undefined;
  /** The row never takes the focus, `from` or not: the control that caused the change keeps it (issue 2536). */
  keepFocus?: boolean | undefined;
  /** The caller moves the focus when the undo goes away while it holds it; by default it goes to what took the row's place. */
  ownsFocus?: boolean | undefined;
  /** The undo writes at once: offline it is inactive and says why on a line below the result (US-QS-30, SG-FEED-03). */
  needsNetwork?: boolean | undefined;
}) {
  const undo = useRef<HTMLButtonElement>(null);
  // Inside a group's slot the reason stands once below the group, so the row opens none of its own (US-QS-30).
  const grouped = useInNetworkSlot();
  const { from, keepFocus } = props;
  // The focus is moved once, when the row mounts as the undo row (the control it came from is gone by then). A layout
  // effect, so the focus is on the undo in the commit that removes that control, not a frame later.
  const [mountedWithUndo] = useState(() => props.onUndo !== undefined);
  useLayoutEffect(() => {
    const active = document.activeElement;
    const lost = active === null || active === document.body;
    const caused = from?.current != null && active === from.current;
    if (mountedWithUndo && (lost || caused) && !keepFocus) undo.current?.focus();
  }, [mountedWithUndo, from, keepFocus]);
  const button = props.onUndo && (
    <UndoButton
      ref={undo}
      subject={props.subject}
      onUndo={props.onUndo}
      busy={props.busy}
      ownsFocus={props.ownsFocus}
      needsNetwork={props.needsNetwork}
      // `-ml-2` takes back the 8 px of padding on its leading side, so the word stands flush with the line above when wrapped.
      className="-ml-2 px-2 font-semibold"
    />
  );
  return (
    // A flex row, so at large text "Rückgängig" moves to the next line as a whole, not word by word (p7); the gap is a rem step.
    <p className="flex flex-wrap items-center gap-x-3 text-sm">
      <span>
        <span className="font-semibold">{props.result}</span>
        {/* The dot stays with the result, so a line never starts with it (SG-TYPE-05). */}
        {props.onUndo && <span className="whitespace-nowrap">{" ·"}</span>}
      </span>
      {button && (
        <>
          {" "}
          {props.needsNetwork && !grouped ? (
            <NetworkSlot className="basis-full">{button}</NetworkSlot>
          ) : (
            button
          )}
        </>
      )}
    </p>
  );
}
