import { useCallback, useEffect, useState } from "react";
import { Button } from "@/shared/ui/button.with-write";
import { NetworkSlot } from "@/shared/ui/button.network-gate";
import { FieldLegend, FieldSet } from "@/shared/ui/field.set";
import { MoreHelp } from "@/shared/ui/more-help";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { texts } from "@/shared/lib/text-rules/texts";
import { LoadFrame } from "@/shared/patterns/states/request-state/load-frame/load-frame";
import { loadKeeperStyle, type KeeperStyleState } from "./keeper-style-api";
import {
  KEEPER_STYLE_CHOICES,
  Refusal,
  StyleButtons,
  StyleResult,
  StyleSelect,
  useSaveStyle,
} from "./style-parts/style-parts";
import { useStyleChange } from "./style-change/use-style-change";
import table from "./keeper-style.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const ui = texts(table);

type Token = () => Promise<string | undefined>;

const styleMessage = (style: string) =>
  style === "many" ? ui("result.many") : ui("result.fewLocked");

function StyleFieldset(props: { api: string; token: Token; state: KeeperStyleState }) {
  const change = useStyleChange(props, props.state.style);
  return (
    <FieldSet className="gap-0">
      <FieldLegend srOnly>{ui("question")}</FieldLegend>
      <Stack dense>
        <div>
          <StyleSelect
            value={change.style}
            busy={change.busy}
            onPick={change.pick}
            selectRef={change.field}
          />
          {/* One line of hint (SG-COPY-05, US-QS-32); what the chosen style means and what stays open sit behind it. */}
          <MoreHelp
            more={
              <>
                <p className="m-0">
                  {KEEPER_STYLE_CHOICES.find((c) => c.style === change.style)?.hint}
                </p>
                <p className="m-0">{ui("kept")}</p>
              </>
            }
          >
            {ui("changeAnytime")}
          </MoreHelp>
        </div>
        <Refusal error={change.error} />
        <StyleResult line={change.line} onUndo={change.onUndo} busy={change.busy} />
      </Stack>
    </FieldSet>
  );
}

/** "Wie nutzt du die App?" in the profile (US-ONB-03, US-ACC-02): the style can change at any time and takes effect at once. */
export function KeeperStyleSection(props: { api: string; token: Token }) {
  const load = useCallback((t: string) => loadKeeperStyle(props.api, t), [props.api]);
  const loading = ui("loading");
  return (
    <LoadFrame
      queryKey={["onboarding", "style"]}
      fresh
      token={props.token}
      load={load}
      loadingText={loading}
      loadingFallback={
        <SkeletonGroup label={loading} className="min-w-0">
          <Skeleton className="h-24 w-full" />
        </SkeletonGroup>
      }
    >
      {(state) => <StyleFieldset api={props.api} token={props.token} state={state} />}
    </LoadFrame>
  );
}

function Question(props: { api: string; token: Token; onDone: (s: KeeperStyleState) => void }) {
  const { save, saving, error } = useSaveStyle(props, props.onDone);
  return (
    <section aria-label={ui("question")}>
      <Stack dense>
        <h3 className="m-0 text-base font-semibold">{ui("question")}</h3>
        {/* One reason line for the two answers and "Später" (US-QS-30). */}
        <NetworkSlot>
          <StyleButtons busy={saving} onPick={(s) => void save(s)} />
          <Refusal error={error} />
          <div>
            <Button
              type="button"
              variant="secondary"
              writing={saving}
              needsNetwork
              onClick={() => void save("few")}
            >
              {ui("later")}
            </Button>
          </div>
        </NetworkSlot>
      </Stack>
    </section>
  );
}

/**
 * The one question after the first plant is saved (US-ONB-03): shown only while the account has not answered. Both
 * answers and "Später" (which means `few`) store the choice, so it is never asked twice; a failed load shows nothing, the
 * profile offers the same choice at any time.
 */
export function KeeperStyleQuestion(props: { api: string; token: Token; onDone?: () => void }) {
  const [state, setState] = useState<"loading" | "ask" | "done">("loading");
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    void (async () => {
      const t = await props.token();
      const r = t ? await loadKeeperStyle(props.api, t) : null;
      if (current) setState(r?.ok && !r.value.chosen ? "ask" : "done");
    })();
    return () => {
      current = false;
    };
  }, [props.api, props.token]);
  if (state === "done" && saved)
    return (
      <p role="status" className="m-0">
        {saved}
      </p>
    );
  if (state !== "ask") return null;
  return (
    <Question
      api={props.api}
      token={props.token}
      onDone={(s) => {
        setSaved(styleMessage(s.style));
        setState("done");
        props.onDone?.();
      }}
    />
  );
}
