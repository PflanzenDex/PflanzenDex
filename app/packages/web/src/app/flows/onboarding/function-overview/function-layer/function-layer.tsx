import { Link, useLocation } from "react-router";
import { RefusalClose } from "@/shared/patterns/states/banner/banner";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { LayerSheet } from "@/shared/patterns/responsive/layer-sheet/layer-sheet";
import { lockPageState } from "@/shared/patterns/navigation/pushed-page/lock-page-state";
import { errorText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import type { UnlockEntry } from "../../../unlock/model/unlock-api";
import {
  functionAddress,
  isShownLocked,
  functionName,
  lockAddress,
  waysText,
} from "../../../unlock/model/unlock-texts";
import { useWriteAction } from "../../../../../shared/data";
import { functionLayerId } from "../../../../../shared/patterns/navigation/navigation/navigation";
import table from "../function-overview.de.json";
import { FUNCTION_PURPOSES } from "./function-purposes";
import { Stack } from "@/shared/patterns/layout/stack/stack";

// The layer of one function of the overview (US-ONB-06, US-QS-15, US-ONB-09): its sentence, its way, its link and, for a
// feature outside the core, the keeper's switch. The texts come from the overview's message table.
const t = texts(table);
type Write = Pick<ReturnType<typeof useWriteAction>, "message" | "error" | "running">;

/**
 * The state as a word, never by colour alone (NFR-13): open, locked, locked but openable by one tap (US-ONB-06), or switched
 * off by the keeper (US-ONB-09): "Ausgeschaltet" is neither locked nor "bald". `betreiberAus` is a function the operator
 * switched off for everyone: the same word, and its layer says who and that the keeper cannot switch it on. Locked is only
 * what the app really holds back (`isShownLocked`, US-ONB-05): a function that the registry only stages works, so it is open.
 */
export type OverviewState =
  "aktiv" | "freischaltbar" | "gesperrt" | "ausgeschaltet" | "betreiberAus";

export const overviewState = (e: UnlockEntry): OverviewState => {
  if (e.state === "switched_off") return "betreiberAus";
  if (e.state === "keeper_off") return "ausgeschaltet";
  if (!isShownLocked(e)) return "aktiv";
  return e.mayUnlockNow ? "freischaltbar" : "gesperrt";
};

export const STATE_WORD: Record<OverviewState, string> = {
  aktiv: t("state.open"),
  freischaltbar: t("state.unlockable"),
  gesperrt: t("state.locked"),
  ausgeschaltet: t("state.off"),
  betreiberAus: t("state.operatorOff"),
};

/**
 * One function as its layer (US-QS-15): the sentence about its use, how it opens, its link and, when one tap may open
 * it, the one filled action "Freischalten". A feature outside the core has the keeper's switch (US-ONB-09); a core
 * feature says in one sentence why it has none. Its answer (the message or a refusal) shows in the layer (P-10).
 */
/** The keeper's switch of a feature outside the core (US-ONB-09): one box, and the sentence what switching does. */
function KeeperSwitch(props: {
  feature: string;
  off: boolean;
  disabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <>
      <Checkbox
        name={`keeper-${props.feature}`}
        checked={!props.off}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      >
        {t("keeper.label")}
      </Checkbox>
      <p className="m-0 text-sm text-muted-foreground">
        {props.off ? t("keeper.offHelp") : t("keeper.onHelp")}
      </p>
    </>
  );
}

/** The answer of the last write, as text: a status when it worked, an alert with the error text otherwise (P-10). */
function WriteNotes(props: Write) {
  return (
    <>
      {props.message && (
        <p role="status" className="m-0 rounded-lg border border-border p-3">
          {props.message}
        </p>
      )}
      {props.error && (
        <p role="alert" className="m-0 rounded-lg border border-destructive p-3 text-destructive">
          {errorText(props.error.code)}
          <RefusalClose error={props.error} />
        </p>
      )}
    </>
  );
}

/**
 * What the layer says about the switch of a function: the keeper's switch for a feature outside the core, the sentence of a
 * core function that it has none, or, where the operator switched the function off for everyone, one sentence who did it and
 * that there is no switch for the keeper (P-09, SG-STATE-04).
 */
function SwitchPart(props: {
  entry: UnlockEntry;
  state: OverviewState;
  name: string;
  disabled: boolean;
  onKeeper: (feature: string, enabled: boolean, name: string) => void;
}) {
  const feature = props.entry.keeperSwitch;
  if (props.state === "betreiberAus")
    return <p className="m-0 text-sm text-muted-foreground">{t("operatorOff.why")}</p>;
  if (feature === undefined)
    return (
      <p className="m-0 text-sm text-muted-foreground">{t("keeper.core", { name: props.name })}</p>
    );
  return (
    <KeeperSwitch
      feature={feature}
      off={props.state === "ausgeschaltet"}
      disabled={props.disabled}
      onChange={(enabled) => props.onKeeper(feature, enabled, props.name)}
    />
  );
}

/**
 * One function as its layer (US-QS-15): the sentence about its use, how it opens, its link and, when one tap may open
 * it, the one filled action "Freischalten" (SG-SHEET-10; its name keeps "Jetzt freischalten" and the function). A feature
 * outside the core has the keeper's switch (US-ONB-09); a core feature says in one sentence why it has none. Its answer
 * shows in the layer (P-10).
 */
export function FunctionLayer(props: {
  entry: UnlockEntry;
  write: Write;
  onUnlock: (id: string) => void;
  onKeeper: (feature: string, enabled: boolean, name: string) => void;
}) {
  const { entry, write } = props;
  const { pathname, search } = useLocation();
  const name = functionName(entry.id);
  const state = overviewState(entry);
  const off = state === "ausgeschaltet" || state === "betreiberAus";
  const locked = state === "gesperrt" || state === "freischaltbar";
  return (
    <LayerSheet
      id={functionLayerId(entry.id)}
      title={name}
      primaryAction={
        state === "freischaltbar" ? (
          <Button
            type="button"
            aria-label={t("unlock.buttonAria", { name })}
            blocked={write.running}
            onClick={() => props.onUnlock(entry.id)}
          >
            {t("unlock.button")}
          </Button>
        ) : undefined
      }
    >
      <Stack>
        <p className="m-0">{FUNCTION_PURPOSES[entry.id]}</p>
        <SwitchPart
          entry={entry}
          state={state}
          name={name}
          disabled={write.running}
          onKeeper={props.onKeeper}
        />
        {locked && entry.ways.length > 0 && (
          <p className="m-0 text-sm text-muted-foreground">{t("way", { ways: waysText(entry) })}</p>
        )}
        {!off && (
          // The one action of the layer is a plain button (SG-BTN-01, US-QS-32, F-0298): green text, no underline. It names its
          // function (SG-COPY-02) and keeps the 44 px hit area; -ml-3 puts its text on the edge of the text above.
          <Button asChild variant="plain" size="sm" className="-ml-3 self-start">
            <Link
              to={locked ? lockAddress(entry.id) : functionAddress(entry.id)}
              state={locked ? lockPageState(pathname + search) : undefined}
              aria-label={locked ? t("link.lookAria", { name }) : t("link.openAria", { name })}
            >
              {locked ? t("link.look", { name }) : t("link.open", { name })}
            </Link>
          </Button>
        )}
        <WriteNotes {...write} />
      </Stack>
    </LayerSheet>
  );
}
