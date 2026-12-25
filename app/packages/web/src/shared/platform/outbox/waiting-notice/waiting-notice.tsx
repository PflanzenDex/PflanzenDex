// What waits on this device, named where the app could not start (US-QS-30): the shell and its banner are not there yet, and
// without the names the keeper would log the same again. Nothing shows while nothing of the signed-in account waits.
import { useSyncExternalStore } from "react";
import { Banner } from "@/shared/patterns/states/banner/banner";
import { onChange, storeVersion } from "../store";
import { currentSub } from "../state";
import { waitingText } from "../note";

export function WaitingNotice() {
  useSyncExternalStore(onChange, storeVersion);
  // No delivery runs here: it starts with the signed-in frame, so the text promises no retry of its own.
  const text = waitingText(currentSub(), false);
  return text ? <Banner variant="info">{text}</Banner> : null;
}
