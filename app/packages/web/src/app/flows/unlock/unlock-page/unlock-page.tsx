import { useCallback, useEffect, useRef } from "react";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { Link, useParams } from "react-router";
import { Button } from "@/shared/ui/button";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "./unlock-page.de.json";
import { UnlockSkeleton } from "./unlock-page.skeleton";
import { errorText, refusalText } from "@/shared/lib/error-text";
import { accountKey, useInvalidate, useWriteAction } from "../../../../shared/data";
import {
  PATHS,
  accountAddress,
} from "../../../../shared/patterns/navigation/navigation/navigation";
import type { UnlockFunctionId } from "@pflanzendex/core";
import { FUNCTION_PURPOSES } from "../../onboarding/function-overview/function-layer/function-purposes";
import { unlockFunction } from "../model/unlock-api";
import {
  functionAddress,
  functionEmpty,
  functionName,
  isShownLocked,
  lockMark,
  waysText,
} from "../model/unlock-texts";
import { UNLOCKS_KEY, useUnlocks } from "../model/unlocks/unlocks";
import { useLandOnFunction } from "./land-on-function";

const ui = texts(table);

type Token = () => Promise<string | undefined>;
type Entry = NonNullable<ReturnType<typeof useUnlocks>["entries"][number]>;

/** The one card of the page: the state, the way and the buttons (US-ONB-05, A-03). */
const CARD = "flex flex-col gap-3 rounded-card bg-card p-4 text-card-foreground shadow-elevation-1";
const ALERT =
  "rounded-lg border border-destructive p-3 text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Why the page cannot show the function yet: still loading, failed (with retry, P-10) or unknown (leads on, P-09). */
function Unavailable(props: { name: string; status: "pending" | "error" | "unknown" }) {
  const { retry, errorCode } = useUnlocks();
  if (props.status === "pending") return <UnlockSkeleton label={ui("loading")} />;
  if (props.status === "error")
    return (
      <section aria-labelledby="unlock-title" className={CARD}>
        <h1 id="unlock-title" className="text-xl font-semibold">
          {props.name}
        </h1>
        <p role="alert" className={ALERT}>
          {errorText(errorCode)}
        </p>
        <div>
          <Button type="button" onClick={retry}>
            Erneut versuchen
          </Button>
        </div>
      </section>
    );
  return (
    <section aria-labelledby="unlock-title" className={CARD}>
      <h1 id="unlock-title" className="text-xl font-semibold">
        Diese Funktion gibt es hier nicht
      </h1>
      <p>Unter dieser Adresse findest du keine Funktion.</p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button asChild>
          <Link to={PATHS.today}>Zu Heute</Link>
        </Button>
        <Button asChild variant="plain">
          <Link to={accountAddress("functions")}>Alle Funktionen ansehen</Link>
        </Button>
      </div>
    </section>
  );
}

/** The locked case: the way as a plain fact and the tap that opens the function for good (DM-ONB-02). */
function LockedBody(props: { entry: Entry; name: string; running: boolean; onUnlock: () => void }) {
  return (
    <>
      <p>
        <span className="mr-2 rounded-control border border-border px-2 text-sm font-semibold">
          {lockMark(props.entry)}
        </span>
        {props.name}: {waysText(props.entry)}.
      </p>
      <p className="text-sm text-muted-foreground">
        Du kannst die Funktion jederzeit selbst freischalten, auch wenn das noch nicht erfüllt ist.
      </p>
      <div>
        <Button type="button" disabled={props.running} onClick={props.onUnlock}>
          Jetzt freischalten
        </Button>
      </div>
    </>
  );
}

/** The outcome of the tap: what changed (announced politely) or the refusal, which stays visible (P-10). */
function WriteNotes(props: {
  message: string | null;
  error: { code: string; text: string; dismiss?: (() => void) | undefined } | null;
}) {
  const { message, error } = props;
  return (
    <>
      {message && (
        <p role="status" className="rounded-lg border border-border p-3">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className={ALERT}>
          {refusalText(error)}
          <RefusalClose error={error} />
        </p>
      )}
    </>
  );
}

/** The tap removes the button the focus was on: the heading takes it, the status line is announced as before. */
function useFocusOn(message: string | null) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (message) heading.current?.focus();
  }, [message]);
  return heading;
}

/**
 * The page of a function that is not open yet, reached from a row, a bookmark or the AI client (US-ONB-05, FR-ONB-02):
 * the reason and the way in plain words and "Jetzt freischalten". It is never blank, never an error and never a 404
 * (P-09): an open or unknown function says so and leads on. One tap stores the unlock; it is never revoked.
 */
export function UnlockPage(props: { api: string; token: Token; id?: string }) {
  const params = useParams();
  const id = props.id ?? params["id"] ?? "";
  const unlocks = useUnlocks();
  const refresh = useInvalidate(UNLOCKS_KEY);
  const write = useWriteAction(props.token, refresh);
  const { run } = write;
  const heading = useFocusOn(write.message);
  const name = functionName(id);
  const entry = unlocks.entries.find((e) => e.id === id);
  // The unlock of "Freunde" ends on its page: no result box, no link, the buttons stay off until the address changes (F-0336).
  const landing = useLandOnFunction(id, entry, write.message);
  const unlock = useCallback(
    () =>
      run(
        (t, opts) => unlockFunction(props.api, t, id, opts),
        `${name} ist jetzt freigeschaltet. ${functionEmpty(id)}`.trim(),
        accountKey(`unlock:${id}`),
      ),
    [run, props.api, id, name],
  );
  if (unlocks.status !== "ready" || !entry)
    return (
      <Unavailable name={name} status={unlocks.status === "ready" ? "unknown" : unlocks.status} />
    );
  const locked = isShownLocked(entry);
  // One card with its heading and its buttons, like the other states of this page (issue 1031, US-QS-14).
  return (
    <section aria-labelledby="unlock-title" className={CARD}>
      <h1 ref={heading} tabIndex={-1} id="unlock-title" className="text-xl font-semibold">
        {name}
      </h1>
      <WriteNotes message={landing ? null : write.message} error={write.error} />
      {locked ? (
        <LockedBody
          entry={entry}
          name={name}
          running={write.running || landing}
          onUnlock={() => void unlock()}
        />
      ) : (
        !write.message && <p>{name} ist offen.</p>
      )}
      <p className="m-0">{FUNCTION_PURPOSES[id as UnlockFunctionId]}</p>
      {/* Once open (or unlocked just now) the next step is the function itself (P-09). */}
      {(!locked || write.message) && !landing && (
        <div>
          <Button asChild>
            <Link to={functionAddress(id)}>{name} öffnen</Link>
          </Button>
        </div>
      )}
      <div>
        <Button asChild variant="plain">
          <Link to={accountAddress("functions")}>Alle Funktionen ansehen</Link>
        </Button>
      </div>
    </section>
  );
}
