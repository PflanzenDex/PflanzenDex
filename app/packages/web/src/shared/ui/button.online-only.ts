import { useOnline } from "@/shared/platform/browser/network";
import { offlineReason } from "./button.network-gate";

/**
 * For an act with no control to show as inactive (a swipe, a key, a card's flight): runs it with the network, else says why
 * nothing happens (US-QS-30).
 */
export function useOnlineOnly(announce: ((text: string) => void) | undefined) {
  const online = useOnline();
  return (run: () => void) => (online ? run() : announce?.(offlineReason));
}
