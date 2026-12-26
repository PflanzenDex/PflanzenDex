import { useEffect, useState, type ReactNode } from "react";
import {
  SCREEN_STALE_TIME,
  requestQueryFn,
  useQueryClient,
  useRequest,
  type QueryClient,
} from "@/shared/data";
import { hintsKey, isNoteOccasion, loadHints, type HintState } from "../hint-api";
import { HintPlace } from "../hint-place/hint-place";
import { requestNoteCode } from "..";

type Token = () => Promise<string | undefined>;

/**
 * How long the answer of a prefetch stays in the cache when nobody reads it (starting value, assumption: 30 minutes). The
 * default of the data layer is 5 minutes, and a prefetch has no reader until a layer opens, so a keeper who stays on the
 * plants screen longer would open the layer without its note again (issue 2384).
 */
const KEEP_TIME = 30 * 60_000;

/**
 * The note of one occasion for its place (`HintPlace`): the note while the server picks that occasion, else nothing.
 * `decided` is the number of cards a deck decided so far: the first decision dismisses the note (US-ENT-01, US-TAU-02).
 */
type Note = (occasion: string, options?: { decided?: number }) => ReactNode;

/**
 * Asks for the hint and the note's code before its view opens (US-QS-23, issue 2384): the plants screen calls it when it
 * shows, so the plant layer that opens later has both and its first render holds the note. Nothing is asked for no occasion;
 * a failure leaves the cache empty, so the layer asks itself, and nothing here throws (P-10: the view fails open).
 */
export async function prefetchHints(
  client: QueryClient,
  api: string,
  token: Token,
  applicable: readonly string[],
): Promise<void> {
  if (applicable.length === 0) return;
  const code = requestNoteCode();
  await client.prefetchQuery({
    queryKey: hintsKey(applicable),
    staleTime: SCREEN_STALE_TIME,
    gcTime: KEEP_TIME,
    queryFn: requestQueryFn(token, (accessToken) => loadHints(api, accessToken, applicable)),
  });
  await code;
}

/**
 * The calm hint of a view with places of its own (US-ONB-07, the plant layer): one request asks the server which of the
 * applicable occasions is due, and `children` gets the note of each occasion for its place, so only the due one shows,
 * where it helps. The answer comes through the data layer, so a copy that `prefetchHints` fetched a moment earlier is there
 * at once; the content renders at once, and the note's code is asked for with the answer (DS-08). A place that was drawn
 * without both keeps no note until it is drawn again (`HintPlace`). It never blocks, and a failed request fails open: no
 * note shows, the view keeps its content (P-10). A dismissal updates the copy, so the note does not return.
 */
export function ContextHint(props: {
  api: string;
  token: Token;
  applicable: readonly string[];
  children: (note: Note) => ReactNode;
}) {
  const { api, token, applicable } = props;
  const client = useQueryClient();
  const queryKey = hintsKey(applicable);
  const asks = applicable.length > 0;
  const hints = useRequest<HintState>({
    queryKey,
    token,
    load: (accessToken) => loadHints(api, accessToken, applicable),
    enabled: asks,
    staleTime: SCREEN_STALE_TIME,
  });
  useEffect(() => void (asks && requestNoteCode()), [asks]);
  const [drawn] = useState(() => new Map<string, boolean>());
  // The picked occasion counts only while the view still lists it: a write may have ended it meanwhile.
  const hint = hints.value?.hint;
  const due = isNoteOccasion(hint) && applicable.includes(hint) ? hint : null;
  const note: Note = (occasion, options) => {
    // A request that is on its way would restore the dismissed note when it answers: it is cancelled first.
    const gone = async () => {
      await client.cancelQueries({ queryKey });
      client.setQueryData<HintState>(queryKey, (old) => old && { ...old, hint: null });
    };
    return (
      <HintPlace
        key={occasion}
        occasion={occasion}
        due={due}
        drawn={drawn}
        api={api}
        token={token}
        onGone={() => void gone()}
        decided={options?.decided ?? 0}
      />
    );
  };
  return <>{props.children(note)}</>;
}
