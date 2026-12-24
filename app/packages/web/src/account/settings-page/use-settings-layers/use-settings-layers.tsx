import { useCallback, type ReactNode } from "react";
import { texts } from "@/shared/lib/text-rules/texts";
import { useRequest } from "../../../shared/data";
import type { AccountProfile } from "../../api/account-api";
import { SETTINGS_LAYER } from "../../index";
import { useHasKeyboard } from "@/shared/platform/device/keyboard/use-has-keyboard";
import { DelayedSkeleton, useHeldLoader } from "@/shared/ui/skeleton.delayed";
import {
  lightValue,
  notificationsValue,
  privacyValue,
  styleValue,
  wishlistValue,
} from "../groups/group-values";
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

/** One group of the list: its row and the layer the row opens (US-QS-17). */
export type SettingsLayer = { id: string; title: string; value: ReactNode; body: ReactNode };
export type Layers = Record<
  "notifications" | "privacy" | "style" | "control" | "wishlist" | "light",
  SettingsLayer
>;

/** The layer "Bedienung": the shortcuts only where there is a keyboard (Q16, SG-SYS-05), the motion everywhere. */
function ControlBody(props: { saver: ProfileSaver; keyboard: boolean }) {
  return (
    <Stack>
      {props.keyboard ? <ShortcutsGroup saver={props.saver} /> : null}
      <MotionGroup saver={props.saver} />
    </Stack>
  );
}

/** The six groups with their name, current value and layer (US-QS-17). */
export function useSettingsLayers(api: string, token: Token, profile: AccountProfile): Layers {
  const saver = useProfileSaver(api, token, profile);
  const style = useStyleValue(api, token);
  const keyboard = useHasKeyboard();
  const p = saver.saved;
  const ids = SETTINGS_LAYER;
  return {
    notifications: {
      id: ids.notifications,
      title: t("layer.notifications"),
      value: notificationsValue,
      body: <NotificationsGroup saver={saver} />,
    },
    privacy: {
      id: ids.privacy,
      title: t("layer.privacy"),
      value: privacyValue(p),
      body: <PrivacyGroup saver={saver} />,
    },
    style: {
      id: ids.style,
      title: t("layer.style"),
      value: style,
      body: <KeeperStyleSection api={api} token={token} />,
    },
    control: {
      id: ids.control,
      title: t("control.title"),
      value: controlValue(p, keyboard),
      body: <ControlBody saver={saver} keyboard={keyboard} />,
    },
    wishlist: {
      id: ids.wishlist,
      title: t("layer.wishlist"),
      value: wishlistValue(p),
      body: <WishlistGroup saver={saver} />,
    },
    light: {
      id: ids.light,
      title: t("layer.light"),
      value: lightValue(p),
      body: <LightGroup saver={saver} />,
    },
  };
}
