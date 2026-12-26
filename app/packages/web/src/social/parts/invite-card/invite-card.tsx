import type { CreatedFriendCode } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { refusalText } from "@/shared/lib/error-text";
import { BUSY_LOOK } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { ApiError } from "../../../shared/data";
import table from "../../social.de.json";
import { InviteLink } from "../invite-link/invite-link";

const tx = texts(table);

/** Calendar date of an instant in the viewer's time zone (NFR-08), e.g. 13.10.2026. */
export const dateText = (iso: string): string =>
  new Date(iso).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

/**
 * "Einladen", the first tab of the layer "Freund hinzufügen" (US-SOZ-01 IL-1, US-QS-20): "Link erstellen" creates a single-use
 * code and shows its link and the code, to pass on outside the app. There is no user search, friends find each other only this
 * way (FR-SOZ-08). The link and the code show exactly once (only the hash exists). A refused creation shows under the button
 * with the German text of its code, never as a toast (US-QS-32, P-10); a key conflict carries "Hinweis schließen", which frees
 * its key. Once a link exists the button is tinted: the link's own action is the one filled button of the layer (SG-BTN-01),
 * and a new press makes a new code and a new link. Offline the button is inactive with its reason (US-QS-30, SG-BTN-05).
 */
export function InviteCard(props: {
  created: CreatedFriendCode | null;
  running: boolean;
  error?: ApiError | null;
  onCreate: () => void;
}) {
  const { created } = props;
  return (
    <section aria-label={tx("invite.section")} className="min-w-0">
      <Stack>
        <p className="text-muted-foreground">{tx("invite.hint")}</p>
        <Stack dense align="start">
          <Button
            type="button"
            size="touch"
            variant={created ? "tinted" : "default"}
            aria-disabled={props.running || undefined}
            className={BUSY_LOOK}
            needsNetwork
            onClick={() => {
              // Not `disabled`: a disabled button that holds the focus drops it to the body (F-0094, SG-BASE-01).
              if (!props.running) props.onCreate();
            }}
          >
            {props.running ? tx("invite.creating") : tx("invite.create")}
          </Button>
        </Stack>
        {props.error && (
          <Banner variant="error" onDismiss={props.error.dismiss}>
            {refusalText(props.error)}
          </Banner>
        )}
        {created && <InviteLink key={created.id} created={created} />}
      </Stack>
    </section>
  );
}
