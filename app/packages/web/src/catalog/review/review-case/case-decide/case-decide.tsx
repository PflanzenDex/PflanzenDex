import type { ReviewEntry } from "@pflanzendex/core";
import { useId, useState } from "react";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { refusalText } from "@/shared/lib/error-text";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { SCIENTIFIC } from "@/shared/species-name/species-name";
import { Button } from "@/shared/ui/button";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import type { ApiError } from "../../../../shared/data";
import { issueText } from "../../review-text";
import { NearName } from "../name-diff/name-diff";
import type { CaseActions } from "../use-case-actions";
import table from "./case-decide.de.json";

const t = texts(table);

interface MergeTarget {
  readonly id: string;
  readonly name: string;
}

/** The species this proposal can be merged into: a possible duplicate or a near spelling, each species once (US-BES-10). */
function mergeTargets(entry: ReviewEntry): MergeTarget[] {
  const targets = [
    ...entry.similar.map((s) => ({ id: s.id, name: s.latinName })),
    ...entry.nearSpelling.map((s) => ({ id: s.id, name: s.latinName })),
  ];
  return targets.filter((target, index) => targets.findIndex((x) => x.id === target.id) === index);
}

/** The hints above the decision: a possible duplicate with the name it was found by, a near spelling with its difference (US-BES-10). */
function Hints({ entry }: { entry: ReviewEntry }) {
  if (entry.similar.length === 0 && entry.nearSpelling.length === 0) return null;
  const own = entry.species?.latinName ?? null;
  return (
    <div className="text-sm">
      <Stack as="ul" dense>
        {entry.similar.map((s) => (
          <li key={`similar-${s.id}`} className="[overflow-wrap:anywhere]">
            {t("hint.similar")} <i className={SCIENTIFIC}>{s.latinName}</i>{" "}
            {t("hint.matched", { name: s.matchedOn })}
          </li>
        ))}
        {entry.nearSpelling.map((s) => (
          <li key={`near-${s.id}`}>
            {t("hint.near")}{" "}
            {own === null ? (
              <i className={SCIENTIFIC}>{s.latinName}</i>
            ) : (
              <NearName own={own} other={s.latinName} distance={s.distance} />
            )}
          </li>
        ))}
      </Stack>
    </div>
  );
}

/**
 * The box above the buttons (US-BES-10, SG-BTN-05): it says the proposal is complete, or names each missing value on a
 * line of its own, so a disabled "Freigeben" always says why (P-09). The button points at it.
 */
function Readiness(props: { entry: ReviewEntry; id: string }) {
  const { issues } = props.entry;
  if (issues.length === 0)
    return (
      <p id={props.id} className="m-0 rounded-lg border border-border p-3 text-sm">
        {t("ready")}
      </p>
    );
  return (
    <div
      id={props.id}
      className="rounded-lg border border-warning-border bg-warning p-3 text-sm text-warning-foreground"
    >
      <TextPair>
        <p className="m-0 font-semibold">{t("blocked")}</p>
        <ul className="m-0 list-disc pl-5">
          {issues.map((issue) => (
            <li key={`${issue.field}-${issue.reason}`}>{issueText(issue)}</li>
          ))}
        </ul>
      </TextPair>
    </div>
  );
}

/** The reason field of "Zurückweisen": free text the creator sees (US-BES-10). */
function ReasonField(props: { value: string; onChange: (value: string) => void }) {
  const field = useId();
  return (
    <Stack dense>
      <Label htmlFor={field}>{t("reject.label")}</Label>
      <Textarea
        id={field}
        value={props.value}
        maxLength={500}
        onChange={(e) => props.onChange(e.target.value)}
      />
      <p className="m-0 text-sm text-muted-foreground">{t("reject.help")}</p>
    </Stack>
  );
}

/** The refusal of the last write, at the controls (SG-FEED-01, P-10): the German text of its code. */
function Refusal({ error }: { error: ApiError }) {
  return (
    <div role="alert" className="rounded-lg border border-destructive p-3 text-sm text-destructive">
      <p className="m-0">{refusalText(error)}</p>
      <RefusalClose error={error} />
    </div>
  );
}

/**
 * The third section of the case page, "Entscheiden" (US-BES-10): the hints about a possible duplicate or a near spelling,
 * the readiness box, the reason field and the buttons. "Freigeben" is the one filled button and stays enabled for a near
 * spelling; it is off while a required value is missing or the name is approved already. "Zurückweisen" needs a reason the
 * creator sees. A merge is offered for every similar species, as a tinted button.
 */
export function CaseDecide(props: { entry: ReviewEntry; actions: CaseActions }) {
  const { entry, actions } = props;
  const id = entry.reviewCase.id;
  const [reason, setReason] = useState("");
  const readiness = useId();
  return (
    <GroupedList label={t("section")} free>
      <div className="min-w-0 rounded-card bg-card p-3">
        <Stack>
          <Hints entry={entry} />
          <Readiness entry={entry} id={readiness} />
          <ReasonField value={reason} onChange={setReason} />
          {actions.error && <Refusal error={actions.error} />}
          <ControlRow>
            <Button
              type="button"
              size="touch"
              disabled={actions.running || entry.issues.length > 0}
              aria-describedby={readiness}
              onClick={() => actions.approve(id)}
            >
              {t("approve")}
            </Button>
            <Button
              type="button"
              variant="plain"
              size="touch"
              disabled={actions.running || reason.trim() === ""}
              onClick={() => actions.reject(id, reason.trim())}
            >
              {t("reject")}
            </Button>
            {mergeTargets(entry).map((target) => (
              <Button
                key={target.id}
                type="button"
                variant="tinted"
                size="touch"
                className="h-auto whitespace-normal py-2"
                disabled={actions.running}
                onClick={() => actions.merge(id, target.id)}
              >
                {t("merge", { name: target.name })}
              </Button>
            ))}
          </ControlRow>
        </Stack>
      </div>
    </GroupedList>
  );
}
