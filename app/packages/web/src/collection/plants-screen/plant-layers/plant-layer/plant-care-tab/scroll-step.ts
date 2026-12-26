/** The sections of the tab that an address of the former parts (`&teil=`) can name. */
export type ScrollTarget = "profil" | "umtopfen";

/**
 * One step of the scroll to a section of "Pflege" by its address part (`&teil=profil|umtopfen`, issue 1889, Q11): it scrolls once
 * for an address, not on every change of what the page offers. `state` is the part that was scrolled to (or `null`); the step
 * returns the section to scroll to now, if any, and the new state. "Umtopfen" waits until the page offers it; an address without
 * a known part resets the memory, so a later address scrolls again.
 */
export function scrollStep(
  state: string | null,
  part: string | null,
  umtopfenOffered: boolean,
): { target: ScrollTarget | null; state: string | null } {
  if (part !== "profil" && part !== "umtopfen") return { target: null, state: null };
  if (state === part) return { target: null, state };
  if (part === "umtopfen" && !umtopfenOffered) return { target: null, state };
  return { target: part, state: part };
}
