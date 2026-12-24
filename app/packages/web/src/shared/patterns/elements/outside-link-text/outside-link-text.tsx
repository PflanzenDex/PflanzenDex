import { ExternalLink } from "lucide-react";

/** A last word up to this length stays whole beside the icon; a longer one, such as a host, may break (starting value). */
const WHOLE_WORD = 16;
/** The end of a longer last word, which stays with the icon. */
const WORD_END = 4;

/**
 * The text of a link to an outside page, with the lucide external-link icon after it (SG-PHOTO-04). The text and the icon
 * are one run of inline text, and the end of the text and the icon never break apart, so the icon never stands alone on a
 * line. That end is the last word; of a long one (a host) it is the last characters only, so the rest still wraps inside
 * itself where the line allows it (`overflow-wrap: anywhere`) and nothing runs over its box. One element, so a flex link
 * keeps it together.
 */
export function OutsideLinkText({ text }: { text: string }) {
  const word = text.lastIndexOf(" ") + 1;
  const cut = text.length - word > WHOLE_WORD ? text.length - WORD_END : word;
  return (
    <span>
      {text.slice(0, cut)}
      <span className="whitespace-nowrap">
        {text.slice(cut)}
        <ExternalLink aria-hidden="true" className="ml-1 inline size-5 align-text-bottom" />
      </span>
    </span>
  );
}
