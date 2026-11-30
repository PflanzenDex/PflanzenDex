/**
 * The name a friend sees for a specimen whose species is still a private catalog proposal (FR-BES-11, US-SOZ-04, owner
 * decision d-198, issue 2714). The stored name holds the proposal's species name and a marker, so it never leaves the
 * account (P-05); the species is unknown to friends, and so is the name of the specimen.
 */
export const UNKNOWN_SPECIES_NAME = "unbekannte Art";

/**
 * The one rule for the name of a specimen that leaves the account (US-SOZ-04, DM-BES-03): the name of its approved species,
 * else the fixed text `UNKNOWN_SPECIES_NAME`. The stored name is never read: it was derived from the species name when the
 * specimen was created (with the marker, if any), so it can still hold the name of a proposal that a reviewer merged into
 * an approved species or corrected before approving it (US-BES-10), and the marker is never shared. Friend outputs that
 * carry the name of a specimen take it from here (the shared view, its preview, the exchange of offers).
 */
export function sharedSpecimenName(approvedSpeciesName: string | null): string {
  return approvedSpeciesName ?? UNKNOWN_SPECIES_NAME;
}
