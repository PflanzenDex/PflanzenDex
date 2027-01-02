import type { ReactNode } from "react";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton } from "@/shared/ui/skeleton";
import { cn } from "@/shared/lib/utils";
import { useStoredPhoto, type PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { useInView } from "@/shared/platform/visibility/use-in-view";
import { refusalText } from "@/shared/lib/error-text";

/**
 * The private photo of one entry of a plant (US-WAC-05, US-VAR-07). Photos are private (P-05): the bytes are fetched with
 * the token and shown from an object URL, never from a public link. A failure says why by its error code (P-10). The
 * compact picture is a list entry: it asks the thumbnail and loads when it is near the viewport (NFR-12); the other asks
 * the stored copy. The address carries the version of the stored photo, so a replaced photo is fetched anew (NFR-12).
 */
export function PrivatePhoto(
  props: PhotoAccess & {
    /** The private address of the photo, with its version. */
    path: string;
    alt: string;
    /** The status text of the placeholder, for assistive technology. */
    loading: string;
    /** A small picture for a paged list in a layer (US-QS-23). */
    compact?: boolean | undefined;
    /** Puts the loaded picture into a control, e.g. the button that opens it in the viewer. */
    wrap?: (picture: ReactNode, src: string) => ReactNode;
  },
) {
  const { api, token, path, compact } = props;
  const [ref, inView] = useInView<HTMLDivElement>();
  const state = useStoredPhoto(
    { api, token },
    path,
    compact ? { size: "thumb", enabled: inView } : {},
  );
  // The outer box keeps the in-view ref at once; the skeleton inside shows only after the delay (DS-57, issue 1726).
  if (state === null)
    return (
      <div ref={ref}>
        <DelayedSkeleton>
          <div role="status">
            <Skeleton className={compact ? "h-20 w-full max-w-xs" : "h-40 w-full max-w-xs"} />
            <span className="sr-only">{props.loading}</span>
          </div>
        </DelayedSkeleton>
      </div>
    );
  if (typeof state === "object")
    return (
      <p role="status" className="text-muted-foreground">
        {refusalText(state)}
      </p>
    );
  const picture = (
    <img
      src={state}
      alt={props.alt}
      className={cn(
        compact ? "max-h-24" : "max-h-64",
        "w-auto max-w-full rounded-lg object-contain",
      )}
    />
  );
  return props.wrap ? props.wrap(picture, state) : picture;
}
