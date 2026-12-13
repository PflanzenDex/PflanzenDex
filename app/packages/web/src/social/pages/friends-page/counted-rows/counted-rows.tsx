import { UndoRow } from "@/shared/feedback/undo-row/undo-row";
import { GroupedList } from "@/shared/lists/grouped-list/grouped-list";
import { texts } from "@/shared/lib/text-rules/texts";
import { nameOf } from "../../../parts/request-list/request-list";
import {
  LayerCountRow,
  countMeta,
  newsMeta,
  requestsMeta,
  type TileCount,
} from "../friend-tiles/friend-tiles";
import type { RequestUndo } from "../use-request-undo";
import table from "../../../social.de.json";

const tx = texts(table);

/**
 * The counted rows on top (issue 2419): the requests that wait for my answer and the new plants of friends; each opens its
 * layer. Above the requests row stand the results of the undo window (US-SOZ-02 SR-9, SR-11): "Gesendet · Rückgängig" after a
 * send, the name of a withdrawn request after a withdraw. A result is a row of its own, so its undo button is not nested in
 * the row that opens the layer.
 */
export function CountedRows(props: {
  requests: TileCount;
  sent: number;
  news: TileCount;
  requestUndo: RequestUndo;
}) {
  const { requestUndo } = props;
  return (
    <GroupedList>
      {requestUndo.undo.held.map((h) => (
        <li key={h.key} className="px-4 py-3">
          <UndoRow
            result={h.result}
            subject={tx("outgoing.to", { name: nameOf(h.item.otherName) })}
            onUndo={h.undoable ? () => requestUndo.withdraw(h.item, h.index) : undefined}
            busy={requestUndo.busy}
          />
        </li>
      ))}
      <LayerCountRow
        id="requests"
        name={tx("layers.requests")}
        meta={countMeta(props.requests, (n) => requestsMeta(n, props.sent))}
      />
      <LayerCountRow id="news" name={tx("layers.news")} meta={countMeta(props.news, newsMeta)} />
    </GroupedList>
  );
}
