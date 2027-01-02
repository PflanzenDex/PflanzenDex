import { beforeEach, describe, expect, it } from "vitest";
import type { Species } from "../../catalog";
import { InMemorySpecimens, SpeciesStub, testSpecies } from "../../collection/shared/test-helpers";
import { pokedexOwnership } from "../index";

const MONSTERA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ALBO = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const THAI = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TAKEN_BACK = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const parent = { id: MONSTERA, latinName: "Monstera deliciosa" };
const linked = (id: string, latinName: string, extra: Partial<Species> = {}) => ({
  species: testSpecies(id, {
    latinName,
    germanName: null,
    cultivar: "x",
    parentSpecies: parent,
    ...extra,
  }),
});
const species = new SpeciesStub([
  { species: testSpecies(MONSTERA, { latinName: parent.latinName, germanName: "Fensterblatt" }) },
  // Its own name uses a synonym epithet of the species.
  linked(ALBO, "Monstera borsigiana 'Albo'"),
  linked(THAI, "Monstera deliciosa 'Thai Constellation'", { germanName: "Thai" }),
  linked(TAKEN_BACK, "Monstera deliciosa 'Alt'", { reviewStatus: "proposal" }),
]);
const TZ = "Europe/Berlin";
let specimens: InMemorySpecimens;
let n = 0;

const add = async (speciesId: string, caughtAt: string | null = null, archived = false) => {
  n += 1;
  const r = await specimens.create("anna", {
    speciesId,
    name: `Pflanze ${n}`,
    marker: null,
    locationId: null,
    caughtAt,
  });
  if (typeof r === "string") throw new Error(r);
  const i = specimens.rows.findIndex((z) => z.id === r.id);
  const row = specimens.rows[i];
  if (archived && row) specimens.rows[i] = { ...row, status: "archived" };
};

const owned = () => pokedexOwnership({ specimens, species }, "anna", TZ);

beforeEach(() => {
  specimens = new InMemorySpecimens();
});

describe("US-VAR-02 a specimen of a linked cultivar entry counts for its species", () => {
  it("catches the species it is linked to, whatever its own name says", async () => {
    await add(ALBO, "2026-05-02");
    const r = await owned();
    expect(r.caught).toHaveLength(1);
    expect(r.caught[0]).toMatchObject({
      species: "Monstera deliciosa",
      speciesId: MONSTERA,
      germanName: "Fensterblatt",
      chips: ["'Albo'"],
      specimenCount: 1,
      caughtDate: { date: "2026-05-02", source: "caught_at" },
    });
    expect(r.unidentified).toEqual([]);
  });

  it("names the cultivar as a card of its own under the species, with its count and caught date", async () => {
    await add(THAI, "2026-05-02", true);
    await add(THAI, "2026-07-01");
    await add(MONSTERA, "2026-03-01");
    const [card] = (await owned()).caught;
    expect(card?.specimenCount).toBe(2);
    expect(card?.cultivars).toEqual([
      {
        speciesId: THAI,
        latinName: "Monstera deliciosa 'Thai Constellation'",
        germanName: "Thai",
        specimenCount: 1,
        caughtDate: { date: "2026-05-02", source: "caught_at" },
      },
    ]);
    expect(card?.caughtDate.date).toBe("2026-03-01");
  });

  it("orders several cultivar cards of one species by their name", async () => {
    await add(THAI);
    await add(ALBO);
    const [card] = (await owned()).caught;
    expect(card?.cultivars?.map((c) => c.speciesId)).toEqual([ALBO, THAI]);
  });

  it("shows no card for a cultivar entry without an active specimen", async () => {
    await add(THAI, null, true);
    await add(MONSTERA);
    const [card] = (await owned()).caught;
    expect(card).not.toHaveProperty("cultivars");
  });

  it("counts a taken-back cultivar entry for its species, without a card", async () => {
    await add(TAKEN_BACK);
    const [card] = (await owned()).caught;
    expect(card?.species).toBe("Monstera deliciosa");
    expect(card).not.toHaveProperty("cultivars");
  });
});
