import { useCallback } from "react";
import { loadProfile, timeZoneValue } from "@/account";
import { loadAchievements } from "@/achievements";
import { loadConnections } from "@/ai";
import { useFeature, useRequest } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import type { AccountSection } from "@/shared/patterns/navigation/navigation/navigation";
import { SECTIONS } from "../account-model/account-model";
import table from "./account-index.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/**
 * `undefined` while it loads, `null` when it has no value in the index (the row shows only its name): so does a section
 * whose request failed. The page behind the row shows that failure with its "Erneut versuchen" (issue 2800, SG-STATE-03).
 */
export type Values = Partial<Record<AccountSection, string | null | undefined>> & {
  achievementsShown: boolean;
  /** The display name as stored, `null` while it loads, when none is stored or when the load failed (the row shows the e-mail). */
  profileName: string | null;
};

/** The groups of the index in their order (US-QS-32, issue 2053): the keys of the rows each group holds. */
export const GROUP_KEYS = {
  account: ["settings", "reminders", "achievements", "aiClients"],
  data: ["data"],
  app: ["functions", "news"],
} as const satisfies Record<string, readonly AccountSection[]>;

/** The rows of one group that are on for the account; the profile has its own row above the groups. */
export function rowsOf(
  group: keyof typeof GROUP_KEYS,
  values: Values,
  ai: boolean | undefined,
  hasOverview: boolean,
) {
  const keys: readonly AccountSection[] = GROUP_KEYS[group];
  return keys
    .map((key) => SECTIONS.find((s) => s.key === key))
    .filter(
      (s): s is (typeof SECTIONS)[number] =>
        s !== undefined &&
        (s.key !== "achievements" || values.achievementsShown) &&
        (s.key !== "aiClients" || ai === true) &&
        (s.key !== "functions" || hasOverview),
    );
}

/**
 * The current value of the rows of the index (US-QS-17): display name and time zone, reminders in the inbox (any
 * occasion switched on) or off, the count of achievements and of connected AI clients. The reminders say "im
 * Posteingang" and never "an" while push is not set up (US-QS-32, issue 2028). A section whose request failed shows no
 * value, no dash and no retry line under its row: the page behind the row shows the failure with its retry (issue 2800,
 * SG-STATE-03, P-10). A value that is unknown by itself says "unbekannt" (P-08). Calm mode hides the row of the achievements
 * (US-ACH-08), and so does the keeper's switch of the achievements (US-ONB-09), which then asks nothing. The requests share
 * their keys with the sections.
 */
export function useAccountValues(api: string, token: Token): Values {
  const ai = useFeature("ai");
  const achievementsOn = useFeature("achievement_views");
  const profile = useRequest({
    queryKey: ["account", "profile"],
    fresh: true,
    token,
    load: useCallback((t: string) => loadProfile(api, t), [api]),
  });
  const achievements = useRequest({
    queryKey: ["achievements", "index"],
    token,
    enabled: achievementsOn,
    load: useCallback((t: string) => loadAchievements(api, t), [api]),
  });
  const clients = useRequest({
    queryKey: ["ai", "connections", "index"],
    token,
    enabled: ai,
    load: useCallback((t: string) => loadConnections(api, t), [api]),
  });
  const loaded = <T>(r: { status: string; value: T | undefined }, text: (v: T) => string | null) =>
    r.status === "pending"
      ? undefined
      : r.status === "error"
        ? null
        : r.value === undefined
          ? t("value.unknown")
          : text(r.value);
  return {
    achievementsShown:
      achievementsOn && (achievements.status === "error" || achievements.value?.calmMode === false),
    // The time zone only: the name is the row "Profil" above (issue 2014), and the zone says "vom Gerät" until it is saved (issue 2013).
    settings: loaded(profile, (p) => timeZoneValue(p.timeZone)),
    profileName: profile.status === "ready" ? (profile.value?.displayName ?? null) : null,
    reminders: loaded(profile, (p) =>
      Object.values(p.notifications).some(Boolean) ? t("value.inbox") : t("value.off"),
    ),
    achievements: loaded(achievements, (a) => (a.calmMode ? null : String(a.earnedCount))),
    aiClients: loaded(clients, (c) => String(c.filter((x) => x.revokedAt === null).length)),
  };
}
