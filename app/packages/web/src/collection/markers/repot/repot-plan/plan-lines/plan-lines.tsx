import {
  GENERAL_STARTING_VALUE,
  REPOT_INTERVAL_STARTING_MONTHS,
  type PlanPot,
  type RepotHint,
  type RepotPlan,
} from "@pflanzendex/core";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { Quiet } from "../../../../specimens/cards/parts/parts";
import { nameHasSize, potSizeText } from "../pot-text";
import table from "../../repot.de.json";

const t = texts(table);

/** The time hint of the plan, the one hint that is no sign. */
type IntervalHint = Extract<RepotHint, { reason: "interval" }>;

/**
 * The time hint of the plan and the season advice, or "Gerade kein Grund zum Umtopfen." while there is no reason at all (P-09).
 * The ticked signs are reasons too, and they stand once, in their own group below (`SignsGroup`, issue 1967, F-0196).
 */
export function HintList(props: {
  hints: readonly RepotHint[];
  season: RepotPlan["seasonAdvice"];
}) {
  if (props.hints.length === 0) return <Quiet>{t("plan.none")}</Quiet>;
  const interval = props.hints.filter((hint): hint is IntervalHint => hint.reason === "interval");
  const season = seasonText(props.season);
  if (interval.length === 0 && season === null) return null;
  return (
    <TextPair>
      {interval.length > 0 ? (
        <Stack as="ul" dense label={t("plan.hints")}>
          {interval.map((hint) => (
            <li key={hint.reason}>
              <TextPair>
                <HintText hint={hint} />
              </TextPair>
            </li>
          ))}
        </Stack>
      ) : null}
      {season === null ? null : <p>{season}</p>}
    </TextPair>
  );
}

function seasonText(season: RepotPlan["seasonAdvice"]): string | null {
  if (season === "spring") return t("season.spring");
  return season === "phase_unknown" ? t("season.unknown") : null;
}

/** The time hint names how long ago and its source (P-08). */
function HintText({ hint }: { hint: IntervalHint }) {
  return (
    <>
      <span>
        {hint.monthsAgo === 1
          ? t("plan.intervalOne", { months: hint.monthsAgo })
          : t("plan.intervalOther", { months: hint.monthsAgo })}
      </span>
      <Quiet>
        {hint.source === GENERAL_STARTING_VALUE
          ? t("plan.general", { months: REPOT_INTERVAL_STARTING_MONTHS })
          : t("plan.source", { source: hint.source })}
      </Quiet>
    </>
  );
}

/** The pot the plant sits in; without a recorded pot the line says so (P-08). */
export function CurrentPot(props: { pot: PlanPot | null }) {
  const { pot } = props;
  if (pot === null) return <p>{t("pot.currentNone")}</p>;
  if (nameHasSize(pot)) return <p>{t("pot.currentNameOnly", { name: pot.name })}</p>;
  return (
    <p>
      {pot.diameterCm === null
        ? t("pot.currentUnknownSize", { name: pot.name })
        : t("pot.current", { name: pot.name, size: potSizeText(pot) })}
    </p>
  );
}
