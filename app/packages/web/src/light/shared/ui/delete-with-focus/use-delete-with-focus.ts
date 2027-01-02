import { useEffect, useRef, useState } from "react";
import { returnFocus } from "@/shared/platform/routing/route-focus/view-start";
import type { ApiError } from "../../light-api/light-api";

/**
 * The delete of a zone or a location with its focus (SG-BASE-01, issue 2465): the entry leaves its list and the row that
 * opened the layer goes with it, so the layer has no opener to return the focus to and it would fall to the body. The layer
 * leaves with its entry; then the focus goes to the start of the view (`returnFocus`: its heading), and only when nothing
 * else holds it. A refused delete leaves the layer and the focus where they are. `running` is the write of the button
 * (`writing`, US-QS-32).
 */
export function useDeleteWithFocus(onDelete: () => Promise<ApiError | null>) {
  const deleting = useRef(false);
  const [running, setRunning] = useState(false);
  useEffect(
    () => () => {
      if (deleting.current) returnFocus(null);
    },
    [],
  );
  const remove = () => {
    deleting.current = true;
    setRunning(true);
    return onDelete().then((f) => {
      deleting.current = f === null;
      setRunning(false);
      return f;
    });
  };
  return { remove, running };
}
