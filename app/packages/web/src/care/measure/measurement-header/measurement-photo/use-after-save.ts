import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import type { MeasurementRow } from "@pflanzendex/core";
import { newRepeatKey } from "../../../../shared/data";
import { measurementText } from "../../../shared/text";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { uploadPhoto } from "./photo-api";
import table from "./measurement-photo.de.json";

const t = texts(table);

/** `true` once the view has left the page, e.g. a sheet closed while its photo was still on the way. */
function useGone(): MutableRefObject<boolean> {
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
    };
  }, []);
  return gone;
}

/**
 * What follows a stored measurement, whether it came from a save or from "Änderung sichern" (US-WAC-05, US-WAC-06,
 * US-QS-03): the count of the saves of the view, the fact line, the optional photo and the confirmation. The
 * confirmation "Gesichert" comes only when the photo is stored as well; while it uploads `photoStatus` says so. A refused
 * photo is `photoFailure` with the text of its code (P-10, DS-54), and the page's `onSaved` runs then: the view stays
 * open with a stored measurement. A view that has left the page meanwhile has the result said instead (P-10). The
 * confirmation keeps the number of its save, so it never counts for a later save (US-QS-08).
 */
export function useAfterSave(props: {
  api: string;
  specimenId: string;
  invalidate: () => void;
  onSaved?: (() => void) | undefined;
}) {
  const { api, specimenId, invalidate, onSaved } = props;
  const [saves, setSaves] = useState(0);
  const [confirmation, setConfirmation] = useState<{ save: number; text: string } | null>(null);
  const [photoPending, setPhotoPending] = useState(false);
  const [photoFailure, setPhotoFailure] = useState<string | null>(null);
  const count = useRef(0);
  const announce = useAnnounce()?.announce;
  const gone = useGone();
  /** A new write clears the alert of the photo of the one before. */
  const begin = useCallback(() => setPhotoFailure(null), []);
  const finish = useCallback(
    async (row: MeasurementRow, photo: File | undefined, token: string): Promise<void> => {
      const text = measurementText(row);
      count.current += 1;
      const save = count.current;
      setSaves(save);
      // The measurement is stored: the fact line shows it now, not only after a photo (US-WAC-06).
      invalidate();
      if (!photo) {
        setConfirmation({ save, text: t("saved", { measurement: text }) });
        return;
      }
      setPhotoPending(true);
      // A per-send key: the form resets after the measurement, so this form never repeats a lost photo answer (US-WAC-06).
      const p = await uploadPhoto(
        { api, token },
        specimenId,
        { file: photo, date: row.date },
        newRepeatKey(),
      );
      setPhotoPending(false);
      invalidate();
      if (p.ok) {
        setConfirmation({ save, text: t("saved", { measurement: text }) });
        if (gone.current) announce?.(t("saved", { measurement: text }));
        return;
      }
      const failed = t("savedPhotoFailed", { reason: refusalText(p.error) });
      setPhotoFailure(failed);
      if (gone.current) announce?.(failed);
      else onSaved?.();
    },
    [api, specimenId, invalidate, onSaved, announce, gone],
  );
  const confirmed = confirmation !== null && confirmation.save === saves ? confirmation.text : null;
  const photoStatus = photoPending ? t("photoSaving") : null;
  return { begin, finish, saves, confirmed, photoStatus, photoFailure };
}
