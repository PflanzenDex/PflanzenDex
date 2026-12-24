import type { Recommendation } from "@pflanzendex/core";
import { useFeature } from "@/shared/data";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../equipment.de.json";
import { Stack } from "@/shared/patterns/layout/stack/stack";
import { TextPair } from "@/shared/patterns/layout/text-pair/text-pair";

const t = texts(table);

/** Recommendations asked for in one step; they scroll apart from the needs above them (starting value, assumption). */
const PER_PAGE = 2;

const date = (iso: string) => iso.split("-").reverse().join(".");
const eur = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;

/**
 * Recommendations (US-EQU-10): only in the context of a derived need, always labeled "Empfehlung" with the reason from
 * the keeper's own data, the source and the retrieval date. No link and no affiliate (legal basis TE-11 is open). A
 * price appears only with its source and date (P-08). Without a recommendation the section is absent: no heading and no
 * empty line (F-0154, US-QS-32); the needs above it say what is missing.
 */
export function RecommendationsView(props: {
  data: { recommendations: readonly Recommendation[]; needs: readonly unknown[] };
}) {
  const on = useFeature("recommendations");
  return on && props.data.recommendations.length > 0 ? (
    <Block recommendations={props.data.recommendations} />
  ) : null;
}

function Block(props: { recommendations: readonly Recommendation[] }) {
  const { recommendations } = props;
  return (
    <section aria-labelledby="equipment-recommendations-title" className="min-w-0">
      <Stack>
        <h2 id="equipment-recommendations-title" className="text-base font-semibold">
          {t("recommendations.title")}
        </h2>
        <ScrollEntries
          items={recommendations}
          pageSize={PER_PAGE}
          label={t("recommendations.list")}
          getKey={(r) => `${r.needId}:${r.productId}`}
          renderItem={(r) => (
            <div className="min-w-0 rounded-lg border border-border p-3">
              <Stack dense>
                <div>
                  <p className="m-0 text-xs font-semibold uppercase text-muted-foreground">
                    {r.label}
                  </p>
                  <h3 className="m-0 break-words font-semibold">{r.name}</h3>
                  <p className="m-0 text-sm text-muted-foreground">{r.manufacturer}</p>
                </div>
                <TextPair>
                  <p className="m-0 break-words text-sm">
                    {t("recommendations.reason", { reason: r.reason })}
                  </p>
                  {/* The source and the date of the state break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
                  <p className="m-0 break-words text-sm text-muted-foreground">
                    {metaParts(
                      t("recommendations.sourceLine", {
                        source: r.source,
                        date: date(r.retrievedOn),
                      }),
                    )}
                  </p>
                  {r.price ? (
                    <p className="m-0 break-words text-sm">
                      {t("recommendations.price", {
                        price: eur(r.price.cents),
                        source: r.price.source,
                        date: date(r.price.retrievedOn),
                      })}
                    </p>
                  ) : null}
                  <p className="m-0 text-sm">{r.nextAction}</p>
                </TextPair>
              </Stack>
            </div>
          )}
        />
      </Stack>
    </section>
  );
}
