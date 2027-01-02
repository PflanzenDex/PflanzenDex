import { useCallback, type ReactNode } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import type { ACCOUNT_TOPICS } from "@/shared/patterns/navigation/navigation/account-address";
import { useRequest } from "../../../shared/data";
import type { AccountProfile } from "../../api/account-api";
import { SETTINGS_LAYER } from "../../index";
import { useShowsShortcuts } from "@/shared/platform/device/keyboard/use-shows-shortcuts";
import { DelayedSkeleton, useHeldLoader } from "@/shared/ui/skeleton.delayed";
import {
  lightValue,
  notificationsValue,
  privacyValue,
  styleValue,
  wishlistValue,
} from "../groups/row-values";
import { useProfileSaver, type ProfileSaver } from "../groups/profile-saver";
import { LightGroup, WishlistGroup } from "../groups/form-groups/form-groups";
import {
  NotificationsGroup,
  PrivacyGroup,
  ShortcutsGroup,
  MotionGroup,
} from "../groups/switch-groups/switch-groups";
import { controlValue } from "../groups/switch-groups/control-value";
import { KeeperStyleSection } from "../keeper-style/keeper-style";
import { loadKeeperStyle } from "../keeper-style/keeper-style-api";
import table from "../settings-page.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/** The value of the row while it loads; it shows after the delay (DS-57, issue 1726). */
const STYLE_LOADING = t("layer.loading");

/**
 * The value of the row "Wie nutzt du die App?": loaded on its own, so a failure stays with this row (P-10). A summary that failed
 * shows no value and no retry under the row: the layer behind the row shows the failure with "Erneut versuchen" (q-215,
 * SG-STATE-03, issue 2800). The list loads it again when the keeper comes back to it (`fresh`).
 */
function useStyleValue(api: string, token: Token): ReactNode {
  const style = useRequest({
    queryKey: ["onboarding", "style"],
    fresh: true,
    token,
    load: useCallback((t: string) => loadKeeperStyle(api, t), [api]),
  });
  const loading = useHeldLoader(style.status === "pending");
  if (loading) return <DelayedSkeleton>{STYLE_LOADING}</DelayedSkeleton>;
  return style.value === undefined ? undefined : styleValue(style.value.style);
}

/** A setting that the keeper fills in and saves: its row and the layer the row opens (US-QS-17). */
export type SettingsLayer = { id: string; title: string; value: ReactNode; body: ReactNode };
export type SettingsTopicName = (typeof ACCOUNT_TOPICS.settings)[number];

/** The layer "Bedienung": the shortcuts everywhere but on touch devices (SG-SYS-05), the motion everywhere. */
function ControlBody(props: { saver: ProfileSaver; shortcuts: boolean }) {
  return (
    <Stack>
      {props.shortcuts ? <ShortcutsGroup saver={props.saver} /> : null}
      <MotionGroup saver={props.saver} />
    </Stack>
  );
}

/** The current value of each row and the two groups that are filled in, which open as layers (US-QS-17). */
export function useSettingsRows(api: string, token: Token, profile: AccountProfile) {
  const saver = useProfileSaver(api, token, profile);
  const style = useStyleValue(api, token);
  const shortcuts = useShowsShortcuts();
  const p = saver.saved;
  const values: Record<SettingsTopicName, ReactNode> = {
    notifications: notificationsValue,
    privacy: privacyValue(p),
    style,
    control: controlValue(p, shortcuts),
  };
  const layers: Record<"wishlist" | "light", SettingsLayer> = {
    wishlist: {
      id: SETTINGS_LAYER.wishlist,
      title: t("layer.wishlist"),
      value: wishlistValue(p),
      body: <WishlistGroup saver={saver} />,
    },
    light: {
      id: SETTINGS_LAYER.light,
      title: t("layer.light"),
      value: lightValue(p),
      body: <LightGroup saver={saver} />,
    },
  };
  return { values, layers };
}

/** The content of the page of one topic (US-QS-17): its switches and choices, each of which saves at once. */
export function SettingsTopic(props: {
  api: string;
  token: Token;
  profile: AccountProfile;
  topic: SettingsTopicName;
}) {
  const saver = useProfileSaver(props.api, props.token, props.profile);
  const shortcuts = useShowsShortcuts();
  switch (props.topic) {
    case "notifications":
      return <NotificationsGroup saver={saver} />;
    case "privacy":
      return <PrivacyGroup saver={saver} />;
    case "style":
      return <KeeperStyleSection api={props.api} token={props.token} />;
    case "control":
      return <ControlBody saver={saver} shortcuts={shortcuts} />;
  }
}
