import type { IntroductionFigure, IntroductionFigures } from "@pflanzendex/core";
import { useCallback, type ReactNode } from "react";
import { Check, X } from "lucide-react";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadIntroduction } from "../../api/access-api";
import { MoreHelp } from "@/shared/ui/more-help";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { keepTogether, withUnit } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./introduction-section.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/** A duration: seconds below a minute, minutes and seconds from 60 s on: "6 min 19 s" for 379 s (US-QS-32). */
function duration(value: number): string {
  // Whole seconds first, so a fractional median reads as the seconds the keeper sees (379.5 s is "6 min 20 s").
  const seconds = Math.round(value);
  if (seconds < 60) return withUnit(seconds, t("unit.second"));
  const minutes = withUnit(Math.floor(seconds / 60), t("unit.minute"));
  const rest = seconds % 60;
  return rest === 0 ? minutes : `${minutes} ${withUnit(rest, t("unit.second"))}`;
}

/** The verdict as a mark and words, so it is not carried by colour alone (SG-COLOR-05). */
function Verdict(props: { met: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      {props.met ? (
        <Check aria-hidden="true" className="size-4 shrink-0" />
      ) : (
        <X aria-hidden="true" className="size-4 shrink-0" />
      )}
      {t(props.met ? "figure.met" : "figure.notMet")}
    </span>
  );
}

/** The target and the verdict of a figure: "Ziel: höchstens 90 s · erreicht"; an unknown figure keeps its target (P-08). */
function targetLine(target: string, met: boolean | null): ReactNode {
  const goal = t("figure.target", { target });
  if (met === null) return goal;
  return (
    <>
      {goal}
      {" · "}
      <Verdict met={met} />
    </>
  );
}

/**
 * One figure as a row: its name, its one emphasised value (or "unbekannt (zu wenige Konten)" while too few accounts
 * exist), and its target with the verdict in the meta line.
 */
function Figure(props: {
  title: string;
  figure: IntroductionFigure;
  format: (n: number) => string;
  target: string;
}) {
  const { figure } = props;
  return (
    <GroupedRow
      // A long value ("unbekannt (zu wenige Konten)") moves below the name when the name would keep less than 96 px
      // (the rule of the object rows, SG-LIST-03; finding W-17).
      variant="object"
      title={props.title}
      trailing={
        <span className="font-semibold tabular-nums">
          {figure.known ? props.format(figure.value) : t("figure.unknown")}
        </span>
      }
      meta={targetLine(props.target, figure.known ? figure.targetMet : null)}
    />
  );
}

function Figures(props: { figures: IntroductionFigures }) {
  const f = props.figures;
  const secondsTarget = t("target.limit", { value: withUnit(90, t("unit.second")) });
  const percentTarget = t("target.limit", { value: withUnit(25, t("unit.percent")) });
  return (
    <>
      <GroupedList>
        <Figure
          title={t("figures.median")}
          figure={f.medianSecondsToFirstPlant}
          format={duration}
          target={secondsTarget}
        />
        <Figure
          title={t("figures.withoutPlant", { days: f.settleDays })}
          figure={f.withoutPlantPercent}
          format={(n) => withUnit(n, t("unit.percent"))}
          target={percentTarget}
        />
        <GroupedRow
          variant="object"
          title={t("figures.steps")}
          trailing={<span className="font-semibold tabular-nums">{f.steps.value}</span>}
          // The steps keep their line as it was ("Ziel: höchstens 3 · erreicht").
          meta={
            <span className="inline-flex items-center gap-1">
              {f.steps.targetMet ? (
                <Check aria-hidden="true" className="size-4 shrink-0" />
              ) : (
                <X aria-hidden="true" className="size-4 shrink-0" />
              )}
              {/* The text stands in a span of its own: the flex box above would make each part an item (SG-TYPE-05, issue 2675). */}
              <span>
                {metaParts(
                  <>
                    {t("figures.stepsTarget", {
                      verdict: t(f.steps.targetMet ? "figure.met" : "figure.notMet"),
                    })}
                  </>,
                )}
              </span>
            </span>
          }
        />
      </GroupedList>
      <MoreHelp more={keepTogether(t("figures.help", { min: f.minAccounts }))}>
        {keepTogether(
          t("figures.counted", {
            days: f.windowDays,
            accounts: f.accounts ?? t("figures.accountsUnknown", { min: f.minAccounts }),
          }),
        )}
      </MoreHelp>
    </>
  );
}

/**
 * The figures of the introduction for the operator (US-ONB-08), in the layer "Einstieg": derived from existing creation
 * dates only, aggregated, unknown below a minimum of accounts. A failure to load stays visible as text (P-10) and
 * blocks nothing else. The layer gives the heading.
 */
export function IntroductionSection(props: { api: string; token: Token }) {
  const { api, token } = props;
  const load = useCallback((t: string) => loadIntroduction(api, t), [api]);
  return (
    <section aria-label={t("layer.label")} className="@container">
      <Stack>
        <LoadFrame
          queryKey={["account", "operator", "introduction"]}
          token={token}
          load={load}
          loadingText={t("loading")}
          loadingStatus={<p role="status">{t("loading")}</p>}
        >
          {(figures: IntroductionFigures) => <Figures figures={figures} />}
        </LoadFrame>
      </Stack>
    </section>
  );
}
