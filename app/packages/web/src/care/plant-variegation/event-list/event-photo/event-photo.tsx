import { useRef } from "react";
import { variegationPhotoPath, type VariegationEventRow } from "@pflanzendex/core";
import { PhotoViewer } from "@/shared/patterns/display/photo-viewer/photo-viewer";
import { usePhotoViewer } from "@/shared/patterns/display/photo-viewer/photo-viewer.state";
import { useStoredPhoto, type PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { Button } from "@/shared/ui/button";
import { refusalText } from "@/shared/lib/error-text";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { PrivatePhoto } from "../../../shared/private-photo/private-photo";
import table from "../../plant-variegation.de.json";

const t = texts(table);

/**
 * The private photo of an event (US-VAR-07, P-05): a small picture that opens the full photo in the viewer of the app
 * (US-QS-32, SG-PHOTO-05). The full photo is asked for only while the viewer is open (NFR-12).
 */
export function EventPhoto(props: {
  access: PhotoAccess;
  specimenId: string;
  row: VariegationEventRow & { readonly photo: string };
}) {
  const { row, specimenId, access } = props;
  const path = variegationPhotoPath({ specimenId, eventId: row.id, photo: row.photo });
  const date = dateText(row.date);
  const alt = t("photo.alt", { date });
  const opener = useRef<HTMLButtonElement>(null);
  const viewer = usePhotoViewer(`variegation-${row.id}`);
  const full = useStoredPhoto(access, path, { enabled: viewer.open });
  const failed = full !== null && typeof full === "object";
  return (
    <>
      <PrivatePhoto
        {...access}
        path={path}
        alt={alt}
        loading={t("photo.loading")}
        compact
        wrap={(picture) => (
          <Button
            ref={opener}
            {...viewer.thumb}
            type="button"
            variant="ghost"
            size="icon"
            aria-haspopup="dialog"
            aria-label={t("photo.open", { date })}
            onClick={viewer.show}
            className="block h-auto w-fit max-w-full overflow-hidden rounded-lg bg-background p-0"
          >
            {picture}
          </Button>
        )}
      />
      <PhotoViewer
        open={viewer.open}
        src={typeof full === "string" ? full : null}
        message={failed ? refusalText(full) : t("photo.loading")}
        alt={alt}
        opener={opener}
        onClose={viewer.close}
      />
    </>
  );
}
