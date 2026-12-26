// US-QS-28 · The row of the Konto index that installs the app, or the short guide for Safari on an iPhone or iPad (issue
// 1690). It is a row of the group "App", above "Abmelden" (issue 2053). The offer comes from the install store
// (shared/platform/device/service-worker/install-prompt.ts); nothing shows when the browser offers no installation or the app
// is installed.
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import {
  promptInstall,
  useInstallOffer,
  useInstallRefused,
} from "@/shared/platform/device/service-worker/install-prompt";
import table from "./install-row.de.json";

const t = texts(table);

/** The install row, or the guide on Safari (a text row without an action), as the rows of a group; the refusal in text below. */
export function InstallRow() {
  const offer = useInstallOffer();
  const refused = useInstallRefused();
  return (
    <>
      {offer === "ios-guide" && <GroupedRow title={t("iosTitle")} meta={t("iosSteps")} />}
      {offer === "promptable" && (
        <GroupedRow onClick={() => void promptInstall()} title={t("install")} />
      )}
      {refused && (
        <li className="px-4 py-3">
          <Banner variant="error">{t("failed")}</Banner>
        </li>
      )}
    </>
  );
}
