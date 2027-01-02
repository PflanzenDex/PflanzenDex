import { useCallback, useRef, useState } from "react";
import { SwitchRow } from "@/shared/lists/switch-row/switch-row";
import { HAIRLINE } from "@/shared/lists/grouped-list/group-classes";
import { cn } from "@/shared/lib/utils";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { refusalText } from "@/shared/lib/error-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { useAnnounce } from "@/shared/platform/announcer/context";
import {
  accountKey,
  forgetFamily,
  SIGN_IN,
  useInvalidate,
  useQueryClient,
  useRequest,
  type ApiError,
  useRepeatKey,
} from "../../shared/data";
import { FailedValue } from "@/shared/patterns/states/request-state/failed-value/failed-value";
import { ControlRow } from "@/shared/patterns/layout/control-row/control-row";
import {
  loadAchievementSettings,
  setCalmMode,
  type AchievementSettings,
} from "../achievements-api";
import table from "./calm-mode.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/**
 * One tap saves the switch (US-QS-32, SG-CTRL-02). The switch is the result (SG-FEED-01) and the announcer says it once
 * (SG-FEED-04); a refusal stays at the row and the switch keeps its stored state (P-10).
 */
function CalmModeSwitch(props: { api: string; token: Token; settings: AchievementSettings }) {
  const [calm, setCalm] = useState(props.settings.calmMode);
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const keys = useRepeatKey();
  const refresh = useInvalidate(["achievements"]);
  const client = useQueryClient();
  const announce = useAnnounce();

  const change = async (next: boolean) => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    const tok = await props.token();
    const r = tok
      ? await keys.run(
          (key) => setCalmMode(props.api, tok, next, { key }),
          accountKey(`calm:${next}`),
        )
      : { ok: false as const, error: SIGN_IN };
    busy.current = false;
    setSaving(false);
    setError(r.ok ? null : r.error);
    if (!r.ok) return;
    setCalm(r.value.calmMode);
    // In calm mode the server leaves the growth figure out of the cards (US-ACH-05). A kept card must not be painted
    // again after switching off: the line would arrive late on the plant page (DS-54), and offline not at all.
    if (!r.value.calmMode) forgetFamily(client, "collection");
    refresh();
    announce?.announce(t(r.value.calmMode ? "on" : "off"));
  };

  return (
    <SwitchRow
      name="calmMode"
      label={t("label")}
      help={t("help")}
      checked={calm}
      writing={saving}
      error={error ? refusalText(error) : undefined}
      needsNetwork
      onCheckedChange={(on) => void change(on)}
    />
  );
}

/** A row of the settings list that is not a switch: the `li` takes the hairline and the 16 px sides of its neighbours. */
const ROW = cn(HAIRLINE, "flex min-h-12 min-w-0 flex-col justify-center px-4 py-1");

/**
 * Calm mode (US-ACH-08), a switch row of the settings list (US-ACC-02, US-QS-32): hides every game element of epic ACH. It is
 * an `li` of the list that holds it. Off by default. It saves on its own. While it loads a row-shaped skeleton stands in its
 * place, and a failed load reads "Nicht geladen" with its retry in the same row, so a failure never grows into a card inside
 * the list (P-10, SG-STATE-03). A switch row has no page behind it that could show the failure (q-215, issue 2800), so the
 * retry stays in the row.
 */
export function CalmModeSection(props: { api: string; token: Token }) {
  const settings = useRequest({
    queryKey: ["achievements", "settings"],
    fresh: true,
    token: props.token,
    load: useCallback((tok: string) => loadAchievementSettings(props.api, tok), [props.api]),
  });
  if (settings.status === "error")
    return (
      <li className={ROW}>
        <ControlRow justify="split">
          <span>{t("label")}</span>
          <FailedValue name={t("label")} onRetry={settings.retry} />
        </ControlRow>
      </li>
    );
  if (settings.value === undefined)
    return (
      <li className={cn(HAIRLINE, "min-w-0 px-4 py-3")}>
        <SkeletonGroup label={t("loading")} className="flex min-w-0 flex-col">
          <Skeleton className="h-6 w-full" />
        </SkeletonGroup>
      </li>
    );
  return <CalmModeSwitch api={props.api} token={props.token} settings={settings.value} />;
}
