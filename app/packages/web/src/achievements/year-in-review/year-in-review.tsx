import { useCallback, useEffect, useState } from "react";
import { Button } from "@/shared/ui/button";
import { DisclosureSummary } from "@/shared/ui/more-help.disclosure-summary";
import { AccountTopicRow } from "@/shared/patterns/navigation/account-topic-row/account-topic-row";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { dateText, UNKNOWN, valueText } from "@/shared/lib/format";
import { useStoredPhoto } from "@/shared/platform/browser/use-stored-photo";
import { texts } from "@/shared/lib/text-rules/texts";
import { DelayedSkeleton, useHeldLoader } from "@/shared/ui/skeleton.delayed";
import { RequestState } from "@/shared/patterns/states/request-state/request-state";
import { useRequest } from "../../shared/data";
import { CalmNote } from "../calm-mode/calm-note/calm-note";
import { loadYear, type YearAnswer, type YearPhoto } from "./year-api";
import { FACTS } from "./year-facts";
import { YearSkeleton } from "./year-in-review.skeleton";
import table from "./year-in-review.de.json";

const t = texts(table);
type Token = () => Promise<string | undefined>;
type OnTitle = ((title: string | undefined) => void) | undefined;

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

/**
 * The page of the year in review (US-ACH-07, US-QS-17), titled with the year it shows (`onTitle`): counted facts from the
 * own data, the counting rules once, the largest healthy growth, two photos. Unknown stays "unbekannt" (P-08), an empty
 * year says what would fill it (P-09), nothing compares (FR-ACH-04, P-05), failure and quiet mode say why (P-10).
 */
export function YearInReviewPage(props: { api: string; token: Token; onTitle?: OnTitle }) {
  const { api, token, onTitle } = props;
  const [year, setYear] = useState<number | null>(null);
  const load = useCallback((t: string) => loadYear(api, t, year), [api, year]);
  const r = useRequest({
    queryKey: ["achievements", "year", year],
    token,
    load,
    keepPrevious: true,
  });
  const v = r.value;
  const refreshing = useHeldLoader(r.placeholder);
  const shown = v && !v.calmMode && v.counts ? v.year : new Date().getFullYear();
  // Calm mode shows no year, so the page keeps the plain name of its topic.
  const heading = v?.calmMode ? undefined : t("heading", { year: shown });
  useEffect(() => {
    onTitle?.(heading);
    return () => onTitle?.(undefined);
  }, [heading, onTitle]);
  if (v?.calmMode) return <CalmNote />;
  const broken = v !== undefined && !v.counts;
  return (
    <RequestState
      status={broken ? "error" : r.status}
      {...(r.error ? { errorText: r.error.text } : {})}
      onRetry={r.retry}
      skeletonAtOnce
      skeleton={<YearSkeleton />}
    >
      {v?.counts && (
        <Stack>
          <YearPager year={v.year} refreshing={refreshing} choose={setYear} />
          <Facts v={v} />
          {v.photos && <Photos api={api} token={token} photos={v.photos} />}
        </Stack>
      )}
    </RequestState>
  );
}

/** The row "Jahresrückblick" to its page: the year loads only there. */
export function YearInReviewSection() {
  return <AccountTopicRow section="achievements" topic="year" value={t("subtitle")} />;
}
