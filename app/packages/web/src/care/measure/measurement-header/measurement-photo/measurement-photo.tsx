import { measurementPhotoPath } from "@pflanzendex/core";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { PrivatePhoto } from "../../../shared/private-photo/private-photo";
import table from "./measurement-photo.de.json";

const t = texts(table);

/**
 * The photo of one measurement (US-WAC-05): private (P-05). The compact picture is a list entry of the history: it asks
 * the thumbnail and loads when it is near the viewport (NFR-12); the picture of the measure page asks the stored copy.
 */
export function MeasurementPhoto(
  props: PhotoAccess & {
    specimenId: string;
    measurementId: string;
    /** The stored photo of the measurement (its object name): the version of the address. */
    photo: string;
    date: string;
    /** A small picture for a paged list in a layer (US-QS-23). */
    compact?: boolean;
  },
) {
  const { api, token, specimenId, measurementId, photo, date } = props;
  return (
    <PrivatePhoto
      api={api}
      token={token}
      path={measurementPhotoPath({ specimenId, measurementId, photo })}
      alt={t("alt", { date: dateText(date) })}
      loading={t("loading")}
      compact={props.compact}
    />
  );
}
