import { GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { layerOpenerId, useLayer } from "@/shared/patterns/responsive/layer-sheet/use-layer";

/**
 * One row of a zone or a location (US-QS-19, US-QS-32): the name and one line of facts. The whole row opens the layer of the
 * entry and shows a chevron (SG-TOUCH-02); there is no button inside it. It is a button, not a link, because the layer
 * needs the element that opened it, so the focus returns to the row when the layer closes (US-QS-15). Deleting is not on
 * the row; it lives in the layer (US-LIC-05, P-10).
 */
export function LightRow(props: { name: string; meta: string; layer: string }) {
  const { openLayer } = useLayer(props.layer);
  return (
    <GroupedRow
      bare
      haspopup="dialog"
      title={props.name}
      meta={props.meta}
      onClick={(event) => openLayer(event.currentTarget)}
    />
  );
}

/**
 * The last row of a section: the way to a new zone or location (SG-HEAD-05: a page with two kinds of entry has no "+"). The
 * whole row opens the form as a sheet. Its id finds it again, so the focus returns to it when the sheet closes (US-QS-15).
 */
export function AddRow(props: { title: string; layer: string }) {
  const { openLayer, open } = useLayer(props.layer);
  return (
    <GroupedRow
      id={layerOpenerId(props.layer)}
      haspopup="dialog"
      expanded={open}
      title={props.title}
      onClick={(event) => openLayer(event.currentTarget)}
    />
  );
}
