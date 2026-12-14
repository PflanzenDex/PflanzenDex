import type { Recommendation } from "@pflanzendex/core";
import { useFeature } from "@/shared/data";
import { ScrollEntries } from "@/shared/patterns/responsive/entry-list/paging/scroll-entries/scroll-entries";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { texts } from "@/shared/lib/text-rules/texts";
import table from "../../../equipment.de.json";

const t = texts(table);

/** Recommendations asked for in one step; they scroll apart from the needs above them (starting value, assumption). */
const PER_PAGE = 2;

const date = (iso: string) => iso.split("-").reverse().join(".");
const eur = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",")} €`;

/**
 * Recommendations (US-EQU-10): only in the context of a derived need, always labeled "Empfehlung" with the reason from
 * the keeper's own data, the source and the retrieval date. No link and no affiliate (legal basis TE-11 is open). A
 * price appears only with its source and date (P-08). Without a match the block says so in one line (US-QS-32, issue 1940):
 * the line makes no claim about what is missing, because the needs above it say that.
 */
export function RecommendationsView(props: {
  data: { recommendations: readonly Recommendation[]; needs: readonly unknown[] };
}) {
  const on = useFeature("recommendations");
  return on ? <Block recommendations={props.data.recommendations} /> : null;
}

function Block(props: { recommendations: readonly Recommendation[] }) {
  const { recommendations } = props;
  return (
    <section
      aria-labelledby="equipment-recommendations-title"
      className="flex min-w-0 flex-col gap-3"
    >
      <h2 id="equipment-recommendations-title" className="text-base font-semibold">
        Empfehlungen zu deinem Bedarf
      </h2>
      {recommendations.length === 0 ? (
        <p className="m-0 text-muted-foreground">{t("recommendations.none")}</p>
      ) : (
        <ScrollEntries
          items={recommendations}
          pageSize={PER_PAGE}
          label="Empfehlungen"
          getKey={(r) => `${r.needId}:${r.productId}`}
          renderItem={(r) => (
            <div className="min-w-0 rounded-lg border border-border p-3">
              <p className="m-0 text-xs font-semibold uppercase text-muted-foreground">{r.label}</p>
              <h3 className="m-0 break-words font-semibold">{r.name}</h3>
              <p className="m-0 text-sm text-muted-foreground">{r.manufacturer}</p>
              <p className="m-0 mt-2 break-words text-sm">Grund: {r.reason}</p>
              {/* The source and the date of the state break between them and not inside one (`metaParts`, SG-TYPE-05, issue 2675). */}
              <p className="m-0 mt-1 break-words text-sm text-muted-foreground">
                {metaParts(
                  <>
                    Quelle: {r.source}
                    {" · "}Stand {date(r.retrievedOn)}
                  </>,
                )}
              </p>
              {r.price ? (
                <p className="m-0 mt-1 break-words text-sm">
                  Preis: {eur(r.price.cents)} (Quelle: {r.price.source}, Stand{" "}
                  {date(r.price.retrievedOn)})
                </p>
              ) : null}
              <p className="m-0 mt-1 text-sm">{r.nextAction}</p>
            </div>
          )}
        />
      )}
    </section>
  );
}
