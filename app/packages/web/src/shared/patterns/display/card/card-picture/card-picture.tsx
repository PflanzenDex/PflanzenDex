import { cn } from "@/shared/lib/utils";
import { useState, type CSSProperties, type ReactNode } from "react";
import { ObjectPlaceholder } from "@/shared/lists/object-placeholder/object-placeholder";

/**
 * A short phone window: lower than 780 px and narrower than 640 px (below the `sm` breakpoint). There the box takes at most
 * the width whose 4:3 height is the window less `--short-rest`, centred and never below 7.5 rem (120 px at the normal text
 * size, the floor of the one-screen gate). The window is the small one (`svh`), so a browser bar that moves resizes nothing.
 */
const SHORT_PHONE_CAP =
  "[@media(max-height:779px)_and_(max-width:639px)]:mx-auto [@media(max-height:779px)_and_(max-width:639px)]:max-w-[max(7.5rem,calc((100svh_-_var(--short-rest))*4/3))]";

/**
 * The picture of a card (US-QS-32, SG-PHOTO-01 to SG-PHOTO-03): a 4:3 box whose room is reserved before the picture comes,
 * the picture covers the box, and a missing or failed picture shows the drawn placeholder in the same box (SG-PHOTO-02,
 * P-10: never an emoji, never an empty box), or what the caller gives as `placeholder`. The box is the full width of the
 * card; only a card that passes `shortReserve` gets a smaller box, and only on a short phone window (US-QS-15, issue 3072):
 * there the names and the facts under the picture stand above the decision row. The box stays 4:3 and never narrower than
 * 7.5 rem, so it is never the strip of issue 2383 (a cap without a floor made the picture 53 x 40 px). The credit of an
 * outside picture sits directly under the box, in secondary text; a link in it takes its own 44 px target
 * (`inline-flex min-h-11`, SG-TOUCH-01). Generic: it knows no feature's data, so the collector card and the match card can
 * use it too.
 */
export function CardPicture(props: {
  /** The picture's address; `null` when the card has none. */
  src: string | null;
  /** The alternative text of the picture. */
  alt: string;
  /** The credit of the picture (a source line, a link), shown under it when given. */
  credit?: ReactNode;
  /** What stands in the box for a missing or failed picture, and fills it; without one the drawn sprout. */
  placeholder?: ReactNode;
  /** A badge on the picture, at its top left corner: it costs the card no line of its own (US-QS-32). */
  overlay?: ReactNode;
  /**
   * On a short phone window the height of the window that everything but the box needs (header, the rest of the card, the
   * decision row, the tab bar), a CSS length in rem so it follows the text size (see above).
   */
  shortReserve?: string;
}) {
  // The address that failed: the placeholder stays until another address comes.
  const [failed, setFailed] = useState<string | null>(null);
  const picture = props.src !== null && props.src !== failed ? props.src : null;
  return (
    <figure data-card-picture="" className="m-0 flex min-w-0 flex-col gap-1">
      <div
        className={cn(
          "relative aspect-[4/3] w-full shrink-0 overflow-hidden rounded-tile bg-muted",
          props.shortReserve !== undefined && SHORT_PHONE_CAP,
        )}
        style={
          props.shortReserve === undefined
            ? undefined
            : ({ "--short-rest": props.shortReserve } as CSSProperties)
        }
      >
        {picture === null ? (
          (props.placeholder ?? <ObjectPlaceholder className="absolute top-0 left-0" />)
        ) : (
          <img
            src={picture}
            alt={props.alt}
            loading="lazy"
            decoding="async"
            className="absolute top-0 left-0 size-full object-cover"
            onError={() => setFailed(picture)}
          />
        )}
        {props.overlay !== undefined && (
          <div className="absolute top-2 left-2 flex max-w-[calc(100%-1rem)]">{props.overlay}</div>
        )}
      </div>
      {props.credit !== undefined && (
        <figcaption className="shrink-0 text-sm text-muted-foreground">{props.credit}</figcaption>
      )}
    </figure>
  );
}
