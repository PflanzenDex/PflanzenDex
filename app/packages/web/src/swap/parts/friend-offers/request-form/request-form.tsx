import { useState } from "react";
import type { ExchangeOffer } from "@pflanzendex/core";
import { OFFER_LIMITS, OFFER_MODE_SWAP } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { BUSY_LOOK } from "@/shared/lib/utils";
import { FormRoot } from "@/shared/ui/form";
import { Select } from "@/shared/ui/select";
import { Textarea } from "@/shared/ui/textarea";
import { texts } from "@/shared/lib/text-rules/texts";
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
      <label className="grid gap-1 text-sm font-semibold">
        {t("request.counter")}
        <Select value={props.specimen} onChange={(e) => props.onSpecimen(e.target.value)}>
          <option value="">{t("request.open")}</option>
          {props.choices.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </label>
      <p className="text-sm text-muted-foreground">{t("request.choices")}</p>
      <label className="grid gap-1 text-sm font-semibold">
        {t("request.text")}
        <Textarea
          value={props.text}
          rows={2}
          maxLength={OFFER_LIMITS.note.max}
          onChange={(e) => props.onText(e.target.value)}
        />
      </label>
    </>
  );
}

/**
 * The request of one offer (US-SOZ-09). For the mode swap the requester may attach one own specimen that is shared with
 * friends as the counter-offer and/or write what is offered in return, or leave the return open; a gift has nothing to
 * attach. The server decides again (P-03); a refusal is shown by the parent and keeps the form (P-10). While a request goes
 * out the button is `aria-disabled`, not `disabled`, and a second press sends nothing: a disabled button drops the focus to
 * the body (F-0094, issue 2464).
 */
export function RequestForm(props: {
  offer: ExchangeOffer;
  title: string;
  choices: readonly { id: string; name: string }[];
  busy: boolean;
  onSend: (input: RequestInput) => void;
  onCancel: () => void;
}) {
  const { offer } = props;
  const [specimen, setSpecimen] = useState("");
  const [text, setText] = useState("");
  const swap = offer.mode === OFFER_MODE_SWAP;
  const send = () => {
    if (props.busy) return;
    const input: RequestInput = {};
    if (swap && specimen) input.counterSpecimenId = specimen;
    if (swap && text.trim()) input.counterText = text.trim();
    props.onSend(input);
  };
  return (
    <FormRoot
      aria-label={t("request.label", { title: props.title })}
      className="grid gap-2"
      onSubmit={send}
    >
      {swap && (
        <CounterFields
          choices={props.choices}
          specimen={specimen}
          text={text}
          onSpecimen={setSpecimen}
          onText={setText}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          size="touch"
          aria-disabled={props.busy || undefined}
          className={BUSY_LOOK}
        >
          {t("request.send")}
        </Button>
        <Button type="button" size="touch" variant="plain" onClick={props.onCancel}>
          {t("request.cancel")}
        </Button>
      </div>
    </FormRoot>
  );
}
