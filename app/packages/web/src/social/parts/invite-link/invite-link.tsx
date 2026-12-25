import { useRef, useState, type RefObject } from "react";
import type { CreatedFriendCode } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { useSay } from "@/shared/platform/announcer/use-say";
import { copyText, hasShareSheet, share } from "@/shared/platform/browser/clipboard";
import { friendLinkFor } from "@/shared/platform/browser/friend-link.link";
import table from "../../social.de.json";
import { validUntil, validUntilLong } from "./invite-dates";

const tx = texts(table);

/** What the last action said: nothing, a copy that worked, or a failure of the share sheet or of the copy (P-10). */
type Notice = "none" | "copied" | "shareFailed" | "copyFailed";

/**
 * What "Link teilen" and "Link kopieren" do and what they say (US-SOZ-01 IL-3 to IL-5). A sheet the keeper closes is no
 * error and changes nothing (AbortError, IL-4); another failure of the sheet says so and the copy is offered; a copy that
 * worked is said to the live region and reads "Link kopiert" in place, no toast (SG-FEED-01); a copy that failed selects
 * the link, so it can be copied by hand (P-10).
 */
function useLinkActions(
  created: CreatedFriendCode,
  link: string,
  field: RefObject<HTMLInputElement | null>,
) {
  const say = useSay();
  const [notice, setNotice] = useState<Notice>("none");
  const copy = async () => {
    if (await copyText(link)) {
      setNotice("copied");
      say(tx("invite.copiedSay"));
      return;
    }
    setNotice("copyFailed");
    field.current?.focus();
    field.current?.select();
  };
  const shareLink = async () => {
    setNotice("none");
    const outcome = await share({
      title: tx("invite.shareTitle"),
      text: tx("invite.shareText", { date: validUntilLong(created.expiresAt) }),
      url: link,
    });
    if (outcome === "failed" || outcome === "unsupported") setNotice("shareFailed");
  };
  return { notice, copy, shareLink };
}

/**
 * The link of a created invitation with its code (US-SOZ-01 IL-1 to IL-5): the link is a read-only field, so the keeper can
 * select it and copy it by hand when the copy fails (IL-5). "Link teilen" opens the share sheet of the device with the link,
 * a title and one short text. Where the device has no share sheet "Link kopieren" is the one filled action (IL-5). A failure
 * shows as an alert at the link (DS-69). The link, the code and the date stay in the layer whatever happens (P-10).
 */
export function InviteLink(props: { created: CreatedFriendCode }) {
  const { created } = props;
  const field = useRef<HTMLInputElement>(null);
  const link = friendLinkFor(window.location.origin, created.code);
  const { notice, copy, shareLink } = useLinkActions(created, link, field);
  const canShare = hasShareSheet();

  return (
    <div className="min-w-0 rounded-lg border-2 border-primary px-3 py-3">
      <Stack>
        <Input
          ref={field}
          readOnly
          aria-label={tx("invite.linkLabel")}
          value={link}
          onFocus={(event) => event.currentTarget.select()}
          className="font-mono text-sm"
        />
        <p>
          <code
            aria-label={tx("invite.codeLabel")}
            className="select-all text-xl tracking-widest [overflow-wrap:anywhere]"
          >
            {created.code}
          </code>
        </p>
        <ControlRow>
          {canShare && (
            <Button type="button" size="touch" onClick={() => void shareLink()}>
              {tx("invite.share")}
            </Button>
          )}
          <Button
            type="button"
            size="touch"
            variant={canShare ? "tinted" : "default"}
            onClick={() => void copy()}
          >
            {notice === "copied" ? tx("invite.copied") : tx("invite.copy")}
          </Button>
        </ControlRow>
        {notice === "shareFailed" && <Banner variant="error">{tx("invite.shareFailed")}</Banner>}
        {notice === "copyFailed" && <Banner variant="error">{tx("invite.copyFailed")}</Banner>}
        <p>{tx("invite.valid", { date: validUntil(created.expiresAt) })}</p>
        <p>{tx("invite.nowOnly")}</p>
      </Stack>
    </div>
  );
}
