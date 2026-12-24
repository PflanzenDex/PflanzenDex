import type { Candidate } from "@pflanzendex/core";
import { metaParts } from "@/shared/lists/grouped-list/row-parts/row-parts.meta";
import { OutsideLinkText } from "@/shared/patterns/elements/outside-link-text/outside-link-text";
import { texts } from "@/shared/lib/text-rules/texts";
import { isPlainHttps } from "../../schemas";
import table from "../../wishlist.de.json";

const t = texts(table);

/** The source and the license of the picture as one line (US-WUN-04), for the large view; an unknown license says so (P-08). */
export const sourceLineOf = (image: Candidate["image"]): string =>
  image
    ? `${t("picture.source", { source: image.source })} · ${t("picture.license", { license: image.license ?? t("card.unknown") })}`
    : "";

/** The host of an https address, or `null` where it is none (a typed address can be anything). */
const hostOf = (address: string): string | null => {
  try {
    return new URL(address).host;
  } catch {
    return null;
  }
};

/**
 * The credit of a picture (US-WUN-04, F-0163): the source as the keeper or the catalog named it, the host of the address as
 * a link to the full address, and the license (an unknown one says so, P-08). Each is one part of the line, so the line breaks
 * between them and a long host breaks inside its part and never runs over the card (SG-TYPE-05, `[overflow-wrap:anywhere]`).
 * The link carries the external-link icon (SG-PHOTO-04), opens in a new tab and sends no referrer: the address is a
 * third-party host, followed on purpose (P-05). A picture without a plain https address shows the source as text only.
 */
export function SourceCredit({ image }: { image: NonNullable<Candidate["image"]> }) {
  const host = isPlainHttps(image.url) ? hostOf(image.url) : null;
  return (
    <p className="m-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
      {metaParts(
        <>
          {`${t("picture.source", { source: image.source })} · `}
          {host ? (
            <a
              href={image.url}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
              aria-label={t("picture.credit.open", { host })}
              className="text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <OutsideLinkText text={host} />
            </a>
          ) : null}
          {host ? " · " : ""}
          {t("picture.license", { license: image.license ?? t("card.unknown") })}
        </>,
      )}
    </p>
  );
}
