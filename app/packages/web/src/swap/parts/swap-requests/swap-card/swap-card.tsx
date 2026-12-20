import { useState } from "react";
import { SWAP_ACTION_DECLINE, SWAP_ACTION_PROPOSE, type SwapSide } from "@pflanzendex/core";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import type { AnswerInput } from "../../../api/swaps-api";
import { MODE_TEXT, TYPE_TEXT } from "../../offer-form/health-text";
import { HandoverBox } from "../handover-box/handover-box";
import { ReasonForm } from "../reason-form/reason-form";
import { RequesterActions, type CounterEdit } from "../requester-actions/requester-actions";
import { CAUSE_TEXT, STATUS_TEXT, isWaiting, swapTitle } from "../swap-text";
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
function Facts({ s }: { s: SwapSide }) {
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

type Mode = "decline" | "propose" | "cancel" | null;

function OpenButtons(props: {
  title: string;
  busy: boolean;
  onAccept: () => void;
  onMode: (m: Mode) => void;
}) {
  const { title } = props;
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        type="button"
        className="flex-1"
        disabled={props.busy}
        aria-label={t("swap.acceptAria", { title })}
        onClick={props.onAccept}
      >
        {t("swap.accept")}
      </Button>
      <Button
        type="button"
        variant="plain"
        className="flex-1"
        aria-label={t("swap.declineAria", { title })}
        onClick={() => props.onMode("decline")}
      >
        {t("swap.decline")}
      </Button>
      <Button
        type="button"
        variant="plain"
        className="w-full sm:w-auto"
        aria-label={t("swap.proposeAria", { title })}
        onClick={() => props.onMode("propose")}
      >
        {t("swap.propose")}
      </Button>
    </div>
  );
}

/** The giver's actions on a request: accept, decline (reason optional), propose something else; cancel once accepted. */
function GiverActions(props: { s: SwapSide; busy: boolean; onAnswer: (a: AnswerInput) => void }) {
  const { s } = props;
  const [mode, setMode] = useState<Mode>(null);
  const title = swapTitle(s);
  const send = (input: AnswerInput) => {
    setMode(null);
    props.onAnswer(input);
  };
  if (mode === SWAP_ACTION_DECLINE)
    return (
      <ReasonForm
        label={t("swap.declineLabel")}
        submit={t("swap.declineSubmit")}
        required={false}
        busy={props.busy}
        onSend={(text) => send(text ? { action: "decline", reason: text } : { action: "decline" })}
        onCancel={() => setMode(null)}
      />
    );
  if (mode === SWAP_ACTION_PROPOSE)
    return (
      <ReasonForm
        label={t("swap.proposeLabel")}
        submit={t("swap.proposeSubmit")}
        required
        busy={props.busy}
        onSend={(text) => send({ action: "propose", proposal: text })}
        onCancel={() => setMode(null)}
      />
    );
  if (s.status === "accepted")
    return (
      <Button
        type="button"
        variant="plain"
        className="w-full sm:w-auto"
        disabled={props.busy}
        aria-label={t("swap.cancelAria", { title })}
        onClick={() => send({ action: "cancel" })}
      >
        {t("swap.cancel")}
      </Button>
    );
  if (s.status !== "requested") return null;
  return (
    <OpenButtons
      title={title}
      busy={props.busy}
      onAccept={() => send({ action: "accept" })}
      onMode={setMode}
    />
  );
}

/**
 * One swap as its owner sees it, as the body of its page (US-QS-32, issue 2050): the state in words, the facts and the actions that
 * are possible now. The page's heading names the plant, so the body does not repeat it. At most one button is filled (issue 2051):
 * the next step of the waiting request.
 */
export function SwapCard(props: {
  s: SwapSide;
  busy: boolean;
  /** The server asked for a marker of the new plant: the field of the handover shows (issue 2005). */
  markerNeeded?: boolean;
  /** The change of my counter-offer (US-SOZ-10, issue 2999); without it the request has no such action. */
  counter?: CounterEdit;
  onAnswer: (a: AnswerInput) => void;
  onHandover: (marker: string | null) => void;
}) {
  const { s } = props;
  const waiting = isWaiting(s);
  return (
    <div className="grid min-w-0 gap-2 break-words">
      <span className="flex">
        <Badge variant={waiting ? "default" : "outline"}>{STATUS_TEXT[s.status]}</Badge>
      </span>
      <Facts s={s} />
      {s.role === "recipient" && waiting && (
        <RequesterActions
          s={s}
          busy={props.busy}
          counter={props.counter}
          onWithdraw={() => props.onAnswer({ action: "withdraw" })}
        />
      )}
      <HandoverBox
        s={s}
        busy={props.busy}
        markerNeeded={props.markerNeeded ?? false}
        onConfirm={props.onHandover}
      />
      {s.role === "giver" && <GiverActions s={s} busy={props.busy} onAnswer={props.onAnswer} />}
    </div>
  );
}
