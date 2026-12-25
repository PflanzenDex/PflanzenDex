import { Link } from "react-router";
import type { UnlockFunctionId } from "@pflanzendex/core";
import { Button } from "@/shared/ui/button";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import {
  ADD_PLANT_ADDRESS,
  accountAddress,
} from "@/shared/patterns/navigation/navigation/navigation";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { FUNCTION_PURPOSES } from "../../../onboarding/function-overview/function-purposes/function-purposes";
import type { UnlockEntry } from "../../model/unlock-api";
import {
  functionAddress,
  functionName,
  isShownLocked,
  lockMark,
  waysText,
} from "../../model/unlock-texts";
import { CARD } from "../card-classes";
import table from "../unlock-page.de.json";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const ui = texts(table);

type Refusal = { code: string; text: string; dismiss?: (() => void) | undefined };

type LockCardProps = {
  entry: UnlockEntry;
  /** The result of the tap on "Jetzt freischalten", announced politely. */
  message: string | null;
  error: Refusal | null;
  running: boolean;
  /** The page is about to leave for the function (F-0336): no result box, no link, the buttons stay off. */
  landing: boolean;
  onUnlock: () => void;
};

/** The outcome of the tap: what changed (announced politely) or the refusal, which stays visible (P-10). */
function WriteNotes(props: { message: string | null; error: Refusal | null }) {
  const { message, error } = props;
  return (
    <>
      {message && (
        <p role="status" className="rounded-lg border border-border p-3">
          {message}
        </p>
      )}
      {error && (
        <Banner
          variant="error"
          className="text-left"
          {...(error.dismiss ? { onDismiss: error.dismiss } : {})}
        >
          {refusalText(error)}
        </Banner>
      )}
    </>
  );
}

/** The condition as a sentence (SG-STATE-04), with the hint that the tap opens the function anyway. */
function Condition({ entry }: { entry: UnlockEntry }) {
  return (
    <>
      <p>
        <span className="mr-2 rounded-control border border-border px-2 text-sm font-semibold">
          {lockMark(entry)}
        </span>
        {ui("ways", { name: functionName(entry.id), ways: waysText(entry) })}
      </p>
      <p className="text-sm text-muted-foreground">{ui("selfUnlockHint")}</p>
    </>
  );
}

/**
 * The ways on of a locked function: "Jetzt freischalten", the one tap that opens it for good (DM-ONB-02). While the first
 * plant is the condition, to add it is the filled action and the unlock the plain one (owner answer Q-116, issue 1949).
 */
function LockedActions(props: { entry: UnlockEntry; running: boolean; onUnlock: () => void }) {
  const firstPlant = props.entry.ways.some((way) => way.kind === "add_first_specimen");
  return (
    <ControlRow justify="center">
      {firstPlant && (
        <Button asChild>
          <Link to={ADD_PLANT_ADDRESS}>{ui("addPlant")}</Link>
        </Button>
      )}
      <Button
        type="button"
        variant={firstPlant ? "plain" : "default"}
        disabled={props.running}
        onClick={props.onUnlock}
      >
        {ui("unlockNow")}
      </Button>
    </ControlRow>
  );
}

/** The card of a known function: what it does, the condition, then the actions (US-ONB-05, SG-STATE-04). */
export function LockCard(props: LockCardProps) {
  const { entry, message, error, running, landing, onUnlock } = props;
  const locked = isShownLocked(entry);
  const name = functionName(entry.id);
  return (
    <div className={CARD}>
      <Stack state>
        <WriteNotes message={landing ? null : message} error={error} />
        <p className="m-0">{FUNCTION_PURPOSES[entry.id as UnlockFunctionId]}</p>
        {locked ? <Condition entry={entry} /> : !message && <p>{ui("isOpen", { name })}</p>}
        {locked && <LockedActions entry={entry} running={running || landing} onUnlock={onUnlock} />}
        {/* Once open (or unlocked just now) the next step is the function itself (P-09). */}
        {(!locked || message) && !landing && (
          <ControlRow justify="center">
            <Button asChild>
              <Link to={functionAddress(entry.id)}>{ui("open", { name })}</Link>
            </Button>
          </ControlRow>
        )}
        <ControlRow justify="center">
          <Button asChild variant="plain">
            <Link to={accountAddress("functions")}>{ui("allFunctions")}</Link>
          </Button>
        </ControlRow>
      </Stack>
    </div>
  );
}
