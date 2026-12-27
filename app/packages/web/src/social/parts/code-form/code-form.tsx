import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useRef, useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/shared/ui/button";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { BUSY_LOOK } from "@/shared/lib/utils";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { TextField } from "@/shared/ui/input";
import { useUnsavedInput } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { forgetFriendCode, setFriendCodeFieldUsed } from "@/shared/platform/browser/friend-link";
import {
  isKeyConflict,
  useBufferedInput,
  type ApiError,
  type OnBuffered,
} from "../../../shared/data";
import table from "../../social.de.json";

const tx = texts(table);

const schema = z.object({ code: z.string().trim().min(1, tx("code.required")) });
type Fields = z.infer<typeof schema>;

/**
 * The field of the code and what it tells the form (US-SOZ-01 IL-6, IL-8): a link that arrives while the form is open fills
 * the field; the person who clears the field takes the kept code away with it. Only typing counts as clearing, not a reset.
 * Returns whether the field holds input of the person (US-QS-32): a code the app filled in is none.
 */
function useCodeField(form: UseFormReturn<Fields>, kept: string | null): boolean {
  const { setValue, getValues, watch } = form;
  const typed = watch("code");
  const [filled, setFilled] = useState(kept ?? "");
  // The store learns whether the field holds text, so a later link never overwrites it (IL-6).
  useEffect(() => {
    setFriendCodeFieldUsed(typed.trim() !== "");
  }, [typed]);
  useEffect(() => () => setFriendCodeFieldUsed(false), []);
  useEffect(() => {
    if (kept === null || getValues("code").trim() !== "") return;
    setValue("code", kept);
    setFilled(kept);
  }, [kept, getValues, setValue]);
  useEffect(() => {
    const subscription = watch((values, info) => {
      if (info.type !== "change" || (values.code ?? "").trim() !== "") return;
      forgetFriendCode();
      setFilled("");
    });
    return () => subscription.unsubscribe();
  }, [watch]);
  return typed.trim() !== "" && typed.trim() !== filled.trim();
}

/** The person's own code asks before a close drops it (US-QS-32), until it waits for the network (US-QS-10). */
function useCodeGuard(form: UseFormReturn<Fields>, kept: string | null): OnBuffered {
  const own = useCodeField(form, kept);
  const sent = useBufferedInput(form.watch("code").trim());
  useUnsavedInput(own && !sent.buffered);
  return sent.onBuffered;
}

/**
 * What became of a send (US-SOZ-01 IL-8): `sent`; `refused`, the server judged the code (unknown, used, expired, own, already
 * linked, malformed); `failed`, no judgement of the code (no connection, no sign-in, a server error, the limit on redeeming).
 * Only a judged code is forgotten: after a failure the person tries again with the link they brought.
 */
export type SendOutcome = "sent" | "refused" | "failed";

/** A key conflict names no field: an alert above the field that takes the focus, with its one control (US-QS-03, P-10). */
function ConflictNote(props: { refusal: ApiError; onDismiss: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), [props.refusal]);
  return (
    <Banner variant="error" tabIndex={-1} ref={ref} onDismiss={props.onDismiss}>
      {refusalText(props.refusal)}
    </Banner>
  );
}

/** The one button of the form; why it is `aria-disabled` while it sends is in the comment of `CodeForm`. */
function SendButton(props: { pending: boolean }) {
  return (
    <div>
      <Button
        type="submit"
        size="touch"
        aria-disabled={props.pending || undefined}
        className={BUSY_LOOK}
      >
        {props.pending ? tx("code.sending") : tx("code.send")}
      </Button>
    </div>
  );
}

/**
 * "Code eingeben", the second tab of the layer "Freund hinzufügen" (US-SOZ-01, US-QS-20): sends a friendship request with the code someone passed on. A refused code (unknown,
 * used, expired, own, already linked) stays visible at the field with its German text and the focus returns to it (P-10).
 * `onSend` resolves with what became of the send (`SendOutcome`); a sent request closes the layer, so the form shows no result
 * of its own (US-SOZ-02 SR-7). While the request goes out the button is `aria-disabled`, not
 * `disabled`, and a second press sends nothing: a disabled button that holds the focus drops it to the body (F-0094,
 * issue 2464, SG-BASE-01), so the focus stays on the button. A key conflict (US-QS-03) names no field: it is an alert above
 * the field with its one control, "Hinweis schließen" (`onDismiss`), which frees the key of the request.
 */
export function CodeForm(props: {
  /** The code of an opened invitation link, kept for this session (US-SOZ-01 IL-6): it fills the field, nothing is sent. */
  kept: string | null;
  running: boolean;
  refusal: ApiError | null;
  onDismiss: () => void;
  onSend: (code: string, waits: OnBuffered) => Promise<SendOutcome>;
}) {
  const { kept, refusal } = props;
  const form = useFieldForm<Fields>({
    resolver: zodResolver(schema),
    defaultValues: { code: kept ?? "" },
  });
  const { setError } = form;
  const conflict = refusal !== null && isKeyConflict(refusal);
  const onBuffered = useCodeGuard(form, kept);
  useEffect(() => {
    if (refusal && !conflict)
      setError("code", { type: "server", message: refusalText(refusal) }, { shouldFocus: true });
  }, [refusal, conflict, setError]);
  const pending = props.running || form.formState.isSubmitting;
  const submit = form.handleSubmit(async ({ code }) => {
    if (pending) return;
    const outcome = await props.onSend(code, onBuffered);
    // Sent or refused for good: the kept code goes; after a refusal the field keeps what was typed for another try (IL-8).
    if (outcome !== "failed") forgetFriendCode();
    if (outcome === "sent") {
      form.reset({ code: "" });
      // A request that waited is delivered: the same code typed again is new input (US-QS-32).
      onBuffered(false);
    }
  });
  return (
    <section aria-label={tx("code.section")} className="min-w-0">
      <Stack>
        <p className="text-muted-foreground">{tx("code.hint")}</p>
        <Form {...form}>
          <FormRoot onSubmit={submit}>
            <Stack>
              {refusal && conflict && (
                <ConflictNote refusal={refusal} onDismiss={props.onDismiss} />
              )}
              <TextField
                control={form.control}
                name="code"
                label={tx("code.field")}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
              />
              <SendButton pending={pending} />
            </Stack>
          </FormRoot>
        </Form>
      </Stack>
    </section>
  );
}
