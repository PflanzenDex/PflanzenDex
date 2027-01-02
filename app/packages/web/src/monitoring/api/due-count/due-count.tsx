import { useCallback, useMemo, type ReactNode } from "react";
import { useRequest } from "../../../shared/data";
import { loadWateringDue } from "../reminders-api";

export const WATERING_KEY = ["monitoring", "watering"] as const;
/** The count's own key below the key of the page: a write that invalidates `WATERING_KEY` refreshes both (prefix match). */
export const WATERING_DUE_KEY = [...WATERING_KEY, "due"] as const;

/**
 * How many plants are due for watering (US-QS-18): one integer from `GET /watering/due`, so the badge and the overview do not read
 * the species and the photos of the plan. Its key lies below the key of the page, so a write of the page refreshes both.
 */
export function useDueCount(api: string, token: () => Promise<string | undefined>) {
  const load = useCallback((t: string) => loadWateringDue(api, t), [api]);
  const r = useRequest({ queryKey: WATERING_DUE_KEY, token, load });
  return { status: r.status, count: r.value?.length };
}

export type DueCount = ReturnType<typeof useDueCount>;

/** Whether this plant is due for watering today (US-MON-05), the same request and key as the count; `false` until it is read. */
export function useWateringDue(
  api: string,
  token: () => Promise<string | undefined>,
  specimenId: string,
): boolean {
  const load = useCallback((t: string) => loadWateringDue(api, t), [api]);
  const r = useRequest({ queryKey: WATERING_DUE_KEY, token, load });
  return r.value?.some((row) => row.specimenId === specimenId) ?? false;
}

/**
 * The IDs of the plants due for watering today, for a choice of several plants (US-BES-20): the same request and key as the
 * count. `ids` is `undefined` until the answer is there; a failure keeps its retry (P-10).
 */
export function useDueIds(api: string, token: () => Promise<string | undefined>) {
  const load = useCallback((t: string) => loadWateringDue(api, t), [api]);
  const r = useRequest({ queryKey: WATERING_DUE_KEY, token, load });
  const ids = useMemo(() => r.value && new Set(r.value.map((row) => row.specimenId)), [r.value]);
  return { status: r.status, ids, error: r.error, retry: r.retry };
}

/** Hands the count to `children` (US-QS-18); see `WateringList` (`count`). */
export function DueCountOf(props: {
  api: string;
  token: () => Promise<string | undefined>;
  children: (due: DueCount) => ReactNode;
}) {
  return <>{props.children(useDueCount(props.api, props.token))}</>;
}
