import * as React from "react";
import { Drawer } from "vaul";
import { X } from "lucide-react";
import { cva } from "class-variance-authority";
import type { BarState } from "./form-bar.host";
import { keepFieldWhilePressed } from "./form.keep-focus";
import { EXIT_LOOK, TITLE_LOOK, TopBar } from "./top-bar";

/** The row around the bar: the handle brings the space above it, without a handle the row has its own (DS-34: a variant). */
const row = cva("px-4", {
  variants: { handle: { true: "", false: "pt-3" } },
  defaultVariants: { handle: false },
});

/**
 * The top bar of a bottom sheet (US-QS-32, SG-SHEET-04): the close control at the leading edge, the title, and the trailing
 * place for the confirming action; a form draws "Abbrechen" and its confirming action into it (`FormBar`), and then
 * "Abbrechen" is the one close control and the X is gone. The close control calls `onClose`, as Back and the scrim do, so a
 * guarded layer still asks for unsaved input. In a window too short for the whole header (`compact`: the keyboard is open at a
 * large text size) the title is read to assistive technology only, so the bar and a field of the form fit (SG-FORM-02).
 */
export function TitleRow(props: {
  title: string;
  closeLabel: string;
  close: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
  bar: BarState;
  /** The window is too short for the full header (`useCrampedWindow`): the title stays for assistive technology only. */
  compact?: boolean | undefined;
  /** The handle stands above the row and brings the space of its own: the row needs no top padding. */
  handle?: boolean | undefined;
}) {
  return (
    <div className={row({ handle: props.handle === true })}>
      <TopBar
        bar={props.bar}
        readOnlyTitle={props.bar.active && props.compact === true}
        title={
          <Drawer.Title tabIndex={-1} className={TITLE_LOOK}>
            {props.title}
          </Drawer.Title>
        }
        exit={
          <button
            ref={props.close}
            type="button"
            data-close
            data-sheet-chrome=""
            aria-label={props.closeLabel}
            onMouseDown={keepFieldWhilePressed}
            onClick={props.onClose}
            className={EXIT_LOOK}
          >
            <X aria-hidden="true" className="size-5" />
          </button>
        }
      />
    </div>
  );
}
