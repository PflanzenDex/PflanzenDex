// The entries the server refused (US-QS-30, P-10): each named with the reason until the keeper dismisses it, also after a
// restart. The record stays on the device until then.
import { useSyncExternalStore } from "react";
import { errorText } from "@/shared/lib/error-text";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { FRIEND_LINK, list, onChange, remove, storeVersion } from "../store";
import { currentSub } from "../state";
import { bare, ui } from "../note";

export function RefusedNotices() {
  useSyncExternalStore(onChange, storeVersion);
  const sub = currentSub();
  const refused = sub === undefined ? [] : list(sub).filter((e) => e.refused);
  return (
    <>
      {refused.map(({ id, label, refused: code = "" }) => (
        <Banner key={id} variant="error" onDismiss={() => remove(id)}>
          {code === FRIEND_LINK
            ? ui("friendLink")
            : ui("refusedEntry", {
                text: bare(label),
                reason: code === "outbox.expired" ? ui("expired") : errorText(code),
              })}
        </Banner>
      ))}
    </>
  );
}
