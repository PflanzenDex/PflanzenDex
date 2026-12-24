import type { CollectorCard as Card } from "@pflanzendex/core";
import { CardPicture } from "@/shared/patterns/display/card/card-picture/card-picture";
import { texts } from "@/shared/lib/text-rules/texts";
import { FamilyMotif } from "../../../family-motif/family-motif";
import table from "../collector-card.de.json";
import { PictureSource, type PictureCreditView } from "../picture-source/picture-source";

const t = texts(table);

/**
 * The picture of a species on its collector card (US-POK-01, US-QS-32, SG-PHOTO-01 to SG-PHOTO-03): the shared 4:3 box
 * with the Wikipedia photo and its credit directly under it. The photo is a link to its source, not a copy (P-05). With no
 * photo, or one that fails to load, the silhouette of the plant family stands in. The caller decides which photo to show:
 * the front of an uncaught card passes none.
 */
export function CollectorPicture({
  card: c,
  src,
  credit,
}: {
  card: Card;
  src: string | null;
  /** The stored license and author of the photo (US-POK-03); without one the Wikipedia credit stands. */
  credit?: PictureCreditView | null;
}) {
  return (
    <CardPicture
      src={src}
      alt={t("card.imageAlt", { species: c.species })}
      placeholder={<FamilyMotif family={c.family} className="absolute top-0 left-0" />}
      credit={
        src === null ? undefined : (
          <PictureSource
            label={t("card.pictureCredit")}
            credit={credit}
            sourceUrl={c.sourceUrl}
            shown
            className="inline-flex min-h-11 items-center text-muted-foreground"
          />
        )
      }
    />
  );
}
