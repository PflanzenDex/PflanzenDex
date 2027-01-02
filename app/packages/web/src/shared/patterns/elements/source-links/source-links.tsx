import { useContext } from "react";
import { dateText } from "@/shared/lib/format";
import { texts } from "@/shared/lib/text-rules/texts";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";
import { SourceLinkContext } from "./source-link-context";
import table from "./source-links.de.json";

const t = texts(table);

/** One source of a statement: what it backs, who says it (the kind of source included), where, and when it was read. */
export type LinkedSource = {
  about: string;
  name: string;
  url: string;
  /** `YYYY-MM-DD`. */
  retrievedAt: string;
};

/**
 * The sources under a statement (US-VAR-08, FR-VAR-02, P-08, SG-PHOTO-04): per source the link to the page (the app hands
 * it over, `SourceLinkContext`) and under it what it backs and the day it was read. A link is a 44 px target of its own
 * (SG-TOUCH-01), so a row that is itself a link keeps these outside of it. The space between two sources is larger than
 * the space inside one. Without a source nothing is shown.
 */
export function SourceLinks({ sources }: { sources: readonly LinkedSource[] }) {
  const Link = useContext(SourceLinkContext);
  if (sources.length === 0) return null;
  return (
    <Stack as="ul" label={t("label")}>
      {sources.map((s) => (
        <li key={`${s.about} ${s.url}`} className="min-w-0 text-sm">
          <TextPair align="start">
            {Link ? (
              <Link
                href={s.url}
                name={s.name}
                className="inline-flex min-h-11 min-w-11 items-center underline"
              />
            ) : (
              <span className="inline-flex min-h-11 items-center">{s.name}</span>
            )}
            <span>{t("note", { about: s.about, date: dateText(s.retrievedAt) })}</span>
          </TextPair>
        </li>
      ))}
    </Stack>
  );
}
