import { useEffect, useId } from "react";
import { useNavigate } from "react-router";
import { germanDate, type NewsEntry } from "../news-lines.mjs";
import { texts } from "@/shared/lib/text-rules/texts";
import { EmptyState } from "@/shared/patterns/elements/empty-state/empty-state";
import { PATHS } from "@/shared/patterns/navigation/navigation/navigation";
import { useStripOldPositions } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/use-strip-old-positions";
import table from "../whats-new.de.json";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { markAllNewsSeen, NEWS_ENTRIES, appVersion } from "../whats-new";
import { NewsArea } from "./news-area/news-area";
import { groupNews, type VersionGroup } from "./news-groups";

const t = texts(table);

/** The group of one version, or of the unreleased lines: its heading ("Noch nicht veröffentlicht", "Version 1.2.0 vom 06.11.2026") and its areas (US-DEV-06, US-QS-27). */
function VersionSection({ group }: { group: VersionGroup }) {
  const id = useId();
  const { heading } = group;
  return (
    <section aria-labelledby={id}>
      <PageSections>
        <h2 id={id} className="m-0 text-base font-semibold">
          {heading.version === null
            ? t("heading.unreleased")
            : t("heading.version", { version: heading.version, date: germanDate(heading.date) })}
        </h2>
        {group.areas.map((area) => (
          <NewsArea key={area.area} group={area} />
        ))}
      </PageSections>
    </section>
  );
}

/**
 * The version of the build and the lines in display order (US-DEV-06, US-QS-27): the unreleased lines first, then each version
 * under its heading. In a group the lines stand by area; the features are rows, newest first, and the fixes of an area are one
 * disclosure after them. The page is the one scroll view (SG-LIST-02), so the groups flow in it. An empty list says what to do
 * next (P-09).
 */
export function WhatsNewList(props: {
  entries: readonly NewsEntry[];
  version: string | undefined;
}) {
  const navigate = useNavigate();
  useStripOldPositions();
  const groups = groupNews(props.entries);
  return (
    <PageSections fill>
      <p className="m-0 text-sm text-muted-foreground">
        {t("version", { version: props.version ?? t("version.unknown") })}
      </p>
      {groups.length === 0 ? (
        <EmptyState
          title={t("empty.title")}
          description={t("empty.description")}
          action={{ label: t("empty.action"), onClick: () => void navigate(PATHS.today) }}
        />
      ) : (
        groups.map((group, index) => <VersionSection key={index} group={group} />)
      )}
    </PageSections>
  );
}

/**
 * The page "Neu in PflanzenDéx" in "Konto" (US-DEV-06, US-QS-27): the lines of the changelog by version and area. Opening it
 * marks every line as seen on this device, the fixes too, so the hint on "Heute" does not come back for them.
 */
export function WhatsNewPage() {
  useEffect(() => {
    markAllNewsSeen();
  }, []);
  return <WhatsNewList entries={NEWS_ENTRIES} version={appVersion()} />;
}
