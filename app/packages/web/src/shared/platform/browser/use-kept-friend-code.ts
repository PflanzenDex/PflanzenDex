import { useSyncExternalStore } from "react";
import { keptFriendCode, subscribeFriendCode } from "./friend-link";

/** The code of an opened invitation link that this browser session keeps, or `null` (US-SOZ-01 IL-7, IL-8). */
export const useKeptFriendCode = (): string | null =>
  useSyncExternalStore(subscribeFriendCode, keptFriendCode, () => null);
