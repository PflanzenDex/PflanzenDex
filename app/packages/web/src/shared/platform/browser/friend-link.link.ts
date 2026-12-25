import { FRAGMENT } from "./friend-link";

/**
 * The link of a friend code (US-SOZ-01 IL-2): the builder is stateless, so it sits apart from the kept code in `friend-link.ts`
 * and the start chunk does not carry it (DS-08). The fragment name is the one `keepFriendLink` reads there.
 */

/** The page a link opens: "Freunde". */
export const FRIEND_LINK_PATH = "/friends";

/** The link of a code on the app address `origin`: the code only in the fragment, none in the path or the query (IL-2). */
export const friendLinkFor = (origin: string, code: string): string =>
  `${origin}${FRIEND_LINK_PATH}#${FRAGMENT}=${encodeURIComponent(code.replace(/[\s-]/g, ""))}`;
