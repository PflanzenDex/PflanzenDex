import { useRef } from "react";
import { isOnline } from "@/shared/platform/browser/network";
import type { Say } from "@/shared/platform/announcer/use-say";
import {
  isKeyConflict,
  SIGN_IN,
  useInvalidate,
  useWriteAction,
  type ApiError,
} from "../../../shared/data";
import { locateKey, setSpecimenLocation } from "../model/specimens-api";
import { COLLECTION_KEY, type Token } from "./use-collection";

/**
 * Sets the location of a plant from its layer (US-PHA-03, US-QS-23). It resolves with the refusal of the write, which the
 * control shows under its button with the German text of its code (US-QS-32, P-10: never a toast), or `null` when the write
 * was saved. A key conflict holds its key until the keeper dismisses it (US-QS-03): the refusal carries the control that
 * frees it. Offline the write waits in the buffer, which says so (US-QS-10): nothing is refused yet, so the layer goes on.
 * A write that never ran (no sign-in) is refused as the sign-in refusal. The result of a saved write is said by `say`.
 */
export function useLocate(api: string, token: Token, say: Say) {
  // Whether the last write was answered with a refusal, also the one that never ran.
  const refused = useRef(false);
  // The refusal text arrives later (lazy), so a missing sign-in is noted here, when the token is asked for.
  const checked: Token = async () => {
    const t = await token();
    if (t === undefined) refused.current = true;
    return t;
  };
  const place = useWriteAction(checked, useInvalidate(COLLECTION_KEY), (message, kind) => {
    if (kind === "error") refused.current = true;
    else say(message);
  });
  return async (
    specimenId: string,
    locationId: string,
    success: string,
  ): Promise<ApiError | null> => {
    const answer: { error: ApiError | null } = { error: null };
    refused.current = false;
    const written = place.run(
      async (t, opts) => {
        const r = await setSpecimenLocation(api, t, { id: specimenId, locationId }, opts);
        answer.error = r.ok ? null : r.error;
        return r;
      },
      success,
      locateKey(specimenId, locationId),
    );
    if (!isOnline()) return null;
    await written;
    const { error } = answer;
    if (error) return isKeyConflict(error) ? { ...error, dismiss: place.dismissRefusal } : error;
    return refused.current ? { ...SIGN_IN } : null;
  };
}
