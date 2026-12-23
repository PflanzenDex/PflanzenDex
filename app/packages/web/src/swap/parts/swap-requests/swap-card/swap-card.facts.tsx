import type { SwapSide } from "@pflanzendex/core";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { MODE_TEXT, TYPE_TEXT } from "../../offer-form/health-text";
import { CAUSE_TEXT } from "../swap-text";
import table from "../../../swap.de.json";

const t = texts(table);

/** The counter-offer or proposal lines of a card and, for the giver, when the requester last changed the counter-offer (US-SOZ-10). */
function CounterLines({ s, who }: { s: SwapSide; who: string }) {
  const proposalToMe = s.proposal && s.role === "recipient";
  return (
    <>
      {proposalToMe && s.counterText && (
        <span className="text-sm">{t("swap.proposalFrom", { who, text: s.counterText })}</span>
      )}
      {!proposalToMe && s.counterName && (
        <span className="text-sm">{t("swap.counterOffer", { name: s.counterName })}</span>
      )}
      {!proposalToMe && s.counterText && (
        <span className="text-sm">
          {t(s.proposal ? "swap.yourProposal" : "swap.offerText", { text: s.counterText })}
        </span>
      )}
      {s.role === "giver" && s.counterChangedOn && !s.proposal && (
        <span className="text-sm text-muted-foreground">
          {t("swap.counterChanged", { date: dateText(s.counterChangedOn) })}
        </span>
      )}
    </>
  );
}

/** What the card says about the state: the reason of a decline, the cause of an automatic end, the giver's proposal. */
export function Facts({ s }: { s: SwapSide }) {
  const who = s.otherName ?? t("swap.someone");
  return (
    <>
      <span className="text-sm">
        {metaParts(`${who} · ${TYPE_TEXT[s.type]} · ${MODE_TEXT[s.mode]}`)}
      </span>
      <CounterLines s={s} who={who} />
      {s.cause && <span className="text-sm text-muted-foreground">{CAUSE_TEXT[s.cause]}.</span>}
      {s.reason && (
        <span className="text-sm text-muted-foreground">
          {t("swap.reason", { reason: s.reason })}
        </span>
      )}
    </>
  );
}
