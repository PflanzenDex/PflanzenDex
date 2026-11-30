/**
 * The name a friend sees for a specimen whose species is still a private catalog proposal (FR-BES-11, US-SOZ-04, owner
 * decision d-198, issue 2714). The stored name holds the proposal's species name and a marker, so it never leaves the
 * account (P-05); the species is unknown to friends, and so is the name of the specimen.
 */
export const UNKNOWN_SPECIES_NAME = "unbekannte Art";

/**
 * The one rule for the name of a specimen that leaves the account (US-SOZ-04, DM-BES-03): the fixed text
 * `UNKNOWN_SPECIES_NAME` while the species is not approved (`approvedSpeciesName` is `null`), else the species name alone
 * when the specimen has a marker (the marker is part of the stored name and never shared), else the stored name. Friend
 * outputs that carry the name of a specimen take it from here (the shared view, its preview, the exchange of offers).
 */
export function sharedSpecimenName(
  stored: { readonly name: string; readonly marker: string | null },
  approvedSpeciesName: string | null,
): string {
  if (approvedSpeciesName === null) return UNKNOWN_SPECIES_NAME;
  return stored.marker !== null ? approvedSpeciesName : stored.name;
}
