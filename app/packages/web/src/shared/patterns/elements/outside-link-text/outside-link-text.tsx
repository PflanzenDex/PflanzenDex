import { ExternalLink } from "lucide-react";

/**
 * The text of a link to an outside page, with the lucide external-link icon after it (SG-PHOTO-04). The text and the icon
 * are one run of inline text, and the last word and the icon never break apart, so the icon follows the end of a wrapped
 * text and never stands alone on a line. One element, so a flex link keeps it together.
 */
export function OutsideLinkText({ text }: { text: string }) {
  const cut = text.lastIndexOf(" ");
  return (
    <span>
      {text.slice(0, cut + 1)}
      <span className="whitespace-nowrap">
        {text.slice(cut + 1)}
        <ExternalLink aria-hidden="true" className="ml-1 inline size-5 align-text-bottom" />
      </span>
    </span>
  );
}
