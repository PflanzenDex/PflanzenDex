// What waits on this device, named where the app could not start (US-QS-30): the shell and its banner are not there yet, and
// without the names the keeper would log the same again. Nothing shows while nothing of the signed-in account waits.
import { useSyncExternalStore } from "react";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { useOnline } from "@/shared/platform/browser/network";
import { onChange, storeVersion } from "../store";
import { currentSub } from "../state";
import { waitingText } from "../note";

export function WaitingNotice() {
  useSyncExternalStore(onChange, storeVersion);
  const online = useOnline();
  // No delivery runs here: it starts with the signed-in frame, so the text promises no retry of its own. Its look is that
  // of the offline note, which says the same thing on a page.
  const text = waitingText(currentSub(), false);
  return text ? <Banner variant={online ? "info" : "warning"}>{text}</Banner> : null;
}
