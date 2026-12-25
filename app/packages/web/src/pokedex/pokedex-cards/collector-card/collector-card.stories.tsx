import type { Meta, StoryObj } from "@storybook/react-vite";
import type { CollectorCard as Card } from "@pflanzendex/core";
import { MemoryRouter } from "react-router";
import { CollectorCard } from "./collector-card";
import { CollectorDetails } from "./collector-details/collector-details";

// The collector card (US-POK-01): an uncaught card shows the silhouette of its plant family, its page shows the photo.

/** A stand-in for the Wikipedia photo, so the story needs no network. */
const PHOTO =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'><rect width='4' height='3' fill='seagreen'/></svg>";

const card = (extra: Partial<Card> = {}): Card => ({
  number: 7,
  species: "Echinocactus grusonii",
  state: "missing",
  order: null,
  germanName: "Goldkugelkaktus",
  germanNameFull: "Goldkugelkaktus",
  summary: "Ein Kaktus aus Mexiko.",
  summaryLanguage: "de",
  genus: "Echinocactus",
  genusSpeciesCount: 6,
  speciesPoor: false,
  difficulty: 1,
  lightZone: 4,
  imageUrl: PHOTO,
  sourceUrl: "https://de.wikipedia.org/wiki/Goldkugelkaktus",
  family: "Cactaceae",
  caughtDate: null,
  specimenCount: 0,
  natureRarity: { iucn: null, occurrences: null, gbifKey: null, threatened: false },
  appRarity: null,
  ...extra,
});

/** A card in a column of a given width: the card page of a phone, and narrower (reflow, SG-BASE-01). */
function Column({ width, data }: { width: string; data: Card }) {
  return (
    <div className={width}>
      <CollectorCard card={data} />
    </div>
  );
}

const meta = {
  title: "pokedex/CollectorCard",
  component: CollectorCard,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <div className="p-4">
          <Story />
        </div>
      </MemoryRouter>
    ),
  ],
  args: { card: card() },
} satisfies Meta<typeof CollectorCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Uncaught: Story = {};

export const CaughtWithPhoto: Story = {
  args: {
    card: card({ state: "caught", caughtDate: { date: "2026-03-12", source: "caught_at" } }),
  },
};

export const CaughtWithoutPhoto: Story = {
  args: {
    card: card({
      species: "Ficus benjamina",
      germanName: "Birkenfeige",
      germanNameFull: "Birkenfeige",
      family: "Moraceae",
      state: "caught",
      imageUrl: null,
      sourceUrl: null,
      caughtDate: { date: null, source: "unknown" },
    }),
  },
};

export const NarrowCards: Story = {
  render: (args) => (
    <div className="flex flex-col items-start gap-4">
      {["w-75", "w-45", "w-35"].map((width) => (
        <Column key={width} width={width} data={args.card} />
      ))}
    </div>
  ),
};

export const PageOfMoreUncaught: Story = {
  render: (args) => <CollectorDetails card={args.card} />,
};
