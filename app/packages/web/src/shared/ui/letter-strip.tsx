import { useRef } from "react";
import { cva } from "class-variance-authority";
import { cn } from "@/shared/lib/utils";
import { LetterBubble } from "./letter-strip.bubble";
import { LETTERS } from "./letter-strip.letters";
import { useLabelStep, useStripControl } from "./letter-strip.strip-control";
import { useVisiblePart } from "./letter-strip.visible-part";

/**
 * The width the rows give up for the strip (44 px, rem, so it follows the text size): a touch on it is as wide as a target of
 * SG-TOUCH-01 and as high as the whole strip, so the 27 places need no target of their own.
 */
export const STRIP_WIDTH = "w-11";

/**
 * One place of the strip: the letter of a group with entries is in the primary colour, one without is dimmed, not removed. The
 * 27 places share the height of the strip equally (`flex-1`), so the whole strip stays reachable at every text size; only the
 * labels keep their size and thin out where they would touch (`useLabelStep`).
 */
const place = cva("flex min-h-0 flex-1 items-center justify-center", {
  variants: {
    entries: { present: "text-primary", absent: "text-muted-foreground" },
    label: { shown: "", thinned: "invisible" },
  },
  defaultVariants: { entries: "absent", label: "shown" },
});

/** The column beside the list: as tall as the list (the row stretches it), the width of the strip, no height of its own. */
const COLUMN = cn(STRIP_WIDTH, "relative shrink-0 self-stretch [contain:size]");

/**
 * Where the frame sticks: below what stays at the top of a page (the top bar in a tall window, the title row from `lg`, as the
 * group headings of a list do) and the safe area; in a sheet or a dialog at the top of the region that scrolls.
 */
const FRAME =
  "sticky z-20 top-[max(env(safe-area-inset-top),var(--title-clearance,0px))] tall-window:top-[max(env(safe-area-inset-top),calc(var(--header-clearance,0px)+var(--title-clearance,0px)))] [[data-scroll-region]_&]:top-0";

/** An empty box as tall as what stays at the bottom of the window (the bottom bar in a tall window, the safe area), to be read. */
const BOTTOM_ROOM =
  "pointer-events-none invisible absolute top-0 h-[env(safe-area-inset-bottom)] w-0 tall-window:h-[max(env(safe-area-inset-bottom),var(--bar-clearance,0px))]";

/**
 * The letter strip of a long list sorted by name (SG-LIST-11, owner decision 2026-11-22, issue 2419): the letters A to Z and
 * "#" in a narrow vertical strip at the trailing edge of the list. A tap or a drag on the strip jumps to the first entry of
 * the letter under the finger (`onJump`, at once, no glide) and shows that letter large beside the strip while the finger is
 * down; a letter without an entry is dimmed (muted, not removed) and the jump goes on to the next one that has an entry.
 *
 * The strip stays in the visible part of the list, so A to Z and "#" are in reach while the list scrolls behind it (owner
 * decision 2026-12-23, issue 3176). A column as tall as the list takes the width and no height of its own (`contain: size`);
 * in it the frame sticks below the bars on top, and `useVisiblePart` gives it the height of what shows of the list above the
 * bottom bar. The large letter stands beside the finger (`LetterBubble`).
 *
 * The strip is one control for the keyboard and the screen reader, not 27 buttons: a vertical slider named `label` with one
 * tab stop (arrow keys step through the letters that have entries, Home and End go to the first and the last), so the
 * keyboard walk gains one stop, not 27. The letters themselves are no separate stops and are hidden from assistive technology
 * (the value text says the letter); the bubble is hidden too.
 */
export function LetterStrip(props: {
  /** Accessible name of the strip (German), e.g. "Zum Buchstaben springen". */
  label: string;
  /** The letters that have an entry, in the order of the strip. */
  present: ReadonlySet<string>;
  onJump: (letter: string) => void;
}) {
  const { present } = props;
  const column = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLSpanElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  // Before `useLabelStep`: the frame has its height when the labels are measured.
  const grip = useVisiblePart({ column, frame, room });
  const step = useLabelStep(strip);
  const { letters, shown, dragging, finger, handlers } = useStripControl(
    strip,
    present,
    props.onJump,
    grip,
  );
  return (
    <div ref={column} data-letter-column="" className={COLUMN}>
      <span ref={room} aria-hidden="true" data-letter-room="" className={BOTTOM_ROOM} />
      <div ref={frame} data-letter-frame="" className={FRAME}>
        <div
          ref={strip}
          role="slider"
          tabIndex={0}
          aria-orientation="vertical"
          aria-label={props.label}
          aria-valuemin={0}
          aria-valuemax={Math.max(0, letters.length - 1)}
          aria-valuenow={Math.max(0, shown === undefined ? 0 : letters.indexOf(shown))}
          aria-valuetext={shown ?? ""}
          data-letter-index=""
          // The touch is the strip's own: it neither scrolls the list nor the page while a finger moves on it.
          className={cn(
            STRIP_WIDTH,
            "flex h-full touch-none select-none flex-col items-center rounded-control text-xs font-semibold leading-none",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          )}
          {...handlers}
        >
          {LETTERS.map((letter, i) => (
            <span
              key={letter}
              aria-hidden="true"
              className={place({
                entries: present.has(letter) ? "present" : "absent",
                label: i % step === 0 ? "shown" : "thinned",
              })}
            >
              <span>{letter}</span>
            </span>
          ))}
        </div>
        {dragging && shown !== undefined ? (
          <LetterBubble letter={shown} finger={finger} frame={frame} />
        ) : null}
      </div>
    </div>
  );
}
