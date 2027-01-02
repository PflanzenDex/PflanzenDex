import { useRef, useState, type Ref } from "react";
import { SWAP_ACTION_DECLINE, SWAP_ACTION_PROPOSE, type SwapSide } from "@pflanzendex/core";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button.with-write";
import { useReturnFocus } from "@/shared/feedback/undo-row/use-undo";
import { texts } from "@/shared/lib/text-rules/texts";
import { ScientificLine } from "@/shared/species-name/species-name";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { OnBuffered } from "../../../../shared/data";
import type { AnswerInput } from "../../../api/swaps-api";
import { HandoverBox } from "../handover-box/handover-box";
import { ReasonForm } from "../reason-form/reason-form";
import { RequesterActions, type CounterEdit } from "../requester-actions/requester-actions";
import { STATUS_TEXT, isWaiting, swapTitle } from "../swap-text";
import { Facts } from "./swap-card.facts";
import table from "../../../swap.de.json";

const t = texts(table);

type Mode = "decline" | "propose" | "cancel" | null;

function OpenButtons(props: {
  title: string;
  busy: boolean;
  onAccept: () => void;
  onMode: (m: Mode) => void;
  declineButton: Ref<HTMLButtonElement>;
  proposeButton: Ref<HTMLButtonElement>;
}) {
  const { title } = props;
  return (
    <ControlRow>
      <Button
        type="button"
        className="flex-1"
        writing={props.busy}
        aria-label={t("swap.acceptAria", { title })}
        onClick={props.onAccept}
      >
        {t("swap.accept")}
      </Button>
      <Button
        ref={props.declineButton}
        type="button"
        variant="plain"
        className="flex-1"
        aria-label={t("swap.declineAria", { title })}
        onClick={() => props.onMode("decline")}
      >
        {t("swap.decline")}
      </Button>
      <Button
        ref={props.proposeButton}
        type="button"
        variant="plain"
        className="w-full sm:w-auto"
        aria-label={t("swap.proposeAria", { title })}
        onClick={() => props.onMode("propose")}
      >
        {t("swap.propose")}
      </Button>
    </ControlRow>
  );
}

/** The reason of a decline (optional) or the proposal of something else (required), as its answer (US-SOZ-10). */
function AnswerForm(props: {
  decline: boolean;
  busy: boolean;
  onSend: (input: AnswerInput) => void;
  onCancel: () => void;
}) {
  const { decline } = props;
  return (
    <ReasonForm
      label={t(decline ? "swap.declineLabel" : "swap.proposeLabel")}
      submit={t(decline ? "swap.declineSubmit" : "swap.proposeSubmit")}
      required={!decline}
      busy={props.busy}
      onSend={(text) => {
        if (!decline) props.onSend({ action: "propose", proposal: text });
        else props.onSend(text ? { action: "decline", reason: text } : { action: "decline" });
      }}
      onCancel={props.onCancel}
    />
  );
}

/** The giver's actions on a request: accept, decline (reason optional), propose something else; cancel once accepted. */
function GiverActions(props: { s: SwapSide; busy: boolean; onAnswer: (a: AnswerInput) => void }) {
  const { s } = props;
  const [mode, setMode] = useState<Mode>(null);
  // A closed form gives the focus back to the button that opened it (WCAG 2.4.3).
  const declineButton = useRef<HTMLButtonElement>(null);
  const proposeButton = useRef<HTMLButtonElement>(null);
  useReturnFocus(mode === SWAP_ACTION_DECLINE, declineButton);
  useReturnFocus(mode === SWAP_ACTION_PROPOSE, proposeButton);
  const title = swapTitle(s);
  const send = (input: AnswerInput) => {
    setMode(null);
    props.onAnswer(input);
  };
  if (mode === SWAP_ACTION_DECLINE || mode === SWAP_ACTION_PROPOSE)
    return (
      <AnswerForm
        key={mode}
        decline={mode === SWAP_ACTION_DECLINE}
        busy={props.busy}
        onSend={send}
        onCancel={() => setMode(null)}
      />
    );
  if (s.status === "accepted")
    return (
      <Button
        type="button"
        variant="plain"
        className="w-full sm:w-auto"
        writing={props.busy}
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
      declineButton={declineButton}
      proposeButton={proposeButton}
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
  onHandover: (marker: string | null, onBuffered: OnBuffered) => void;
}) {
  const { s } = props;
  const waiting = isWaiting(s);
  return (
    <div className="min-w-0 break-words">
      <Stack dense>
        <span className="flex">
          <Badge variant={waiting ? "default" : "outline"}>{STATUS_TEXT[s.status]}</Badge>
        </span>
        <ScientificLine scientific={s.speciesLatin} german={s.speciesGerman} />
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
      </Stack>
    </div>
  );
}
