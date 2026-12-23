import { useLayoutEffect, useRef, type RefObject } from "react";

const within = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/**
 * Where the middle of the large letter stands (viewport px): at the height of the finger, wholly inside the strip and inside the
 * window; in a strip that is lower than the letter it stands at the middle of the strip. The window wins over the strip.
 */
export function bubbleMiddle(
  finger: number,
  strip: { top: number; height: number },
  letterHeight: number,
  windowHeight: number,
): number {
  const half = letterHeight / 2;
  const inStrip =
    strip.height >= letterHeight
      ? within(finger, strip.top + half, strip.top + strip.height - half)
      : strip.top + strip.height / 2;
  return within(inStrip, half, windowHeight - half);
}

/**
 * The large letter of the finger, beside the strip (SG-LIST-11): hidden from assistive technology, which hears the value of the
 * slider. It hangs on the held strip (`frame`), 4 px before it, at the finger's height (`finger`, viewport px).
 */
export function LetterBubble(props: {
  letter: string;
  finger: number;
  frame: RefObject<HTMLElement | null>;
}) {
  const { finger, frame } = props;
  const bubble = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const el = bubble.current;
    const strip = frame.current?.getBoundingClientRect();
    if (!el || !strip) return;
    const middle = bubbleMiddle(finger, strip, el.offsetHeight, window.innerHeight);
    el.style.top = `${middle - strip.top}px`;
  }, [finger, frame]);
  return (
    <p
      ref={bubble}
      aria-hidden="true"
      data-letter-bubble=""
      className="pointer-events-none absolute right-12 z-20 m-0 flex size-16 -translate-y-1/2 items-center justify-center rounded-card bg-primary text-xl font-semibold text-primary-foreground shadow-elevation-2 forced-colors:border forced-colors:border-[CanvasText]"
    >
      {props.letter}
    </p>
  );
}
