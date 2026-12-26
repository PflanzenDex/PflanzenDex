/** One counted fact per row, with the basis it is counted from (P-08): nothing is rated or compared (FR-ACH-04). */
export const FACTS = [
  ["speciesCaught", "fact.speciesCaught", "basis.speciesCaught"],
  ["cuttingsRooted", "fact.cuttingsRooted", "basis.cuttingsRooted"],
  ["treatmentsCompleted", "fact.treatmentsCompleted", "basis.treatmentsCompleted"],
  ["measurements", "fact.measurements", "basis.measurements"],
  ["handovers", "fact.handovers", "basis.handovers"],
  ["achievementsEarned", "fact.achievementsEarned", "basis.achievementsEarned"],
] as const;
