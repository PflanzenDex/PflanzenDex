import { useCallback, useMemo, useState } from "react";
import { useSay } from "@/shared/platform/announcer/use-say";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { useQueryClient, useRepeatKey, useReload, useRequest } from "../../shared/data";
import { LightView } from "../views/light-view/light-view";
import { buildActions } from "./light-actions";
import { LightPageSkeleton } from "./light-page.skeleton";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  loadHints,
  loadLightOverview,
  type ApiError,
  type LightData,
  type LightOverview,
  type Response,
} from "../shared/light-api/light-api";
import { LIGHT_KEY, sharedLocations, sharedZones } from "../shared/light-api/light-shared";
import table from "../light.de.json";

const ui = texts(table);

type Loaded = { data: LightData; overview: Response<LightOverview> };

/** Loads the data and connects the view to the API; after every write it reloads (never guesses). */
export function LightPage(props: {
  api: string;
  token: () => Promise<string | undefined>;
  /** Inside the Sammlung the frame above names the page (`FullView`, issue 1031): no second h1 from here. */
  hosted?: boolean;
}) {
  const [lastError, setLastError] = useState<ApiError | undefined>();
  const { api, token } = props;
  const say = useSay();

  const client = useQueryClient();
  const loadAll = useCallback(
    async (t: string): Promise<Response<Loaded>> => {
      // Zones and locations come from their shared copies (issue 1244); hints and overview are this page's own.
      const [z, s, h, o] = await Promise.all([
        sharedZones(client, api, t),
        sharedLocations(client, api, t),
        loadHints(api, t),
        loadLightOverview(api, t),
      ]);
      if (!z.ok) return z;
      if (!s.ok) return s;
      if (!h.ok) return h;
      // The overview is an addition: if only it fails, the zones and locations stay usable.
      const data = { zones: z.value, locations: s.value, hints: h.value };
      return { ok: true, value: { data, overview: o } };
    },
    [api, client],
  );
  const request = useRequest({ queryKey: [...LIGHT_KEY, "page"], token, load: loadAll });
  const reload = useReload(LIGHT_KEY);
  const load = useCallback(() => reload(), [reload]);

  const keys = useRepeatKey();
  const actions = useMemo(
    () => buildActions({ api, token, keys }, load, setLastError, say),
    [api, token, load, say, keys],
  );

  const loading = ui("page.loading");
  const z = request.value;
  return (
    <RequestState
      status={request.status}
      onRetry={request.retry}
      {...(props.hosted ? {} : { heading: ui("view.title") })}
      skeleton={<LightPageSkeleton label={loading} />}
      {...(request.error ? { errorText: errorTitle(request.error) } : {})}
    >
      {z && (
        <LightView
          data={z.data}
          actions={actions}
          overview={z.overview}
          onRetry={() => void load()}
          {...(props.hosted ? { hosted: true } : {})}
          {...(lastError ? { error: lastError } : {})}
        />
      )}
    </RequestState>
  );
}

/** The failed load names what could not be loaded and why, in the German text of the code (P-10). */
const errorTitle = (e: { code: string; text: string }) =>
  ui("page.loadFailed", { reason: refusalText(e as ApiError) });
