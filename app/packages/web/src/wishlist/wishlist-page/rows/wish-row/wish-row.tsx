import type { Candidate } from "@pflanzendex/core";
import { zoneLabel } from "@pflanzendex/core";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { useObjectPhoto } from "@/shared/lists/object-row/use-object-photo";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { germanNameOf, SCIENTIFIC } from "@/shared/species-name/species-name";
import { wishAddress } from "@/shared/patterns/navigation/navigation/navigation";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { texts } from "@/shared/lib/text-rules/texts";
import { isPlainHttps } from "../../../schemas";
import table from "../../../wishlist.de.json";

const t = texts(table);

/**
 * The path of a wish's stored picture (US-WUN-04): only a stored copy of a plain https address is shown, the same rule as the
 * page of the wish (P-05). `undefined` keeps the drawn placeholder.
 */
function storedPicturePath(c: Candidate): string | undefined {
  const image = c.image;
  return image?.stored && isPlainHttps(image.url)
    ? `/wishes/${encodeURIComponent(c.id)}/image`
    : undefined;
}

/** The title: the German name upright; without one the scientific name in italics, once (SG-TYPE-08, Q-76). No rank number in it (F-0161). */
function titleOf(c: Candidate) {
  const german = germanNameOf(c.name, c.german);
  return german ?? <i className={SCIENTIFIC}>{c.name}</i>;
}

/**
 * The line that says why the wish stands where it stands (F-0161, F-0162, P-09): the zone and the room in it. The thinnest
 * zone has "am meisten Platz", a zone as full as all the others says so; any other zone shows its stock, which is a fact and no
 * claim. A wish without a zone says it is unknown (P-08); a zone outside zones 2 to 4 keeps the text of the list.
 */
export function reasonOf(c: Candidate): string {
  if (c.priority.kind === "zone_unknown" || c.zone === null)
    return c.priority.kind === "zone_outside" ? c.zoneText : t("row.zoneUnknown");
  const zone = zoneLabel(c.zone.name, { inLine: true });
  if (c.priority.kind === "thinnest") return `${zone} · ${t("row.reason.thinnest")}`;
  if (c.priority.kind === "tie") return `${zone} · ${t("row.reason.tie")}`;
  return c.zoneText;
}

/**
 * The meta line: the reason of the rank; with a German name the scientific name leads it, so the name reads in the order it
 * shows (WCAG 2.5.3, US-QS-32).
 */
function metaOf(c: Candidate, duplicate: boolean) {
  // Another wish has the same name once folded: the row says so, and the page of the wish has the way to repair it (FR-WUN-06).
  const reason = duplicate ? `${reasonOf(c)} · ${t("row.duplicate")}` : reasonOf(c);
  if (germanNameOf(c.name, c.german) === null) return reason;
  return (
    <>
      <i className={SCIENTIFIC}>{c.name}</i>
      {` · ${reason}`}
    </>
  );
}

/**
 * A wish in the list (US-QS-22, US-QS-32, F-0161, SG-LIST-03): one object row with its thumbnail (the stored picture, else the
 * drawn placeholder), the name as its title, the reason of the rank as its meta line and the chevron. Choosing the row pushes
 * the page of the wish (`/collection/wish/<id>`, F-0163), where "Gekauft" and "Wunsch verwerfen" are; the row itself has no
 * button, no rank number and no difficulty.
 */
export function WishRow(props: {
  c: Candidate;
  /** How the stored picture is fetched privately (US-WUN-04, P-05). */
  access: PhotoAccess;
  /** Another open wish has this name once folded (FR-WUN-06): the meta line says it. */
  duplicate?: boolean;
}) {
  const { c, access } = props;
  const [ref, src] = useObjectPhoto(access, storedPicturePath(c));
  return (
    <div data-priority={c.priority.kind} className="min-w-0">
      <ObjectRow
        rootRef={ref}
        src={src}
        title={titleOf(c)}
        meta={metaOf(c, props.duplicate === true)}
        to={wishAddress(c.id)}
        linkState={pushedState()}
      />
    </div>
  );
}
