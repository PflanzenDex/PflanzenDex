import type { ReactNode } from "react";
import { REFERENCE_STALE_TIME, call, useRequest, type Response } from "@/shared/data";
import { texts } from "@/shared/lib/text-rules/texts";
import { CardPicture } from "@/shared/patterns/display/card/card-picture/card-picture";
import { FamilyMotif } from "../../family-motif/family-motif";
import table from "../../pokedex-cards/collector-card/collector-card.de.json";
import {
  PictureSource,
  type PictureCreditView,
} from "../../pokedex-cards/collector-card/picture-source/picture-source";
import { SpeciesPictureSkeleton } from "./species-picture.skeleton";

const t = texts(table);

/** The answer of `GET /pokedex/species/:speciesId/picture`. */
interface CatalogPicture {
  readonly imageUrl: string;
  readonly imageSourceUrl: string | null;
  readonly imageCredit: PictureCreditView | null;
}

async function loadPicture(
  api: string,
  token: string,
  speciesId: string,
): Promise<Response<CatalogPicture | null>> {
  const url = `${api}/pokedex/species/${encodeURIComponent(speciesId)}/picture`;
  const r = await call<{ picture?: CatalogPicture | null }>(fetch, url, token);
  return r.ok ? { ok: true, value: r.value.picture ?? null } : r;
}

/**
 * The catalog picture of one species at the top of its profile (US-POK-03, FR-POK-07, SG-PHOTO-01 to SG-PHOTO-03): the
 * shared 4:3 box with the credit under it, as on the collector card. Its room is reserved while it is asked for. Where the
 * catalog has no picture the view's own `fallback` stands; a picture that cannot be read or loaded shows the drawn
 * placeholder of the family, so no failed read claims that there is no picture (P-08, P-10).
 */
export function SpeciesPicture(props: {
  api: string;
  token: () => Promise<string | undefined>;
  speciesId: string;
  /** The Latin name, for the alternative text. */
  species: string;
  /** The Latin family, for the drawn placeholder; `null` = unknown. */
  family: string | null;
  fallback: ReactNode;
}) {
  const request = useRequest({
    queryKey: ["pokedex", "picture", props.speciesId],
    token: props.token,
    load: (token) => loadPicture(props.api, token, props.speciesId),
    staleTime: REFERENCE_STALE_TIME,
  });
  if (request.status === "ready" && request.value === null) return <>{props.fallback}</>;
  if (request.status === "pending") return <SpeciesPictureSkeleton />;
  const picture = request.value ?? null;
  return (
    <div className="w-full">
      <CardPicture
        src={picture?.imageUrl ?? null}
        alt={t("card.imageAlt", { species: props.species })}
        placeholder={<FamilyMotif family={props.family} className="absolute top-0 left-0" />}
        credit={
          picture ? (
            <PictureSource
              label={t("card.pictureCredit")}
              credit={picture.imageCredit}
              sourceUrl={picture.imageSourceUrl}
              shown
              className="inline-flex min-h-11 items-center text-muted-foreground"
            />
          ) : undefined
        }
      />
    </div>
  );
}
