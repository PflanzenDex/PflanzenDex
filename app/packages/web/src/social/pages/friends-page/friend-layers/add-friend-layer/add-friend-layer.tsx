import { useCallback, useEffect, useRef, useState } from "react";
import type { CreatedFriendCode, FriendRequest } from "@pflanzendex/core";
import { Tabs } from "@/shared/patterns/display/panels/tabs/tabs";
import { useLayerLeave } from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";
import { texts } from "@/shared/lib/text-rules/texts";
import { useSay } from "@/shared/platform/announcer/use-say";
import { takeOpenRequest } from "@/shared/platform/browser/friend-link";
import { useKeptFriendCode } from "@/shared/platform/browser/use-kept-friend-code";
import {
  createKey,
  SIGN_IN,
  useWriteAction,
  type ApiError,
  type OnBuffered,
  type WriteOptions,
} from "../../../../../shared/data";
import { createFriendCode, sendFriendRequest } from "../../../../api/friends-api";
import { CodeForm, type SendOutcome } from "../../../../parts/code-form/code-form";
import { InviteCard } from "../../../../parts/invite-card/invite-card";
import { Layer } from "../layer/layer";
import { useTabFocus } from "./add-friend-layer.tab-focus";
import table from "../../../../social.de.json";

const tx = texts(table);

type Token = () => Promise<string | undefined>;

/** The refusals that judge the code itself (US-SOZ-01 IL-12 to IL-14): the kept code goes with them (IL-8). */
const JUDGED = new Set([
  "friend.unknown_code",
  "friend.code_used",
  "friend.code_expired",
  "friend.own_code",
  "friend.already_linked",
  "input.invalid",
]);

/**
 * Sends the code form's request and hands a refusal back to the field; one request at a time (a double tap sends one). A
 * sent request leaves the layer: `onSent` takes it, and its result is the undo row of the page (US-SOZ-02 SR-7, SR-9); the
 * result is said once by that row (SR-12), so this write says nothing of its own. A refused code stays at its field (P-10);
 * a request that never went out (no sign-in) names no code, so its refusal shows at the same field, never as a toast.
 */
function useSendRequest(
  api: string,
  token: Token,
  reload: () => void,
  onSent: (request: FriendRequest) => void,
) {
  const [refusal, setRefusal] = useState<ApiError | null>(null);
  const reached = useRef(false);
  // The request the server accepted; the success of the write hands it on. A buffered write (offline) says nothing, so it
  // hands nothing on.
  const accepted = useRef<FriendRequest | null>(null);
  const write = useWriteAction(token, reload, (_message, kind) => {
    if (kind === "error") {
      // The send never ran (no sign-in): no answer of the server names the field, so the refusal is the sign-in one.
      if (!reached.current) setRefusal({ ...SIGN_IN });
      return;
    }
    const request = accepted.current;
    accepted.current = null;
    if (request) onSent(request);
  });
  const send = async (code: string, waits: OnBuffered): Promise<SendOutcome> => {
    // No judgement of the code unless the server answered about it (IL-8): a send that never went out is a failure.
    let outcome: SendOutcome = "failed";
    // A create (a request is sent): the operation only, the code is the body (US-QS-03).
    const key = createKey("friend", "request");
    reached.current = false;
    await write.run(
      async (t, opts) => {
        reached.current = true;
        const r = await sendFriendRequest(api, t, code, opts);
        outcome = r.ok ? "sent" : JUDGED.has(r.error.code) ? "refused" : "failed";
        setRefusal(r.ok ? null : r.error);
        accepted.current = r.ok ? r.value : null;
        return r;
      },
      tx("outgoing.sentSay"),
      key,
      waits,
    );
    return outcome;
  };
  // The key conflict of a request is shown above the code field; its control frees the key of the request (US-QS-03).
  const dismiss = useCallback(() => {
    write.error?.dismiss?.();
    setRefusal(null);
  }, [write.error]);
  return { send, refusal, write, dismiss };
}

type Tab = "invite" | "code";

/** The invitation code: the write of one code, keyed to the action of creating one (US-QS-03). */
const CODE_KEY = createKey("invite", "friend-code");
const createCode =
  (api: string, onCreated: (code: CreatedFriendCode) => void) =>
  async (t: string, opts: WriteOptions) => {
    const r = await createFriendCode(api, t, opts);
    if (r.ok) onCreated(r.value);
    return r;
  };

/**
 * The two tabs of the layer. A code kept from an invitation link (US-SOZ-01 IL-6) opens the layer at "Code eingeben" with the
 * code in the field, also when the link arrives while the layer is open; nothing is sent before the person presses the button.
 * The state lives here, inside the layer: it goes when the layer closes, so the link and the code of an invitation show only
 * as long as the layer is open (IL-1).
 */
function AddFriendBody(props: {
  api: string;
  token: Token;
  onWritten: () => void;
  onSent: (request: FriendRequest) => void;
}) {
  const { api, token } = props;
  const kept = useKeptFriendCode();
  const [tab, setTab] = useState<Tab>(kept === null ? "invite" : "code");
  const [created, setCreated] = useState<CreatedFriendCode | null>(null);
  useEffect(() => {
    if (kept === null) return;
    setTab("code");
    // The layer shows the code of the link: the request to open it is settled (a layer that is open is not opened again, IL-6).
    takeOpenRequest();
  }, [kept]);
  // The code of an invitation shows in place (its card), so its result is said; a refusal shows in the card too.
  const say = useSay();
  const invite = useWriteAction(token, props.onWritten, say);
  const request = useSendRequest(api, token, props.onWritten, props.onSent);
  // The other tab takes the code form down, so a typed code goes through the guard of the layer (SG-FORM-06, issue 3476).
  const leave = useLayerLeave();
  const box = useTabFocus(tab);
  return (
    <div ref={box} className="contents">
      <Tabs
        label={tx("add.tabs")}
        wrap
        value={tab}
        onValueChange={(value) => leave(() => setTab(value as Tab))}
        tabs={[
          {
            value: "invite",
            label: tx("add.tab.invite"),
            content: (
              <InviteCard
                created={created}
                running={invite.running}
                error={invite.error}
                onCreate={() =>
                  void invite.run(createCode(api, setCreated), tx("invite.created"), CODE_KEY)
                }
              />
            ),
          },
          {
            value: "code",
            label: tx("add.tab.code"),
            content: (
              <CodeForm
                kept={kept}
                running={request.write.running}
                refusal={request.refusal}
                onDismiss={request.dismiss}
                onSend={request.send}
              />
            ),
          },
        ]}
      />
    </div>
  );
}

/**
 * The layer "Freund hinzufügen" (`?sheet=add`, US-QS-20): "Einladen" creates an invitation and shows its link and code
 * (US-SOZ-01 IL-1 to IL-5), "Code eingeben" sends the request with a code or link from someone else. Two tabs, each with its
 * one filled action; a refused code stays at the field with its German text by code (FR-QG-11, P-10). A sent request closes
 * the layer (`onSent`, US-SOZ-02 SR-7).
 */
export function AddFriendLayer(props: {
  api: string;
  token: Token;
  onWritten: () => void;
  onSent: (request: FriendRequest) => void;
}) {
  return (
    <Layer id="add" title={tx("add.title")}>
      <AddFriendBody {...props} />
    </Layer>
  );
}
