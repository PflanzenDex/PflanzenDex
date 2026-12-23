import {
  GENERAL_STARTING_VALUE,
  REPOT_INTERVAL_STARTING_MONTHS,
  type PlanPot,
  type RepotHint,
  type RepotPlan,
} from "@pflanzendex/core";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { Quiet } from "../../../../specimens/cards/parts/parts";
import { signLabel } from "../observations/observations";
import { nameHasSize, potSizeText } from "../pot-text";
import table from "../../repot.de.json";

const t = texts(table);

/** The hints of the plan, or "Gerade kein Grund zum Umtopfen." (P-09); the season advice follows the hints. */
export function HintList(props: {
  hints: readonly RepotHint[];
  season: RepotPlan["seasonAdvice"];
}) {
  if (props.hints.length === 0) return <Quiet>{t("plan.none")}</Quiet>;
  return (
    <TextPair>
      <Stack as="ul" dense label={t("plan.hints")}>
        {props.hints.map((hint) => (
          <li key={hint.reason}>
            <TextPair>
              <HintText hint={hint} />
            </TextPair>
          </li>
        ))}
      </Stack>
      {props.season === "spring" ? <p>{t("season.spring")}</p> : null}
      {props.season === "phase_unknown" ? <p>{t("season.unknown")}</p> : null}
    </TextPair>
  );
}

/** One hint: the time hint names how long ago and its source; an observation names itself and its day (P-08). */
function HintText({ hint }: { hint: RepotHint }) {
  if (hint.reason !== "interval")
    return (
      <span>
        {t("hint.sign", { label: signLabel(hint.reason), date: dateText(hint.tickedOn) })}
      </span>
    );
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

/**
 * "Beobachtungen: keine" where none is ticked. Ticked ones are the hints above with their day, so no joined line repeats them
 * (issue 1967, F-0196, Q14: each fact once per view).
 */
export function SignsNone(props: { hints: readonly RepotHint[] }) {
  if (props.hints.some((h) => h.reason !== "interval")) return null;
  return <p>{t("plan.signsNone")}</p>;
}
