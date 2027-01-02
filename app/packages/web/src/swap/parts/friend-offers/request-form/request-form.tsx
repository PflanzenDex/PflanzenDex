import { useState } from "react";
import type { OfferMode } from "@pflanzendex/core";
import { OFFER_LIMITS, OFFER_MODE_SWAP } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { BUSY_LOOK } from "@/shared/lib/utils";
import { FormRoot } from "@/shared/ui/form";
import { keepFieldWhilePressed } from "@/shared/ui/form.keep-focus";
import { Select } from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useBufferedInput, type SaveTap } from "../../../../shared/data";
import type { RequestInput } from "../../../api/exchange-api";
import table from "../../../swap.de.json";

const t = texts(table);

function CounterFields(props: {
  choices: readonly { id: string; name: string }[];
  specimen: string;
  text: string;
  onSpecimen: (id: string) => void;
  onText: (text: string) => void;
}) {
  return (
    <>
      <label className="text-sm font-semibold">
        <Stack dense as="span">
          {t("request.counter")}
          <Select value={props.specimen} onChange={(e) => props.onSpecimen(e.target.value)}>
            <option value="">{t("request.open")}</option>
            {props.choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Stack>
      </label>
      <p className="text-sm text-muted-foreground">{t("request.choices")}</p>
      <label className="text-sm font-semibold">
        <Stack dense as="span">
          {t("request.text")}
          <Textarea
            value={props.text}
            rows={2}
            maxLength={OFFER_LIMITS.note.max}
            onChange={(e) => props.onText(e.target.value)}
          />
        </Stack>
      </label>
    </>
  );
}

/**
 * The chosen plant and the text of the form. Changed, they ask before "Abbrechen" (`leave`) or a way off the page drops
 * them (SG-FORM-06, issue 3511); once the request waits for the network they are entered and nothing asks (US-QS-10).
 */
function useCounterInput(initialText: string) {
  const [specimen, setSpecimen] = useState("");
  // The text the form opened with: a reload of the page must not make untouched input count as typed.
  const [initial] = useState(initialText);
  const [text, setText] = useState(initial);
  const sent = useBufferedInput(`${specimen}\n${text}`);
  const { leave } = useUnsavedInput(!sent.buffered && (specimen !== "" || text !== initial));
  return { specimen, setSpecimen, text, setText, leave, tap: sent.tap };
}

/**
 * The counter-offer choice of a request (US-SOZ-09) and of the change of an open request (US-SOZ-10, issue 2999): the same form
 * for both, the caller names it (`label`, `submit`) and may start it with the text of the stored counter-offer. For the mode
 * swap the requester may attach one own specimen that is shared with friends as the counter-offer and/or write what is
 * offered in return, or leave the return open; a gift has nothing to attach. The server decides again (P-03); a refusal is
 * shown by the parent and keeps the form (P-10). While a request goes out the button is `aria-disabled`, not `disabled`,
 * and a second press sends nothing: a disabled button drops the focus to the body (F-0094, issue 2464).
 */
export function RequestForm(props: {
  mode: OfferMode;
  /** The accessible name of the form. */
  label: string;
  /** The text of the send button. */
  submit: string;
  /** A line above the fields, for what the keeper must know before sending. */
  hint?: string;
  /** The text the field starts with (the stored counter-offer). */
  initialText?: string;
  choices: readonly { id: string; name: string }[];
  busy: boolean;
  /** `tap` goes to the write: offline the input is entered once it waits in the buffer (US-QS-10). */
  onSend: (input: RequestInput, tap: SaveTap) => void;
  onCancel: () => void;
}) {
  const { specimen, setSpecimen, text, setText, leave, tap } = useCounterInput(
    props.initialText ?? "",
  );
  const swap = props.mode === OFFER_MODE_SWAP;
  const send = () => {
    if (props.busy) return;
    const input: RequestInput = {};
    if (swap && specimen) input.counterSpecimenId = specimen;
    if (swap && text.trim()) input.counterText = text.trim();
    props.onSend(input, tap());
  };
  return (
    <FormRoot aria-label={props.label} onSubmit={send}>
      <Stack dense>
        {props.hint && <p className="text-sm text-muted-foreground">{props.hint}</p>}
        {swap && (
          <CounterFields
            choices={props.choices}
            specimen={specimen}
            text={text}
            onSpecimen={setSpecimen}
            onText={setText}
          />
        )}
        <ControlRow>
          <Button
            type="submit"
            size="touch"
            aria-disabled={props.busy || undefined}
            className={BUSY_LOOK}
          >
            {props.submit}
          </Button>
          <Button
            type="button"
            size="touch"
            variant="plain"
            onMouseDown={keepFieldWhilePressed}
            onClick={() => leave(props.onCancel)}
          >
            {t("request.cancel")}
          </Button>
        </ControlRow>
      </Stack>
    </FormRoot>
  );
}
