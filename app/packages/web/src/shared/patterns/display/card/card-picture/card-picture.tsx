import { useState, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { ObjectPlaceholder } from "@/shared/lists/object-placeholder/object-placeholder";
import { TIGHT_CREDIT } from "@/shared/patterns/elements/swipe-card/use-fit-screen";

/**
 * The picture of a card (US-QS-32, SG-PHOTO-01 to SG-PHOTO-03): a 4:3 box whose room is reserved before the picture comes,
 * the picture covers the box, and a missing or failed picture shows the drawn placeholder in the same box (SG-PHOTO-02,
 * P-10: never an emoji, never an empty box), or what the caller gives as `placeholder`. The box is the full width of the
 * card. An ancestor can set `--picture-max`, its greatest width; the box then stays 4:3 and is centred. Only a fitted swipe
 * deck sets it (`useFitScreen`), and never below 7.5 rem, so the picture is never the strip of issue 2383. The credit of an
 * outside picture sits directly under the box, in secondary text; only in a tight swipe deck it stands beside the box
 * (`TIGHT_CREDIT`). A link in it takes its own 44 px target (`inline-flex min-h-11`, SG-TOUCH-01). Generic: it knows no
 * feature's data, so the collector card and the match card can use it too.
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
}) {
  // The address that failed: the placeholder stays until another address comes.
  const [failed, setFailed] = useState<string | null>(null);
  const picture = props.src !== null && props.src !== failed ? props.src : null;
  // Only a credit has something to stand beside the box; without one the box stays centred.
  const beside = props.credit === undefined ? null : TIGHT_CREDIT;
  return (
    <figure data-card-picture="" className={cn("m-0 flex min-w-0 flex-col gap-1", beside?.figure)}>
      <div
        className={cn(
          "relative mx-auto aspect-[4/3] w-full max-w-(--picture-max) shrink-0 overflow-hidden rounded-tile bg-muted",
          beside?.box,
        )}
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
        <figcaption className={cn("shrink-0 text-sm text-muted-foreground", beside?.caption)}>
          {props.credit}
        </figcaption>
      )}
    </figure>
  );
}
