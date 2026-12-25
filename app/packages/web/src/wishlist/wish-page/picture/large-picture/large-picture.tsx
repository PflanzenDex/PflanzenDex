import { useState, type RefObject } from "react";
import { useHeldLoader } from "@/shared/ui/skeleton.delayed";
import { PhotoViewer } from "@/shared/patterns/display/photo-viewer/photo-viewer";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { useStoredPhoto, type PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import table from "../../../wishlist.de.json";

const t = texts(table);

/**
 * The large view of a stored picture (US-WUN-06, US-QS-32, SG-PHOTO-05, F-0045): the full-screen viewer of the app. It is
 * mounted only while it is open, so the full copy (no size) is asked for only after the tap (NFR-12); the cache keeps it for
 * the next opening. The viewer opens at once: until the copy is there it says that it loads, with no delay of its own (a full
 * window must never be empty), and when it fails it says why (P-10); the source and the license stay under the picture
 * (US-WUN-04). The X, Escape, a swipe down and Back close it (`onClose`), and the focus returns to the picture button (`opener`).
 */
export function LargePicture(props: {
  access: PhotoAccess;
  path: string;
  title: string;
  sourceLine: string;
  opener: RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { access, path, title, sourceLine, opener, onClose } = props;
  const [attempt, setAttempt] = useState(0);
  const state = useStoredPhoto(access, path, { attempt });
  // The picture's loading status holds once shown (US-QS-14, D5, issue 1772); the picture waits for the hold.
  const loading = useHeldLoader(!state);
  const src = !loading && typeof state === "string" ? state : null;
  return (
    <PhotoViewer
      open
      src={src}
      alt={t("picture.alt", { title })}
      opener={opener}
      onClose={onClose}
      message={
        state && typeof state !== "string" ? (
          // The viewer reads a press on its surface as the start of a swipe and captures the pointer: the press on the
          // notice stays with the notice, so its button gets the click.
          <Banner
            variant="error"
            onPointerDown={(e) => e.stopPropagation()}
            action={{ label: t("picture.retry"), onClick: () => setAttempt((n) => n + 1) }}
          >
            {errorText(state.code)}
          </Banner>
        ) : (
          <p role="status">{t("picture.loading")}</p>
        )
      }
      // The source and the license break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675).
      caption={metaParts(sourceLine)}
    />
  );
}
