import { useEffect, useRef, useState } from "react";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { useNavigate } from "react-router";
import { Menu } from "@/shared/patterns/display/panels/menu/menu";
import { ConfirmAlert } from "@/shared/patterns/responsive/confirm-alert/confirm-alert";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { isOnline } from "@/shared/platform/browser/network";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import {
  entityKey,
  useInvalidate,
  useQueryClient,
  useWriteAction,
  type ApiError,
} from "../../../../../shared/data";
import { endFriendship } from "../../../../api/friends-api";
import { FRIENDS_KEY } from "../../../friends-subpage/friends-subpage";
import table from "../../../../social.de.json";
import { useEndLine } from "./friend-end.line";

const tx = texts(table);

/**
 * "Mehr" in the top bar of a friend's collection (US-QS-32): the rarer actions of a friend, here the end of the friendship
 * as a red action. Choosing it opens the alert, which asks first (P-10, SG-SHEET-05) and names the open swaps the end cancels
 * (F-0261); the menu itself ends nothing. The alert returns the focus to the "Mehr" trigger, because the menu item unmounts
 * when the menu closes (WCAG 2.4.3).
 */
export function FriendEnd(props: {
  api: string;
  token: () => Promise<string | undefined>;
  friendId: string;
  name: string;
  disabled: boolean;
  busy: boolean;
  error: ApiError | null;
  onYes: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const { api, token, friendId, name } = props;
  const line = useEndLine({ api, token, friendId, name, open });
  return (
    <span ref={wrap} className="contents">
      <Menu
        label={tx("friendPage.more")}
        items={[
          {
            label: tx("friendEnd.title"),
            destructive: true,
            disabled: props.disabled,
            onSelect: () => setOpen(true),
          },
        ]}
      />
      <ConfirmAlert
        open={open}
        destructive
        title={tx("friendEnd.titleNamed", { name: props.name })}
        text={line}
        confirmLabel={tx("friendEnd.title")}
        busy={props.busy}
        onConfirm={props.onYes}
        onCancel={() => setOpen(false)}
        returnFocusTo={() =>
          wrap.current?.querySelector<HTMLElement>('button[aria-haspopup="menu"]')
        }
        error={
          props.error ? (
            <>
              {errorText(props.error.code)}
              <RefusalClose error={props.error} />
            </>
          ) : null
        }
      />
    </span>
  );
}

/**
 * The end of a friendship from the friend's page (US-SOZ-03, US-QS-32): the write, what the ended friend leaves in the
 * cache (P-05), and the way to the friends page, which replaces this page in the history so Back never returns here (P-10).
 */
export function useEndFriendship(props: {
  api: string;
  token: () => Promise<string | undefined>;
  friendId: string;
  name: string;
}) {
  const { api, friendId, name } = props;
  const navigate = useNavigate();
  const client = useQueryClient();
  const ending = useWriteAction(props.token, useInvalidate(FRIENDS_KEY));
  useEffect(() => {
    if (ending.message === null) return;
    client.removeQueries({ queryKey: ["social", "friend-collection", friendId] });
    client.removeQueries({ queryKey: ["social", "friend-equipment", friendId] });
    client.removeQueries({ queryKey: ["social", "friend-open-swaps", friendId] });
    navigate(PATHS.friends, { replace: true, state: { hint: ending.message } });
  }, [client, ending.message, friendId, navigate]);
  const onYes = () => {
    // Offline the write waits in the buffer and says so there (US-QS-10): the alert closes with the page at once, and nothing is
    // removed before the friendship has ended.
    const offline = !isOnline();
    void ending.run(
      (t, opts) => endFriendship(api, t, friendId, opts),
      tx("friends.ended", { name }),
      entityKey("friend", friendId, "end"),
    );
    if (offline) navigate(PATHS.friends, { replace: true });
  };
  return { ending, onYes };
}
