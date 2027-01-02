import { zodResolver } from "@hookform/resolvers/zod";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { useRef, useState } from "react";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { Button } from "@/shared/ui/button.with-write";
import { Form, FormRoot, useFieldForm } from "@/shared/ui/form";
import { keepFieldWhilePressed } from "@/shared/ui/form.keep-focus";
import { SIGN_IN, type ApiError } from "../../shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { useKeptFriendCode } from "@/shared/platform/browser/use-kept-friend-code";
import table from "../views/views.de.json";
import { redeemInvitation } from "../api/access-api";
import { useServerRefusal } from "@/shared/ui/form.server-refusal";
import { TextField } from "@/shared/ui/input";
import { invitationCodeSchema, type InvitationCodeFields } from "../schemas";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";

type Token = () => Promise<string | undefined>;

const t = texts(table);

/** A refusal of the server always belongs to the one field of this form. */
const codeField = () => ["code" as const];

/**
 * The state of the form: one request at a time (a double tap sends one), an empty field is refused before sending, a
 * refusal of the server stays visible at the field and the focus returns to it (P-10).
 */
function useRedeem(api: string, token: Token, onRegistered: () => void) {
  const form = useFieldForm<InvitationCodeFields>({
    resolver: zodResolver(invitationCodeSchema),
    defaultValues: { code: "" },
  });
  const [error, setError] = useState<ApiError | null>(null);
  const busy = useRef(false);
  useServerRefusal(error, form.setError, codeField);
  const submit = form.handleSubmit(async ({ code }) => {
    if (busy.current) return;
    busy.current = true;
    const t = await token();
    const r = t ? await redeemInvitation(api, t, code) : { ok: false as const, error: SIGN_IN };
    busy.current = false;
    if (r.ok) onRegistered();
    else setError(r.error);
  });
  return { form, submit, pending: form.formState.isSubmitting };
}

/**
 * Shown to a signed-in person without account while registration needs an invitation code (US-ACC-05). A wrong, used
 * or expired code gets the same answer from the server, so the page cannot tell them apart either.
 */
export function InvitationPage(props: {
  api: string;
  token: Token;
  onRegistered: () => void;
  onSignOut: () => void;
  /** The error of a failed "Abmelden" (US-ACC-01): the page stays, so the button can be pressed again. */
  error?: string;
}) {
  const { form, submit, pending } = useRedeem(props.api, props.token, props.onRegistered);
  // A friend link waits for the account: registering with a code comes first (US-SOZ-01 IL-7, US-ACC-05).
  const linkKept = useKeptFriendCode() !== null;
  return (
    <section
      aria-labelledby="invitation-title"
      className="w-full max-w-md min-w-0 rounded-2xl border border-border bg-card p-6"
    >
      <Stack>
        <h1 id="invitation-title" className="text-xl font-semibold">
          {t("invitation.heading")}
        </h1>
        <p className="text-muted-foreground">{t("invitation.intro")}</p>
        <p className="text-sm text-muted-foreground">{t("invitation.noCode")}</p>
        {linkKept && (
          <p role="status" className="rounded-lg border border-border p-3">
            {t("invitation.friendLink")}
          </p>
        )}
        <Form {...form}>
          <FormRoot onSubmit={submit}>
            <Stack>
              <TextField
                control={form.control}
                name="code"
                label={t("invitation.codeLabel")}
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
              />
              <InvitationButtons pending={pending} onSignOut={props.onSignOut} />
              {props.error && <Banner variant="error">{props.error}</Banner>}
            </Stack>
          </FormRoot>
        </Form>
      </Stack>
    </section>
  );
}

/**
 * The row of the form: "Registrieren" needs the network (US-QS-30, the code is redeemed at once); "Abmelden" does not
 * write to the server and stays active.
 */
function InvitationButtons(props: { pending: boolean; onSignOut: () => void }) {
  return (
    <NetworkSlot>
      <ControlRow stack>
        <Button
          type="submit"
          size="touch"
          writing={props.pending}
          className="sm:flex-1"
          needsNetwork
        >
          {t("invitation.register")}
        </Button>
        <Button
          type="button"
          variant="plain"
          size="touch"
          onMouseDown={keepFieldWhilePressed}
          onClick={props.onSignOut}
          className="sm:flex-1"
        >
          {t("invitation.signOut")}
        </Button>
      </ControlRow>
    </NetworkSlot>
  );
}
