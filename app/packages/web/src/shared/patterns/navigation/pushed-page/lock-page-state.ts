import { LOCK_ORIGIN } from "../lock-origin";
import { pushedState } from "./pushed-page";

/** The state of a link to a lock view; `from` is the pathname and search of the page that holds the link. */
export const lockPageState = (from: string) => pushedState({ [LOCK_ORIGIN]: from });
