import { useCallback } from "react";
import type { CorrectionEntry } from "@pflanzendex/core";
import { useRequest, type ApiError } from "../../../../shared/data";
import { REVIEW_KEY } from "../../review-case/use-case-actions";
import { loadOpenCorrections } from "./trade-names-api";

/** Under the key of the Prüfliste, so a decision there and here reloads it. */
const TRADE_NAMES_KEY = [...REVIEW_KEY, "trade-names"] as const;

/** The open trade-name proposals of the Prüfliste; `ready` says that the answer is there, so "nothing open" is a fact. */
export interface TradeNameQueue {
  readonly entries: readonly CorrectionEntry[];
  readonly ready: boolean;
  readonly error: ApiError | undefined;
  readonly retry: () => void;
}

export function useTradeNameQueue(
  api: string,
  token: () => Promise<string | undefined>,
): TradeNameQueue {
  const load = useCallback((t: string) => loadOpenCorrections(api, t), [api]);
  const r = useRequest({ queryKey: TRADE_NAMES_KEY, token, load });
  return {
    entries: (r.value?.entries ?? []).filter((c) => c.field === "tradeName"),
    ready: r.status === "ready",
    error: r.status === "error" ? r.error : undefined,
    retry: r.retry,
  };
}
