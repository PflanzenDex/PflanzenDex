import { useCallback, useState } from "react";
import {
  createKey,
  entityKey,
  useBufferedInput,
  useInvalidate,
  useRequest,
  useWriteAction,
} from "../../../shared/data";
import { createOffer, loadPreview, shareSpecimen } from "../../api/offers-api";
import { texts } from "@/shared/lib/text-rules/texts";
import type { OfferFieldValues } from "./offer-fields/offer-fields";
import table from "../../swap.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;
const EMPTY: OfferFieldValues = {
  specimenId: "",
  type: "cutting",
  mode: "swap",
  wish: "",
  note: "",
};

/** The request body of an offer: the optional texts only when filled, the confirmation only when given. */
function offerBody(fields: OfferFieldValues, confirm: boolean) {
  const { wish, note, ...rest } = fields;
  return {
    ...rest,
    ...(wish.trim() ? { wish: wish.trim() } : {}),
    ...(note.trim() ? { note: note.trim() } : {}),
    ...(confirm ? { confirmTreatment: true } : {}),
  };
}

/** What the keeper chose in the form; another specimen starts its confirmation and its success afresh. */
function useChoices() {
  const [fields, setFields] = useState<OfferFieldValues>(EMPTY);
  const [confirm, setConfirm] = useState(false);
  // This form has made its offer and leaves with its layer: the reloaded preview then names that offer as an open one,
  // which is its own success and no reason to say so (issue 1696, US-QS-32).
  const [done, setDone] = useState(false);
  const choose = (next: OfferFieldValues) => {
    if (next.specimenId !== fields.specimenId) {
      setConfirm(false);
      setDone(false);
    }
    setFields(next);
  };
  // Chosen or typed and not yet sent (US-QS-32): compared with the start values, not "was touched".
  const dirty =
    !done && (Object.keys(EMPTY) as (keyof OfferFieldValues)[]).some((k) => fields[k] !== EMPTY[k]);
  return { fields, setFields: choose, confirm, setConfirm, done, setDone, dirty };
}

/** What friends will learn about the chosen specimen (US-SOZ-08); nothing is read before one is chosen. */
function useOfferPreview(api: string, token: Token, specimenId: string) {
  const load = useCallback((t: string) => loadPreview(api, t, specimenId), [api, specimenId]);
  return useRequest({
    queryKey: ["swap", "preview", specimenId],
    token,
    load,
    enabled: specimenId !== "",
  });
}

/** The state of the dialog: the fields, the preview of the chosen specimen and the writes (create, share). */
export function useOfferForm(
  api: string,
  token: Token,
  onChanged: () => void,
  onCreated?: (message: string, stays: boolean) => void,
) {
  const { fields, setFields, confirm, setConfirm, done, setDone, dirty } = useChoices();
  const refreshPreview = useInvalidate(["swap", "preview"]);
  const after = useCallback(() => {
    refreshPreview();
    onChanged();
  }, [refreshPreview, onChanged]);
  const write = useWriteAction(token, after);
  // An offer that waits for the network is entered: closing asks for it no more (US-QS-10, US-QS-32).
  const sent = useBufferedInput(JSON.stringify(fields));
  const preview = useOfferPreview(api, token, fields.specimenId);
  const p = preview.value;
  const ready =
    !done && p !== undefined && p.shared && !p.offered && (!p.health.treatmentOpen || confirm);
  const submit = async () => {
    let created = false;
    const body = offerBody(fields, confirm);
    const tap = sent.tap();
    const send: Parameters<typeof write.run>[0] = async (t, opts) => {
      const r = await createOffer(api, t, body, opts);
      created = r.ok;
      setDone(r.ok && tap.stays());
      return r;
    };
    // A create: the operation only, the offer's fields are the body (US-QS-03).
    await write.run(send, t("offerForm.created"), createKey("offer", "create"), tap.onBuffered);
    if (tap.stays()) setConfirm(false);
    // A form in a layer ends on success: the host closes the layer and says the result (issue 1696, D10, US-QS-32).
    if (created) onCreated?.(t("offerForm.created"), tap.stays());
  };
  const share = () =>
    void write.run(
      (t, opts) => shareSpecimen(api, t, fields.specimenId, opts),
      t("offerForm.shared"),
      entityKey("specimen", fields.specimenId, "share"),
    );
  return {
    dirty: dirty && !sent.buffered,
    fields,
    setFields,
    confirm,
    setConfirm,
    write,
    preview,
    p: done && p ? { ...p, offered: false } : p,
    ready,
    submit,
    share,
  };
}
