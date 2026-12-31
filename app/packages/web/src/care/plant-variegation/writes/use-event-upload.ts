import { useState } from "react";
import { newRepeatKey, SIGN_IN } from "@/shared/data";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../plant-variegation.de.json";
import { uploadEventPhoto } from "../variegation-api";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/**
 * The photo of a saved event (US-VAR-07, US-WAC-06): sent after the event is saved, so the event stands without it. While it
 * is on the way the list says so; a refused photo keeps a notice with the text of its code (P-10). The photo of a
 * correction takes the place of the old one.
 */
export function useEventUpload(api: string, token: Token, specimenId: string, onDone: () => void) {
  const [status, setStatus] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const announce = useAnnounce()?.announce;
  const send = async (eventId: string, photo: File, replace: boolean) => {
    setStatus(t("photo.saving"));
    const current = await token();
    const r = current
      ? await uploadEventPhoto(
          { api, token: current },
          { specimenId, eventId, replace },
          photo,
          newRepeatKey(),
        )
      : { ok: false as const, error: SIGN_IN };
    setStatus(null);
    onDone();
    if (r.ok) return;
    const failed = t("photo.failed", { reason: refusalText(r.error) });
    setFailure(failed);
    announce?.(failed);
  };
  return { status, failure, send, reset: () => setFailure(null) };
}
