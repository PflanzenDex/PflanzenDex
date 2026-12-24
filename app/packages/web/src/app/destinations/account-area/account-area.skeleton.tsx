import { SettingsPageSkeleton } from "@/account";
import { texts } from "@/shared/lib/text-rules/texts";
import { PageHeader } from "@/shared/patterns/navigation/page-header/page-header";
import type { AccountSection } from "@/shared/patterns/navigation/navigation/navigation";
import { DelayedSkeleton } from "@/shared/ui/skeleton.delayed";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";
import { SECTIONS } from "./account-model/account-model";
import table from "./account-area.de.json";
import { PageSections } from "@/shared/patterns/layout/page-sections/page-sections";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { GROUP, HAIRLINE } from "@/shared/lists/grouped-list/group-classes";

const t = texts(table);

/** The kind of content a section shows, so each section's skeleton has the shape of that content (US-QS-14, DS-52). */
const KIND: Record<Exclude<AccountSection, "settings">, "cards" | "rows" | "group"> = {
  profile: "rows",
  reminders: "group",
  achievements: "cards",
  data: "rows",
  aiClients: "group",
  functions: "rows",
  news: "rows",
};

/** Cards of the content: the achievements (DS-52). */
function CardBlocks() {
  return (
    <>
      <Skeleton className="h-28 w-full rounded-card" />
      <Skeleton className="h-28 w-full rounded-card" />
    </>
  );
}

/** Rows of a list: the AI clients, the functions, the news (DS-52). */
function RowBlocks() {
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-14 w-full rounded-control" />
      ))}
    </>
  );
}

/** One group of rows that open layers: the reminders and the AI clients (DS-52, SG-SHAPE-03). */
function GroupBlock() {
  return (
    <ul aria-hidden="true" className={GROUP}>
      {[0, 1, 2, 3].map((i) => (
        <li key={i} className={HAIRLINE}>
          <div className="px-4 py-3">
            <Skeleton className="h-10 w-full" />
          </div>
        </li>
      ))}
    </ul>
  );
}

const BLOCKS = { cards: CardBlocks, rows: RowBlocks, group: GroupBlock };

/**
 * The skeleton of one section of "Konto" while its content loads (US-QS-14, DS-52, DS-53): the settings keep their seven
 * rows in three groups, the other sections the shape of their content. It shows after the delay (DS-57) and carries the one status.
 */
export function AccountSectionSkeleton({
  section,
  label,
}: {
  section: AccountSection;
  label: string;
}) {
  if (section === "settings")
    return (
      <DelayedSkeleton>
        <SettingsPageSkeleton label={label} />
      </DelayedSkeleton>
    );
  const Blocks = BLOCKS[KIND[section]];
  return (
    <DelayedSkeleton>
      <SkeletonGroup label={label} className="min-w-0">
        <Stack>
          <Blocks />
        </Stack>
      </SkeletonGroup>
    </DelayedSkeleton>
  );
}

/**
 * The route's fallback of "Konto" until its chunk is there (US-QS-14, issue 1697): the title stands at once as the one h1,
 * then the index's rows, or the section's own skeleton when the address names a section.
 */
export function AccountRouteSkeleton({
  section,
}: {
  section: AccountSection | "unknown" | undefined;
}) {
  const known = section === undefined || section === "unknown" ? undefined : section;
  const info = known === undefined ? undefined : SECTIONS.find((s) => s.key === known);
  return (
    <PageSections>
      <PageHeader large fallback title={t("title")} />
      {known === undefined || info === undefined ? (
        <DelayedSkeleton>
          <SkeletonGroup label={t("index.loading")} className="min-w-0">
            <Stack dense>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-14 w-full rounded-control" />
              ))}
            </Stack>
          </SkeletonGroup>
        </DelayedSkeleton>
      ) : (
        <AccountSectionSkeleton section={known} label={info.loading} />
      )}
    </PageSections>
  );
}
