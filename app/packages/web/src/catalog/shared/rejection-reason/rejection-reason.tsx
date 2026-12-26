import { texts } from "@/shared/lib/text-rules/texts";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { cn } from "@/shared/lib/utils";
import table from "./rejection-reason.de.json";

const t = texts(table);

/** The name of the reason a reviewer gave when rejecting a proposal; one name on the species page, the form and the case page. */
export const REASON_LABEL = t("label");

/**
 * The reason a reviewer gave for rejecting a proposal (US-BES-10), as a neutral fact: a plain bordered note, never the amber
 * of a warning (SG-COLOR-04). The text is the reviewer's own and keeps its line breaks. The creator reads it on the species
 * page and above the form that proposes the species again; the decider is never named (P-05).
 */
export function RejectionReason(props: { reason: string; className?: string }) {
  return (
    <dl className={cn("m-0 min-w-0 rounded-lg border border-border p-3", props.className)}>
      <TextPair>
        <dt className="text-sm text-muted-foreground">{REASON_LABEL}</dt>
        <dd className="m-0 whitespace-pre-line text-base [overflow-wrap:anywhere]">
          {props.reason}
        </dd>
      </TextPair>
    </dl>
  );
}
