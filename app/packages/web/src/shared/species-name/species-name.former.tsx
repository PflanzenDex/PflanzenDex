import { texts } from "@/shared/lib/text-rules/texts";
import { nameInText, namedSpecies } from "./species-name";
import table from "./species-name.former.de.json";

const t = texts(table);

/**
 * The lasting line of an entry that took over others, on the cultivar page and on the plant page: "Früher als … geführt"
 * (US-VAR-03, P-10). The former names are scientific names, so they stand in italics (SG-TYPE-06). Nothing without one.
 */
export function FormerNames({ names }: { names: readonly string[] | undefined }) {
  if (!names?.length) return null;
  return (
    <p className="m-0 text-sm text-muted-foreground">
      {nameInText(
        t("formerly", { names: names.join(", ") }),
        names.flatMap((name) => namedSpecies(name, null) ?? []),
      )}
    </p>
  );
}
