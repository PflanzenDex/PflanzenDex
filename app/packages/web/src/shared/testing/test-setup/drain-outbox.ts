import { resetOutbox } from "../../platform/outbox/outbox";

/**
 * Empties the write buffer before the next test (US-QS-10): the entries live in the device storage and in the module for
 * the whole page, so they outlive the component that made them (US-QS-30). Unmount the tree first.
 */
export async function drainOutbox(): Promise<void> {
  window.localStorage.clear();
  await resetOutbox();
}
