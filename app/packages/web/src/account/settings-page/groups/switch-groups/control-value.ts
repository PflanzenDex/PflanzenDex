import { texts } from "@/shared/lib/text-rules/texts";
import type { AccountProfile } from "../../../api/account-api";
import table from "./switch-groups.de.json";

const t = texts(table);

/**
 * The row "Bedienung" on the settings list: the two choices of the layer in one line (US-QS-11, US-QS-33, US-QS-32). On a
 * touch device the layer has no shortcuts (SG-SYS-05), so the line names the motion only.
 */
export const controlValue = (p: AccountProfile, shortcuts = true): string =>
  shortcuts
    ? t("control.value", {
        shortcuts: t(`control.shortcuts.${p.keyboardShortcuts}`),
        motion: t(`control.motion.${p.motion}`),
      })
    : t("control.valueTouch", { motion: t(`control.motion.${p.motion}`) });
