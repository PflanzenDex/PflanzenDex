import { CARE_PHASE_DORMANCY, type OfferPreview } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button.with-write";
import { Checkbox } from "@/shared/ui/checkbox";
import { MoreHelp } from "@/shared/ui/more-help";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { healthText } from "../health-text";
import table from "../../../swap.de.json";

const t = texts(table);

/**
 * What friends will learn and what has to be settled before the offer can be made (US-SOZ-08): the sharing (the offer needs
 * `Share = friends`, with a way to set it), an existing offer, the health details, the dormancy phase, the explicit
 * confirmation for an open treatment, and the plant law notice (FR-SOZ-09: informs, never blocks).
 */
export function OfferNotices(props: {
  preview: OfferPreview;
  confirm: boolean;
  busy: boolean;
  onConfirm: (v: boolean) => void;
  onShare: () => void;
}) {
  const p = props.preview;
  return (
    <Stack dense>
      {!p.shared && (
        <div className="rounded-lg border border-warning-border p-3">
          <p>{t("offerNotices.notShared")}</p>
          <Button
            type="button"
            size="touch"
            variant="tinted"
            writing={props.busy}
            onClick={props.onShare}
          >
            {t("offerNotices.share")}
          </Button>
        </div>
      )}
      {p.offered && (
        <p className="rounded-lg border border-border p-3">{t("offerNotices.offered")}</p>
      )}
      <p className="text-sm">{healthText(p.health)}</p>
      {p.phase === CARE_PHASE_DORMANCY && <p className="text-sm">{t("card.dormancy")}</p>}
      {p.health.treatmentOpen && (
        <Checkbox checked={props.confirm} onChange={(e) => props.onConfirm(e.target.checked)}>
          {t("offerNotices.confirm")}
        </Checkbox>
      )}
      <MoreHelp more={p.notice}>{t("offerNotices.protected")}</MoreHelp>
    </Stack>
  );
}
