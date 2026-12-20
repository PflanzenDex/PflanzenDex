// German texts of the swap notice (US-SOZ-12, issue 3000). The offer words are the offer kinds of the exchange
// ("Steckling", "Pflanze", "Ableger", US-SOZ-09). The notice names the requester and the species only (P-05). The
// sentence has no article before the species: "Anna möchte deinen Ableger (Monstera)." for every kind (owner decision
// 2026-12-19).
export const SWAP_NOTICE_TEXTS = {
  someone: "Ein Freund",
  wants: "möchte",
  offer: {
    cutting: "deinen Steckling",
    plant: "deine Pflanze",
    offshoot: "deinen Ableger",
  },
  /** The kinds in the count, in the plural. */
  kinds: {
    cutting: "Stecklinge",
    plant: "Pflanzen",
    offshoot: "Ableger",
  },
  /** "<n> neue Anfragen für deine <kinds>." */
  count: "neue Anfragen für deine",
  and: "und",
  nextAction: "Antworte unter „Anfragen“ in der Tauschbörse.",
} as const;
