import { cn } from "@/shared/lib/utils";
import { texts } from "@/shared/lib/text-rules/texts";
import { SourceLink } from "../sources-row/sources-row";
import { WikipediaSource } from "../wikipedia-source/wikipedia-source";
import table from "../collector-card.de.json";

const t = texts(table);

/** Source, license and author of a stored catalog picture (US-POK-03), the shape the cards carry. */
export interface PictureCreditView {
  /** The file page on Wikimedia Commons. */
  readonly fileUrl: string;
  /** The license id, for example "CC-BY-SA-4.0". */
  readonly license: string;
  /** `null` = unknown (P-08). */
  readonly author: string | null;
}

/** The file page is a page of Commons and https; anything else is no credit link (a link never leads off Wikimedia). */
const FILE_PAGE = "https://commons.wikimedia.org/wiki/File:";

/**
 * The license as people write it: "CC-BY-SA-4.0" reads "CC BY-SA 4.0", "CC0-1.0" reads "CC0 1.0", a ported one keeps its
 * place ("CC BY-SA 3.0 DE") and public domain reads in the keeper's words.
 */
export const licenseName = (id: string): string =>
  id === "PD"
    ? t("credit.publicDomain")
    : id
        .replace(/^CC-/, "CC ")
        .replace(/-(\d)/, " $1")
        .replace(/(\d)-([A-Z]{2,3})$/, "$1 $2");

/**
 * The credit of a card picture (US-POK-03, FR-POK-07, SG-PHOTO-03, SG-PHOTO-04): where the picture has a stored license, the
 * link names its author, its license and the Commons file page, with the external-link icon after its last word. Where it has
 * none (a picture of the taxonomy build, whose license is not known), the credit stays the link to the Wikipedia article as
 * before (`WikipediaSource`): no license is claimed that nobody stated (P-08). Without any link and without a picture: nothing.
 */
export function PictureSource(props: {
  label: string;
  credit: PictureCreditView | null | undefined;
  sourceUrl: string | null;
  shown: boolean;
  className?: string;
}) {
  const { credit } = props;
  if (credit == null || !credit.fileUrl.startsWith(FILE_PAGE))
    return (
      <WikipediaSource
        label={props.label}
        sourceUrl={props.sourceUrl}
        shown={props.shown}
        {...(props.className === undefined ? {} : { className: props.className })}
      />
    );
  const license = licenseName(credit.license);
  const text =
    credit.author === null
      ? t("credit.noAuthor", { label: props.label, license })
      : t("credit.withAuthor", { label: props.label, author: credit.author, license });
  return (
    <SourceLink
      href={credit.fileUrl}
      name={text}
      className={cn("text-sm underline", props.className)}
    />
  );
}
