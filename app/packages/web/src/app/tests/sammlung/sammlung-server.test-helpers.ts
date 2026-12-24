import { vi } from "vitest";
import { EMPTY_DISTRIBUTION } from "../../../collection/insights/distribution-test-helpers";
import { answerCardRead } from "../../../collection/specimens/tests/cards-fake";
import { pokedexReadAnswer } from "../../../pokedex/pokedex-page/pokedex-reads-fake";
import { candidate, list } from "../../../wishlist/wishlist-page/wishlist-page.test-helpers";

/** A fake account and server of the Sammlung for its tests (US-QS-32): the real modes run against it. */
const response = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const card = (id: string, name: string) => ({
  id,
  name,
  speciesId: "a1",
  marker: null,
  speciesName: name,
  status: "plant" as const,
  location: null,
  lightZone: null,
  lightZoneSource: null,
  lightNeedUnknown: false,
  caughtAt: "2026-10-03",
  photo: null,
  lastMeasurement: null,
  treatment: null,
  moreTreatments: 0,
  provenance: null,
});

const phaseRow = (specimenId: string, name: string, phase: "dormancy" | "growth") => ({
  specimenId,
  name,
  speciesId: "a1",
  phase,
  locationId: null,
  targetLocationId: null,
  nextChange: { date: "2027-03-16", phase: "growth", days: 120 },
});

const caughtSpecies = (species: string, id: string) => ({
  species,
  speciesId: id,
  genus: species.split(" ")[0],
  chips: [],
  specimenCount: 1,
  caughtDate: { date: "2026-01-01", source: "caught_at" },
  germanName: null,
  familyLatin: null,
  familyGerman: null,
  genusSpeciesCount: null,
  source: null,
});

const comparisonRow = (speciesId: string, speciesName: string) => ({
  speciesId,
  speciesName,
  botanicalName: speciesName,
  familyGerman: null,
  familyLatin: null,
  zone: { id: "z2", name: "Zone 2", luxCeiling: 1, ppfd: 1, sortOrder: 1, daylight: false },
  wateringHint: null,
  substrate: null,
  pruning: null,
  successCriteria: null,
  difficulty: 1,
});

const device = {
  id: "e1",
  type: "Other",
  name: "Gießkanne",
  status: "active",
  manufacturer: null,
  model: null,
  productId: null,
  priceEur: null,
  boughtAt: null,
  note: null,
  lightZoneId: null,
  inOperationSince: null,
  checkIntervalDays: null,
  lastCheckedOn: null,
  lifetimeValue: null,
  lifetimeSource: null,
  supply: null,
  agentLink: null,
  assignedSpecimenId: null,
  assignedLocationId: null,
  diameterCm: null,
  heightCm: null,
  material: null,
  drainage: null,
};

const emptyHint = { text: "Keine offenen Kandidaten.", nextAction: "Erfasse einen Wunsch." };

/** What the server holds: two plants, two species, two wishes and one device, or nothing. */
function accountOf(filled: boolean) {
  const cards = filled ? [card("e1", "Bogenhanf"), card("e2", "Efeutute")] : [];
  const caught = filled
    ? [caughtSpecies("Dracaena trifasciata", "a1"), caughtSpecies("Epipremnum aureum", "a2")]
    : [];
  return {
    cards,
    phases: filled
      ? [phaseRow("e1", "Bogenhanf", "dormancy"), phaseRow("e2", "Efeutute", "growth")]
      : [],
    caught,
    rows: filled ? [comparisonRow("a1", "Bogenhanf"), comparisonRow("a2", "Efeutute")] : [],
    wishes: filled
      ? list([candidate(), candidate({ id: "w2", name: "Ficus", title: "Ficus" })])
      : list([], {}, emptyHint),
    equipment: filled ? [device] : [],
  };
}

function answer(account: ReturnType<typeof accountOf>, url: URL): Response | Promise<Response> {
  const path = url.pathname;
  const pokedex = pokedexReadAnswer(path, account.caught);
  if (pokedex !== undefined) return response(200, pokedex);
  const cards = answerCardRead(url, account.cards);
  if (cards) return cards;
  const answers: Record<string, unknown> = {
    "/locations": { locations: [] },
    "/care-phases": { phases: account.phases },
    "/specimens/archived": { archived: [] },
    "/specimens/distribution": EMPTY_DISTRIBUTION,
    "/specimens/difficulty": { rows: account.rows },
    "/wishes/candidates": account.wishes,
    "/wishes/bought": { bought: [], hint: { text: "Nichts gekauft.", nextAction: "x" } },
    "/wishes/discarded": { discarded: [], hint: { text: "Nichts verworfen.", nextAction: "x" } },
    "/equipment": { equipment: account.equipment },
    "/equipment/zones": { zones: [], unassigned: [] },
    "/equipment/lamps": { limit: null, lamps: [] },
    "/equipment/sensors": { sensors: [], specimens: [], locations: [] },
    "/equipment/needs": { needs: [] },
    "/equipment/recommendations": { recommendations: [] },
    "/equipment/wishes": { open: [], bought: [], discarded: [] },
    "/equipment/sharing": { shared: [] },
  };
  return response(200, answers[path] ?? {});
}

/** A server that answers for the account; while `down` it fails every request. */
export function stubServer(filled: boolean) {
  const state = { down: false };
  const account = accountOf(filled);
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>(async (url) =>
      state.down ? response(500, {}) : answer(account, new URL(String(url))),
    ),
  );
  return state;
}
