import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import type { ProfileFact } from "../profile-facts";

/**
 * The care values as rows (issue 1968, Q-128), on the plant page and on the species page (issue 1985). The label stands above
 * its value, and the value takes the whole width of the row (not a trailing cell): at 200 % text a trailing value left the
 * label 92 px and broke it inside its words (M1, SG-TYPE-05, DS-63). The source follows the value as a part of the meta line,
 * which wraps between its parts (`metaParts`).
 */
export function ProfileFactRows({ facts }: { facts: readonly ProfileFact[] }) {
  return (
    <GroupedList>
      {facts.map((fact) => (
        <GroupedRow
          key={fact.label}
          title={fact.label}
          meta={
            <>
              <span className="text-base text-foreground">{fact.value}</span>
              {fact.source ? (
                <>
                  {" · "}
                  {fact.source}
                </>
              ) : null}
            </>
          }
        />
      ))}
    </GroupedList>
  );
}
