import { useRef, useState } from "react";
import { OFFER_MODE_SWAP, type SwapSide } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { keepFieldWhilePressed } from "@/shared/ui/form.keep-focus";
import { useReturnFocus } from "@/shared/feedback/undo-row/use-undo";
import { useLayerLeave } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { Response, SaveTap } from "../../../../shared/data";
import {
  COUNTER_CHOICES_KEY,
  type CounterChoice,
  type RequestInput,
} from "../../../api/exchange-api";
import { RequestForm } from "../../friend-offers/request-form/request-form";
import { swapTitle } from "../swap-text";
import table from "../../../swap.de.json";
import { CounterSkeleton } from "./requester-actions.skeleton";

const t = texts(table);

/** What the change of the counter-offer needs from the page: my shareable plants and the write (US-SOZ-10, issue 2999). */
export interface CounterEdit {
  token: () => Promise<string | undefined>;
  load: (token: string) => Promise<Response<readonly CounterChoice[]>>;
  /** Sends the whole counter-offer; `true` once it is written, and the choice then closes. */
  onSend: (input: RequestInput, tap: SaveTap) => Promise<boolean>;
}

/**
 * The counter-offer choice of the request form, for my open request: my plants shared with friends and the free text, filled
 * with the stored text. It loads when the keeper opens it and never keeps the list (it fills a form).
 */
function CounterChange(props: {
  s: SwapSide;
  counter: CounterEdit;
  busy: boolean;
  onClose: () => void;
}) {
  const { s, counter } = props;
  return (
    <LoadFrame
      queryKey={COUNTER_CHOICES_KEY}
      token={counter.token}
      load={counter.load}
      fresh
      loadingText={t("counter.loading")}
      loadingFallback={<CounterSkeleton label={t("counter.loading")} />}
    >
      {(choices: readonly CounterChoice[]) => (
        <RequestForm
          mode={s.mode}
          label={t("counter.label", { title: swapTitle(s) })}
          submit={t("counter.submit")}
          hint={t("counter.hint")}
          // The giver's proposal replaced the text of the requester: it is not the requester's own text.
          initialText={s.proposal ? "" : (s.counterText ?? "")}
          choices={choices}
          busy={props.busy}
          onSend={(input, tap) =>
            // A late delivery closes the choice only while it still shows what was sent (US-QS-32).
            void counter.onSend(input, tap).then((done) => done && tap.stays() && props.onClose())
          }
          onCancel={props.onClose}
        />
      )}
    </LoadFrame>
  );
}

/**
 * The actions of the requester on its waiting request (US-SOZ-10): "Gegenangebot ändern" while the request is open (state
 * `requested`, mode swap, never a gift) and "Anfrage zurückziehen". The change opens in place below its button, which stays
 * where the keyboard is (`aria-expanded`); closing it returns the focus to that button. The server decides again (P-03): a
 * request that closed in the meantime is refused by its code and the form stays (P-10).
 */
export function RequesterActions(props: {
  s: SwapSide;
  busy: boolean;
  counter: CounterEdit | undefined;
  onWithdraw: () => void;
}) {
  const { s, counter } = props;
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  useReturnFocus(open, opener);
  // Closing the choice by its button drops what was typed there too, so it asks first (SG-FORM-06, issue 3511).
  const leave = useLayerLeave();
  const toggle = () => {
    if (props.busy) return;
    if (open) leave(() => setOpen(false));
    else setOpen(true);
  };
  const title = swapTitle(s);
  const change = counter !== undefined && s.status === "requested" && s.mode === OFFER_MODE_SWAP;
  const editing = change && open;
  return (
    <Stack dense>
      <ControlRow>
        {change && (
          <Button
            ref={opener}
            type="button"
            variant="tinted"
            className="w-full sm:w-auto"
            aria-expanded={open}
            aria-disabled={props.busy || undefined}
            aria-label={t("swap.counterChangeAria", { title })}
            onMouseDown={keepFieldWhilePressed}
            onClick={toggle}
          >
            {t("swap.counterChange")}
          </Button>
        )}
        {!editing && (
          <Button
            type="button"
            variant="plain"
            className="w-full sm:w-auto"
            disabled={props.busy}
            aria-label={t("swap.withdrawAria", { title })}
            onClick={props.onWithdraw}
          >
            {t("swap.withdraw")}
          </Button>
        )}
      </ControlRow>
      {editing && (
        <CounterChange s={s} counter={counter} busy={props.busy} onClose={() => setOpen(false)} />
      )}
    </Stack>
  );
}
