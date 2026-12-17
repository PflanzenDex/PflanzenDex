import type { ReactNode } from "react";
import type { BoughtWish } from "@pflanzendex/core";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { useObjectPhoto } from "@/shared/lists/object-row/use-object-photo";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";
import { speciesLines } from "@/shared/species-name/species-name.lines";
import { pushedState } from "@/shared/patterns/navigation/pushed-page/pushed-page";
import { storedPicturePath } from "../../schemas";

/** What a row of "Gekauft" or "Verworfen" reads of a wish: the two lines of the name and the picture. */
export type HistoryWish = Pick<BoughtWish, "id" | "name" | "german" | "image">;

/**
 * One wish in "Gekauft" or "Verworfen" (US-QS-32, issue 1945, SG-LIST-03): an object row with the thumbnail of the wish (its stored
 * picture, else the drawn placeholder), the name by the one rule of SG-TYPE-08 and one meta line. The data holds no date of the
 * purchase or of the decision, so none is shown (P-08); `extra` adds one known fact to the meta line ("Pflanze angelegt"). With
 * `to` the whole row opens that page and shows the chevron; with `action` its one trailing element is that action, which
 * stands beside the row and never inside it.
 */
export function HistoryRow(props: {
  wish: HistoryWish;
  /** How the stored picture is fetched privately (US-WUN-04, P-05). */
  access: PhotoAccess;
  extra?: string | undefined;
  /** The row opens this page (the plant a purchase became). */
  to?: string | undefined;
  action?: ReactNode;
}) {
  const { wish, access } = props;
  const [ref, src] = useObjectPhoto(access, storedPicturePath(wish.id, wish.image));
  const { title, meta } = speciesLines(wish.name, wish.german, props.extra);
  return (
    <ObjectRow
      rootRef={ref}
      src={src}
      title={title}
      meta={meta}
      to={props.to}
      linkState={props.to === undefined ? undefined : pushedState()}
      action={props.action}
    />
  );
}
