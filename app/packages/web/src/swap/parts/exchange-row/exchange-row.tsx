import type { ReactNode } from "react";
import { ObjectRow } from "@/shared/lists/object-row/object-row";
import { useObjectPhoto } from "@/shared/lists/object-row/use-object-photo";
import type { PhotoAccess } from "@/shared/platform/browser/use-stored-photo";

/** The thumbnail source of a row: the access to the photo store and the path of the picture; without a path the drawn placeholder shows. */
export type RowPhoto = { readonly access: PhotoAccess; readonly path: string | undefined };

/**
 * One row of the exchange (US-QS-32, issue 2050, SG-LIST-03): a thumbnail, one title, one meta line and at most one trailing
 * element; the whole row opens the page of the offer or of the request. It is the same row for my offers, the offers of
 * friends, the requests and the history, so the four lists look alike.
 */
export function ExchangeRow(props: {
  to: string;
  title: ReactNode;
  meta: ReactNode;
  trailing?: ReactNode;
  /** Where the picture comes from; a row without one (the data holds no photo path) shows the drawn placeholder (SG-PHOTO-02). */
  photo?: RowPhoto;
}) {
  const [ref, src] = useObjectPhoto(props.photo?.access, props.photo?.path);
  return (
    <ObjectRow
      rootRef={ref}
      to={props.to}
      src={src}
      title={props.title}
      meta={props.meta}
      trailing={props.trailing}
    />
  );
}
