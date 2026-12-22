import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { texts } from "@/shared/lib/text-rules/texts";
import { DeletionRow } from "../deletion-card/deletion-card";
import { useDeletion } from "../deletion-card/use-deletion/use-deletion";
import { ExportCard } from "../export-card/export-card";
import table from "./privacy-section.de.json";

const t = texts(table);

type Token = () => Promise<string | undefined>;

/** The settings layer of the privacy choices: it lives in "Einstellungen" (US-QS-17, `SETTINGS_LAYER.privacy`). */
const PRIVACY_SETTINGS = "/account/settings?sheet=privacy";

/** What the app records about the use and what never leaves the account (US-QS-05, #305): every point is true today. */
const FACTS = ["analytics", "activity", "photos", "friends", "wikipedia"] as const;

/**
 * "Daten und Datenschutz" in "Konto" (US-ACC-04, US-QS-05, US-QS-32, Q-151): one page. Five facts about what the app records
 * stand as a grouped list, then the rows to download all data, to delete the account and to the privacy choices. Both
 * actions work whichever function groups are switched on, because switched-off data is the keeper's data all the same.
 * The deletion state is read once for the row here, the row in "Konto" and the notice on every page; when it cannot be
 * read, the page says so with a retry, and the row shows no value (issue 2800, P-08).
 */
export function PrivacySection(props: { api: string; token: Token }) {
  const deletion = useDeletion(props);
  return (
    <PageSections>
      {deletion.failed && (
        <Banner variant="error" action={{ label: t("retry"), onClick: deletion.retry }}>
          {t("failed")}
        </Banner>
      )}
      <GroupedList label={t("facts.label")}>
        {FACTS.map((fact) => (
          <GroupedRow key={fact} title={t(`facts.${fact}.title`)} meta={t(`facts.${fact}.meta`)} />
        ))}
      </GroupedList>
      <GroupedList label={t("actions.label")}>
        <ExportCard {...props} />
        <DeletionRow deletion={deletion} />
        <GroupedRow to={PRIVACY_SETTINGS} title={t("privacy.title")} />
      </GroupedList>
    </PageSections>
  );
}
