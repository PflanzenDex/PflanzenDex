import { useCallback, useEffect, useState } from "react";
import { Button } from "@/shared/ui/button";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import {
  LayerPart,
  LayerOpenRow,
} from "@/shared/patterns/responsive/layer-sheet/layer-part/layer-part";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { dateText, UNKNOWN, valueText } from "@/shared/lib/format";
import { useStoredPhoto } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import { DelayedSkeleton, useHeldLoader } from "@/shared/ui/skeleton.delayed";
import { useRequest } from "../../shared/data";
import { loadYear, type YearAnswer, type YearPhoto } from "./year-api";
import { FACTS } from "./year-facts";
import { YearSkeleton } from "./year-in-review.skeleton";
import table from "./year-in-review.de.json";

const t = texts(table);
type Token = () => Promise<string | undefined>;

function Photo(props: { api: string; token: Token; url: string; photo: YearPhoto; label: string }) {
  const state = useStoredPhoto({ api: props.api, token: props.token }, props.url);
  // A photo that cannot be loaded is left out; the facts do not depend on it.
  if (state === null || typeof state === "object") return null;
  return (
    <TextPair as="figure">
      <img
        src={state}
        alt={t("photoAlt", { label: props.label, date: dateText(props.photo.date) })}
        className="max-h-32 w-auto max-w-full rounded-lg object-contain"
      />
      <figcaption className="text-sm text-muted-foreground">
        {t("photoCaption", { label: props.label, date: dateText(props.photo.date) })}
      </figcaption>
    </TextPair>
  );
}

type Year = Extract<YearAnswer, { calmMode: false }>;

/** The largest healthy growth as one row: unknown says what is needed (P-08). */
function GrowthRow({ growth }: { growth: Year["growth"] }) {
  return (
    <GroupedRow
      title={t("fact.growth")}
      value={growth ? valueText(growth.growth) : UNKNOWN}
      meta={
        growth
          ? t("growthMeta", {
              name: growth.name,
              from: dateText(growth.from),
              until: dateText(growth.until),
            })
          : t("growthNeeded")
      }
    />
  );
}

/** What each row is counted from, said once (P-08): the rows stay label and number. */
function CountingRules() {
  return (
    <details className="text-sm text-muted-foreground">
      <DisclosureSummary className="inline-flex w-auto gap-2 text-primary">
        {t("counting")}
      </DisclosureSummary>
      <TextPair as="ul">
        {FACTS.map(([key, label, basis]) => (
          <li key={key}>{t("rule", { label: t(label), basis: t(basis) })}</li>
        ))}
        <li>{t("rule", { label: t("fact.growth"), basis: t("basis.growth") })}</li>
      </TextPair>
    </details>
  );
}

function Facts({ v }: { v: Year }) {
  if (!v.hasData) {
    return <p className="m-0 text-sm text-muted-foreground">{t("noData", { year: v.year })}</p>;
  }
  return (
    <>
      <GroupedList>
        {FACTS.map(([key, label]) => (
          <GroupedRow key={key} title={t(label)} value={v.counts[key]} />
        ))}
        <GrowthRow growth={v.growth} />
      </GroupedList>
      <CountingRules />
    </>
  );
}

function Photos(props: { api: string; token: Token; photos: NonNullable<Year["photos"]> }) {
  const { api, token, photos } = props;
  return (
    <ControlRow align="top">
      <Photo
        api={api}
        token={token}
        url={photos.urls.first}
        photo={photos.first}
        label={t("firstPhoto", { name: photos.name })}
      />
      <Photo
        api={api}
        token={token}
        url={photos.urls.last}
        photo={photos.last}
        label={t("lastPhoto", { name: photos.name })}
      />
    </ControlRow>
  );
}

/** The two year buttons at both ends; the status of a loading year stands between them, so they never move (US-QS-07). */
function YearPager(props: {
  year: number;
  refreshing: boolean;
  choose: (y: number | null) => void;
}) {
  const { year, refreshing, choose } = props;
  const running = new Date().getFullYear();
  return (
    <ControlRow justify="split">
      <Button type="button" variant="plain" onClick={() => choose(year - 1)}>
        {t("previous")}
      </Button>
      <span className="min-w-0 grow basis-0 text-center text-sm text-muted-foreground">
        {refreshing && (
          <DelayedSkeleton>
            <span role="status">{t("refreshing")}</span>
          </DelayedSkeleton>
        )}
      </span>
      <Button
        type="button"
        variant="plain"
        disabled={year >= running}
        onClick={() => choose(year + 1 >= running ? null : year + 1)}
      >
        {t("next")}
      </Button>
    </ControlRow>
  );
}

/** The layer's content: the year is loaded only while the layer is open (US-QS-15). */
function YearBody(props: { api: string; token: Token; onShown: (year: number | null) => void }) {
  const { api, token, onShown } = props;
  const [year, setYear] = useState<number | null>(null);
  const load = useCallback((t: string) => loadYear(api, t, year), [api, year]);
  const r = useRequest({
    queryKey: ["achievements", "year", year],
    token,
    load,
    keepPrevious: true,
  });
  const v = r.value;
  const loading = useHeldLoader(r.status === "pending" && v === undefined);
  const refreshing = useHeldLoader(r.placeholder);
  const shown = v && !v.calmMode && v.counts ? v.year : null;
  useEffect(() => {
    onShown(shown);
    return () => onShown(null);
  }, [shown, onShown]);
  if (loading) return <YearSkeleton />;
  if (!v) return null;
  if (v.calmMode || !v.counts) return null;
  return (
    <Stack>
      <YearPager year={v.year} refreshing={refreshing} choose={setYear} />
      <Facts v={v} />
      {v.photos && <Photos api={api} token={token} photos={v.photos} />}
    </Stack>
  );
}

/**
 * The year in review (US-ACH-07) as the row "Jahresrückblick" and its layer, titled with the year it shows: counted facts
 * of one calendar year from the own data, the counting rules once, the largest healthy growth and two photos. Unknown
 * stays "unbekannt" (P-08), an empty year says what would fill it (P-09). No percentage, no "besser als letztes Jahr",
 * no comparison (FR-ACH-04); private (P-05). Calm mode, a read error or an unexpected answer show nothing (US-ACH-08).
 */
export function YearInReviewSection(props: { api: string; token: Token }) {
  const [shown, setShown] = useState<number | null>(null);
  return (
    <LayerPart
      id="year"
      title={t("heading", { year: shown ?? new Date().getFullYear() })}
      opener={<LayerOpenRow id="year" title={t("title")} value={t("subtitle")} />}
    >
      <YearBody api={props.api} token={props.token} onShown={setShown} />
    </LayerPart>
  );
}
