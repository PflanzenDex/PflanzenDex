import { useCallback, useEffect, useState } from "react";
import { useAnnounce } from "@/shared/platform/announcer/context";
import { useRequest } from "../../../shared/data";
import { useHeldLoader } from "@/shared/ui/skeleton.delayed";
import { cancelDeletion, loadDeletion } from "../../privacy-api";
import { accountKey } from "../../../shared/data";
import { useDeletionAction } from "../use-deletion-action/use-deletion-action";
import { DELETION_KEY } from "../deletion-key";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../deletion-card.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/** The key of the withdrawal: a request and its withdrawal share the account target (US-QS-03). */
const CANCEL = accountKey("deletion:cancel");

/**
 * The state of the account deletion and the writes on it (US-ACC-04): read once for every place that shows it (the row of
 * "Daten und Datenschutz", the row of "Konto", the notice of every page), written one request at a time. `failed` is a failed
 * read; the caller shows it where the state is the content, never as a value (issue 2800, P-08).
 */
export function useDeletion(props: { api: string; token: Token }) {
  const load = useCallback((t: string) => loadDeletion(props.api, t), [props.api]);
  const r = useRequest({ queryKey: DELETION_KEY, fresh: true, token: props.token, load });
  const act = useDeletionAction({ api: props.api, token: props.token, loaded: r.value });
  // The state waits for its loader: a shown loader holds once it has shown (D5).
  const waiting = useHeldLoader(act.state === undefined && r.status !== "error");
  const [open, setOpen] = useState(false);
  // The result of a write is told once, without moving the focus (SG-FEED-04).
  const announce = useAnnounce()?.announce;
  const said = act.message;
  useEffect(() => {
    if (said) announce?.(said);
  }, [said, announce]);
  return {
    state: waiting ? undefined : act.state,
    waiting,
    failed: r.status === "error",
    retry: r.retry,
    act,
    open,
    setOpen,
    withdraw: () => void act.send(cancelDeletion, t("cancelled"), CANCEL),
  };
}

export type Deletion = ReturnType<typeof useDeletion>;
