import type { TreatmentListRow } from "@pflanzendex/core";
import { keepTogether, overdueChip } from "@/shared/lib/format";
import { cn } from "@/shared/lib/utils";
import { ATTENTION_CLASSES } from "../../shared/notices";

type Status = TreatmentListRow["status"];

const CHIP = new Set(["overdue", "today"]);

/** Whether a due state asks for attention: overdue or due today. */
export const needsAttention = (status: Status): boolean => CHIP.has(status.kind);

/** The words of a due state, as the chip shows them. */
export const statusWords = (status: Status): string =>
  overdueChip(status.text) ?? keepTogether(status.text);

/**
 * The due state of an open treatment, the same on its row and on its page (US-BEH-02): the words say it first, the amber
 * tint of an overdue or due-today date only underlines it (never by colour alone). `inline` puts it inside a line of text.
 */
export function StatusChip({ status, inline }: { status: Status; inline?: boolean }) {
  const Tag = inline ? "span" : "p";
  return (
    <Tag
      className={cn(
        "w-fit rounded-control px-2.5 py-0.5 text-label font-semibold",
        inline && "inline-block",
        needsAttention(status) && ATTENTION_CLASSES,
      )}
    >
      {statusWords(status)}
    </Tag>
  );
}
