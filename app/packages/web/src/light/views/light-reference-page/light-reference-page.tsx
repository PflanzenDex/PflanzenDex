import { useCallback, useMemo, useState } from "react";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { SegmentedControl } from "@/shared/patterns/elements/segmented-control/segmented-control";
import { SectionSwipe } from "@/shared/patterns/elements/side-swipe/section-swipe/section-swipe";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { FullView } from "@/shared/patterns/navigation/full-view/full-view";
import { useLightReferenceBack } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { MoreHelp } from "@/shared/ui/more-help";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { useQueryClient, useReload, useRequest } from "../../../shared/data";
import { readActions, type Token } from "../../light-page/light-reads";
import {
  loadLightOverview,
  type LightOverview,
  type LightZone,
  type Response,
} from "../../shared/light-api/light-api";
import { LIGHT_KEY, sharedZones } from "../../shared/light-api/light-shared";
import { DerivationForm, type Derive } from "../../zones/derivation-view/derivation-view";
import { LightOverviewView } from "../light-overview-view/light-overview-view";
import { RulesView } from "../rules-view";
import table from "../../light.de.json";
import { LightReferenceSkeleton } from "./light-reference-page.skeleton";

const t = texts(table);

type Topic = "overview" | "rules" | "derive";
const TOPICS: readonly Topic[] = ["overview", "rules", "derive"];

interface Loaded {
  readonly zones: readonly LightZone[];
  readonly overview: Response<LightOverview>;
}

/** The lux overview; if only it cannot be loaded, the other parts stay usable and it offers its own retry (P-10). */
function OverviewSection(props: { overview: Response<LightOverview>; onRetry: () => void }) {
  const o = props.overview;
  if (o.ok) return <LightOverviewView data={o.value} />;
  return (
    <section aria-labelledby="overview-error" className="min-w-0">
      <Stack>
        <h2 id="overview-error" className="text-base font-semibold">
          {t("overview.title")}
        </h2>
        <EmptyState
          variant="error"
          title={t("reference.loadFailed")}
          description={refusalText(o.error)}
          action={{ label: t("reference.retry"), onClick: props.onRetry }}
        />
      </Stack>
    </section>
  );
}

/** The three parts as segments, one at a time (US-LIC-03, US-LIC-04, US-LIC-01). */
function Parts(props: { value: Loaded; derive: Derive; onRetry: () => void }) {
  const [topic, setTopic] = useState<Topic>("overview");
  return (
    <Stack fill>
      <SegmentedControl
        label={t("reference.parts")}
        options={TOPICS.map((value) => ({ value, label: t(`reference.${value}`) }))}
        value={topic}
        onChange={setTopic}
      />
      <SectionSwipe>
        {topic === "overview" && (
          <OverviewSection overview={props.value.overview} onRetry={props.onRetry} />
        )}
        {topic === "rules" && <RulesView zones={props.value.zones} />}
        {topic === "derive" && (
          <section aria-labelledby="assignment" className="min-w-0">
            <Stack>
              <h2 id="assignment" className="text-base font-semibold">
                {t("derive.title")}
              </h2>
              <MoreHelp className="text-sm text-muted-foreground" more={t("derive.more")}>
                {t("derive.text")}
              </MoreHelp>
              <DerivationForm onDerive={props.derive} />
            </Stack>
          </section>
        )}
      </SectionSwipe>
    </Stack>
  );
}

/** Loads the zones (shared copy) and the overview of the account and shows the parts. */
function Reference({ api, token }: { api: string; token: Token }) {
  const client = useQueryClient();
  const load = useCallback(
    async (session: string): Promise<Response<Loaded>> => {
      const [zones, overview] = await Promise.all([
        sharedZones(client, api, session),
        loadLightOverview(api, session),
      ]);
      return zones.ok ? { ok: true, value: { zones: zones.value, overview } } : zones;
    },
    [api, client],
  );
  const request = useRequest({ queryKey: [...LIGHT_KEY, "reference"], token, load });
  const reload = useReload(LIGHT_KEY);
  const derive = useMemo(() => readActions(api, token).zoneDerive, [api, token]);
  const loaded = request.value;
  return (
    <RequestState
      status={request.status}
      onRetry={request.retry}
      skeleton={<LightReferenceSkeleton label={t("page.loading")} />}
      skeletonAtOnce
      {...(request.error
        ? { errorText: t("page.loadFailed", { reason: refusalText(request.error) }) }
        : {})}
    >
      {loaded && <Parts value={loaded} derive={derive} onRetry={() => void reload()} />}
    </RequestState>
  );
}

/**
 * "Lichtbedarf und Einstufung" (US-LIC-06, US-QS-32, SG-NAV-04): a page of its own, because it is only read. Its title is
 * the one h1 in every state, and its chevron leads back to the locations and light zones.
 */
export function LightReferencePage({ api, token }: { api: string; token: Token }) {
  const back = useLightReferenceBack();
  return (
    <FullView headingId="light-reference-title" title={t("layers.reference")} back={back}>
      <Reference api={api} token={token} />
    </FullView>
  );
}
