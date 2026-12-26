import type { Meta, StoryObj } from "@storybook/react-vite";
import { GroupedList, GroupedRow } from "@/shared/lists/grouped-list/grouped-list";
import { withRouter } from "@/shared/testing/story-frame/story-frame";
import { CardSection } from "../card-more/card-more";
import { CardPage } from "./card-page";

// Catalog of the page of the details of a card ("Mehr", US-QS-32): a page of its own under the header with the chevron and
// the one h1, no card around the sections; the sections sit one level below the title. Light and dark come from the theme toolbar.
const meta = {
  title: "data-display/CardPage",
  component: CardPage,
  decorators: [withRouter],
  args: {
    tab: "collection",
    embedded: false,
    title: "Monstera deliciosa",
    status: "ready",
    errorText: undefined,
    onRetry: () => undefined,
    loadingText: "Sammlerkarte wird geladen …",
    gone: {
      title: "Diese Karte gibt es nicht",
      description: "Die Art hat keine Sammlerkarte, oder die Adresse stimmt nicht.",
    },
    children: null,
  },
} satisfies Meta<typeof CardPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const sections = (
  <>
    <CardSection title="Beschreibung">
      <p className="m-0 text-sm">
        Große, tief eingeschnittene Blätter, die mit dem Alter Löcher bekommen.
      </p>
    </CardSection>
    <CardSection title="Quellen">
      <a
        href="https://de.wikipedia.org/wiki/Monstera_deliciosa"
        className="inline-flex min-h-11 items-center text-sm underline"
      >
        Wikipedia (CC BY-SA)
      </a>
    </CardSection>
  </>
);

export const Collection: Story = { args: { children: sections } };
export const Discover: Story = { args: { tab: "discover", children: sections } };
/** Beside the list, from 1024 px: the name is a level-2 heading, and a grouped list shows flat rows on the card. */
export const Embedded: Story = {
  args: {
    embedded: true,
    children: (
      <>
        {sections}
        <CardSection title="Merkmale">
          <GroupedList>
            <GroupedRow title="Gattung" value="28 Arten" />
            <GroupedRow title="Lichtzone" value="3" />
          </GroupedList>
        </CardSection>
      </>
    ),
  },
};
export const Loading: Story = { args: { status: "pending", title: "Karte" } };
/** A species without a card says so and offers the way back (SG-NAV-09, P-10). */
export const Gone: Story = { args: { children: null, title: "Karte" } };
