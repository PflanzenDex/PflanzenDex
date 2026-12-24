import type { WateringView } from "@pflanzendex/core";
import { call, useRequest } from "../../../shared/data";

/** The key of that read for one plant; a write cancels it before it reads again (`useWaterWrite`). */
export const lastWateredKey = (specimenId: string) =>
  ["monitoring", "watering", "last", specimenId] as const;

/**
 * The server's latest watering of one plant (US-MON-05, issue 3124), for the line "Zuletzt gegossen". Its key stands under
 * `["monitoring", "watering"]`, so the invalidation after "Gießen" and "Rückgängig" reads it again. It lives here and not
 * in `reminders-api`, which the first load holds (QG-U6).
 */
export function useLastWatered(
  api: string,
  token: () => Promise<string | undefined>,
  specimenId: string,
) {
  return useRequest({
    queryKey: lastWateredKey(specimenId),
    token,
    load: (tok) =>
      call<WateringView>(fetch, `${api}/specimens/${encodeURIComponent(specimenId)}/watering`, tok),
  });
}
