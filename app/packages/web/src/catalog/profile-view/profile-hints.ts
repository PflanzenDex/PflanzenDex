import { DECISION_STATUS_REJECTED, speciesHints, type Species } from "@pflanzendex/core";

/**
 * The amber hints of the profile (P-09). A rejected proposal gets none about its rejection: the reason is a neutral fact in
 * the header and the next step is its filled action (SG-COLOR-04, SG-BTN-02). The hints are read for the species as if it
 * were approved by someone else, which leaves only the hints that hold for every status (the epithet). The status is the
 * literal "reviewed": core does not export `DECISION_STATUS_REVIEWED` from its root.
 */
export function profileHints(species: Species) {
  return speciesHints(
    species.reviewStatus === DECISION_STATUS_REJECTED
      ? { ...species, reviewStatus: "reviewed", own: false }
      : species,
  );
}
