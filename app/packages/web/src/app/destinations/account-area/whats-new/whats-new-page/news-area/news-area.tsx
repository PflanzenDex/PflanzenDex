import { plurals, texts } from "@/shared/lib/text-rules/texts";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { Collapsible } from "@/shared/patterns/display/panels/accordion/accordion";
import table from "../../whats-new.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import type { Area } from "../../news-lines.mjs";
import type { AreaGroup } from "../news-groups";
import { NewsText } from "../news-text/news-text";

const t = texts(table);
const count = plurals(table);

/** The key of an area's name in the message table: a key holds ASCII letters only (FR-QG-26), the area names do not. */
const AREA_NAME = {
  Heute: "area.heute",
  Sammlung: "area.sammlung",
  Entdecken: "area.entdecken",
  Freunde: "area.freunde",
  Konto: "area.konto",
  Überall: "area.ueberall",
} as const satisfies Record<Area, `area.${string}`>;

/**
 * One area of a version on the page "Neu in PflanzenDéx" (US-QS-27): the area's name as a level 3 heading, its features as
 * plain rows, newest first, and its fixes folded into one disclosure after them, "3 kleinere Verbesserungen". The disclosure is
 * the shared collapsible (a heading with a button that says whether it is open); a row of a list would show the chevron of a
 * row that opens a view (SG-TOUCH-02). An area without features shows the disclosure only, an area without fixes none. A line with
 * a title is a row of the title (the name of the row) and its one sentence (the meta line), a fix of the same two lines (issue 2015).
 */
export function NewsArea({ group }: { group: AreaGroup }) {
  return (
    <GroupedList free label={t(AREA_NAME[group.area])} level={3}>
      {group.features.length > 0 && (
        <GroupedList>
          {group.features.map((feature, index) =>
            feature.title === undefined ? (
              <GroupedRow key={index} title={<NewsText line={feature.line} />} />
            ) : (
              <GroupedRow key={index} title={feature.title} meta={feature.line} />
            ),
          )}
        </GroupedList>
      )}
      {group.fixes.length > 0 && (
        <Collapsible title={count.counted("fixes", group.fixes.length)} headingLevel={4}>
          <div className="text-sm">
            <Stack as="ul">
              {group.fixes.map((fix, index) => (
                <li key={index} className="flex min-w-0 flex-col items-start">
                  <NewsText line={fix.line} title={fix.title} />
                </li>
              ))}
            </Stack>
          </div>
        </Collapsible>
      )}
    </GroupedList>
  );
}
