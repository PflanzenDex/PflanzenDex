import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./button";
import { FormBar } from "./form-bar";
import { FormBarHostContext, useBarHost } from "./form-bar.host";
import { Sheet, SheetContent, SheetLoading, SheetTrigger } from "./sheet";

// Catalog of the Sheet states (TE-18): closed, open and loading.
const meta = { title: "ui/Sheet", component: Sheet } satisfies Meta<typeof Sheet>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * A sheet with a filter: its confirming action "Anwenden" is the trailing item of the top bar, "Abbrechen" the leading one
 * (SG-SHEET-04, DS-62); nothing below the content. The bar is what a container gives its forms (`useBarHost`).
 */
function FilterSheet(props: { trigger?: boolean }) {
  const { host, bar } = useBarHost(
    () => undefined,
    (action) => action(),
  );
  return (
    <Sheet {...(props.trigger ? {} : { defaultOpen: true })}>
      {props.trigger ? (
        <SheetTrigger asChild>
          <Button>Öffnen</Button>
        </SheetTrigger>
      ) : null}
      <SheetContent title="Filter" bar={bar}>
        <FormBarHostContext.Provider value={host}>
          <p className="m-0">Nur leichte Pflanzen zeigen.</p>
          <FormBar onConfirm={() => undefined}>Anwenden</FormBar>
        </FormBarHostContext.Provider>
      </SheetContent>
    </Sheet>
  );
}

export const Default: Story = { render: () => <FilterSheet trigger /> };

export const Open: Story = { render: () => <FilterSheet /> };

// The state while the chunk of the sheet is on its way (NFR-12, QG-U5): the centred status panel.
export const Loading: Story = { render: () => <SheetLoading /> };

// A content that is longer than 3/4 of the visible window: the sheet opens at 3/4 with a handle, and the content scrolls
// inside it under the fixed title (US-QS-15, SG-SHEET-02). The one picture of the heights (P-V).
export const TwoHeights: Story = {
  render: () => (
    <Sheet defaultOpen>
      <SheetContent title="Pflegehinweise">
        <ul className="flex flex-col gap-2">
          {Array.from({ length: 30 }, (_, index) => (
            <li key={index}>Hinweis {index + 1} zur Pflege dieser Pflanze.</li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  ),
};
