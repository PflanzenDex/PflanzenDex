import { useId, type ComponentType } from "react";
import { CircleCheck, CircleDashed } from "lucide-react";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { texts } from "@/shared/lib/text-rules/texts";
import type { AchievementItem } from "../../achievements-api";
import table from "../overview.de.json";

const t = texts(table);

/** The earned or the open achievements of one group, shown as one section (US-ACH-02). */
export type AchievementSection = { kind: "earned" | "open"; items: AchievementItem[] };

/**
 * One state of a group (US-ACH-02): "Erreicht" or "Noch offen" with its icon, then its cards (`card`). A state without
 * achievements is not shown at all: the group choice already says how many are earned (SG-LIST-07). The heading is one
 * level below the heading of its group (SG-HEAD-03); the icon is a decoration, the text names the state (SG-COLOR-05).
 */
export function StateSection({
  section,
  card: Card,
}: {
  section: AchievementSection;
  card: ComponentType<{ item: AchievementItem }>;
}) {
  const id = useId();
  const earned = section.kind === "earned";
  const Icon = earned ? CircleCheck : CircleDashed;
  return (
    <section aria-labelledby={id} className="min-w-0">
      <Stack dense>
        <h4 id={id} className="m-0 text-base font-semibold">
          <span className="inline-flex items-center gap-2 align-top">
            <Icon aria-hidden="true" className="size-5 shrink-0" />
            <span>{t(earned ? "earned" : "open")}</span>
          </span>
        </h4>
        <GroupedList>
          {section.items.map((item) => (
            <Card key={item.id} item={item} />
          ))}
        </GroupedList>
      </Stack>
    </section>
  );
}
