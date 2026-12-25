import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { ConfirmAlert } from "@/shared/patterns/responsive/confirm-alert/confirm-alert";
import { leaving } from "@/shared/platform/outbox/leaving";
import { bare, listNames } from "@/shared/platform/outbox/note";
import { currentSub } from "@/shared/platform/outbox/state";
import { dropAll, list, onChange, storeVersion } from "@/shared/platform/outbox/store";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./leave-guard.de.json";

const t = texts(table);

/** The flag of the history entry of the question, so Back closes it (US-QS-32). */
const ASKED = "leaveDialog";
type Kind = "signOut" | "everywhere";
type Session = { signOut: () => void; everywhereSignOut: () => Promise<void> };

/** What the keeper would lose, by name. Silent entries go without a question, and refused ones are no longer unsent. */
const namedOf = (sub: string | undefined) =>
  sub === undefined
    ? []
    : list(sub)
        .filter((entry) => !entry.refused && entry.label)
        .map((entry) => entry.label);

function textOf(labels: readonly string[]): string {
  if (labels.length === 1) return t("one", { name: bare(labels[0] ?? "") });
  return t("many", { n: labels.length, names: listNames(labels) });
}

/** The history entry of the question: `asked` is its kind while it is open. */
function useAskEntry() {
  const location = useLocation();
  const navigate = useNavigate();
  const state = (location.state ?? {}) as Record<string, unknown>;
  const { pathname, search, hash } = location;
  const asked = state[ASKED] as Kind | undefined;
  // The step back takes a moment (a router transition): a second press or render meanwhile must not take another one.
  const stepping = useRef(false);
  useEffect(() => {
    if (asked === undefined) stepping.current = false;
  }, [asked]);
  return {
    asked,
    push: (kind: Kind) =>
      void navigate(
        { pathname, search, hash },
        { state: { ...state, [ASKED]: kind, keepFocus: true } },
      ),
    pop: () => {
      if (stepping.current) return;
      stepping.current = true;
      void navigate(-1);
    },
  };
}

/**
 * Signs out, everywhere or here (US-QS-30): with named entries still waiting a dialog asks first; `Abbrechen` and Back keep
 * everything. The entries go only when the session has really left (`leaving.drop`), so a sign-out that fails keeps them.
 */
export function useLeaveGuard<S extends Session>(session: S): { session: S; dialog: ReactNode } {
  const { asked, push, pop } = useAskEntry();
  useSyncExternalStore(onChange, storeVersion);
  const confirmed = useRef<Kind | undefined>(undefined);
  const was = useRef<Kind | undefined>(undefined);
  const row = useRef<HTMLElement | null>(null);
  const labels = asked ? namedOf(currentSub()) : [];
  const leave = (kind: Kind) => {
    const sub = currentSub();
    leaving.drop = sub === undefined ? undefined : () => dropAll(sub);
    if (kind === "signOut") session.signOut();
    else void session.everywhereSignOut();
  };
  const ask = (kind: Kind) => {
    if (namedOf(currentSub()).length === 0) return leave(kind);
    row.current = document.activeElement as HTMLElement | null;
    push(kind);
  };
  useEffect(() => {
    // Everything was sent while the question stood: it has nothing left to name.
    if (asked && labels.length === 0) return pop();
    const closed = was.current !== undefined && asked === undefined;
    was.current = asked;
    if (!closed) return;
    const kind = confirmed.current;
    confirmed.current = undefined;
    // The step runs once the history is back: a redirect during a history step may be dropped.
    if (kind) return leave(kind);
    // Back closed it: the focus returns to the row (after the dialog, which would move it to a trigger it does not have).
    setTimeout(() => row.current?.focus(), 0);
  });
  const kind = asked ?? "signOut";
  return {
    session: {
      ...session,
      signOut: () => ask("signOut"),
      everywhereSignOut: async () => ask("everywhere"),
    },
    dialog: (
      <ConfirmAlert
        open={labels.length > 0}
        title={t(`title.${kind}`)}
        text={labels.length > 0 ? textOf(labels) : ""}
        confirmLabel={t(`confirm.${kind}`)}
        destructive
        onConfirm={() => {
          confirmed.current = asked;
          pop();
        }}
        onCancel={pop}
      />
    ),
  };
}
