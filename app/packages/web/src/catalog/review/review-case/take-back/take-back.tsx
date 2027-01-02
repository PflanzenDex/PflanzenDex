import type { ApprovalUse } from "@pflanzendex/core";
import { useId, useState } from "react";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { refusalText } from "@/shared/lib/error-text";
import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Button } from "@/shared/ui/button.with-write";
import { Label } from "@/shared/ui/label";
import { Textarea } from "@/shared/ui/textarea";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { approvalUse, linkedCultivars } from "../../review-api";
import type { CaseActions } from "../use-case-actions";
import table from "./take-back.de.json";

const t = texts(table);
const plural = plurals(table);

/** What other keepers hold of the species, in words: "3 Pflanzen und 1 Pflegeprofil anderer Halter nutzen diese Art." (Q-165, P-10). */
export function inUseText(use: ApprovalUse | null): string {
  if (use === null || (use.specimens === 0 && use.careProfiles === 0)) return t("inUse.unknown");
  const specimens = plural.counted("inUse.specimens", use.specimens);
  const careProfiles = plural.counted("inUse.careProfiles", use.careProfiles);
  if (use.specimens > 0 && use.careProfiles > 0)
    return t("inUse.both", { specimens, careProfiles });
  return t("inUse.counted", { parts: use.specimens > 0 ? specimens : careProfiles });
}

/** How many approved cultivars still belong to the species: its approval stays while there are any (US-VAR-03). */
export function linkedText(cultivars: number | null): string {
  return cultivars === null ? t("linked.unknown") : plural.counted("linked", cultivars);
}

/**
 * Takes an approval back (US-BES-10, Q-165): the reason the operator types, then one plain button. When other keepers use
 * the species, or approved cultivars belong to it (US-VAR-03), the server refuses with their count; the form then gives
 * way to that count and to the line that nothing was changed, because a second try would end the same way. Any other
 * refusal shows its text at the button (P-10).
 */
function TakeBack(props: { caseId: string; actions: CaseActions }) {
  const { caseId, actions } = props;
  const [reason, setReason] = useState("");
  const field = useId();
  const { error } = actions;
  const refused =
    error?.code === "review.approval_in_use"
      ? inUseText(approvalUse(error))
      : error?.code === "review.approval_linked"
        ? linkedText(linkedCultivars(error))
        : null;
  if (refused !== null)
    return (
      <Banner variant="error" title={refused}>
        {t("inUse.kept")}
      </Banner>
    );
  return (
    <Stack dense>
      <Label htmlFor={field}>{t("label")}</Label>
      <Textarea
        id={field}
        value={reason}
        maxLength={500}
        onChange={(e) => setReason(e.target.value)}
      />
      <p className="m-0 text-sm text-muted-foreground">{t("help")}</p>
      {error && (
        <Banner variant="error" onDismiss={error.dismiss}>
          {refusalText(error)}
        </Banner>
      )}
      <Button
        type="button"
        variant="plain"
        size="touch"
        disabled={reason.trim() === ""}
        writing={actions.running}
        onClick={() => actions.takeBack(caseId, reason.trim())}
      >
        {t("action")}
      </Button>
    </Stack>
  );
}

/** The section "Entscheiden" of an approved case, which has only this decision left (US-BES-10). */
export function TakeBackSection(props: { caseId: string; actions: CaseActions }) {
  return (
    <GroupedList label={t("section")} free>
      <div className="min-w-0 rounded-card bg-card p-3">
        <TakeBack {...props} />
      </div>
    </GroupedList>
  );
}
