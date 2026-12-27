import { useId } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { X } from "lucide-react";
import { Button } from "./button";
import { FormBar } from "./form-bar";
import { FormBarHostContext, useBarHost } from "./form-bar.host";
import { TITLE_LOOK, TopBar } from "./top-bar";

// Catalog of the top bar of a sheet and a dialog (US-QS-32, SG-SHEET-04, DS-62, DS-66): the close control or "Abbrechen"
// at the leading edge, the title between, the confirming action at the trailing edge, the status line right under the bar.
// The title stays between the controls while it fits, and takes a row of its own under them when it does not (200 % text, 360 px).
function Bar(props: {
  title: string;
  actions?: boolean;
  readOnlyTitle?: boolean;
  status?: string | null;
  /** The name of the form: unique in the page, so a story with two bars has two distinct landmarks. */
  label?: string;
}) {
  const { host, bar } = useBarHost(
    () => undefined,
    (action) => action(),
  );
  const formId = useId();
  return (
    <FormBarHostContext.Provider value={host}>
      <div className="w-[22.5rem] max-w-full rounded-card bg-card p-4 text-foreground">
        <TopBar
          bar={bar}
          readOnlyTitle={props.readOnlyTitle === true}
          title={
            <h2 tabIndex={-1} className={TITLE_LOOK}>
              {props.title}
            </h2>
          }
          exit={
            <Button type="button" variant="ghost" size="icon" aria-label="Schließen">
              <X aria-hidden="true" className="size-5" />
            </Button>
          }
        />
        {props.actions ? (
          <form id={formId} aria-label={props.label ?? "Messung erfassen"}>
            <FormBar
              formId={formId}
              {...(props.status !== undefined ? { status: props.status } : {})}
            >
              Sichern
            </FormBar>
          </form>
        ) : null}
      </div>
    </FormBarHostContext.Provider>
  );
}

const meta = { title: "ui/TopBar", component: Bar } satisfies Meta<typeof Bar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A sheet without a form: the close control at the leading edge, the title in the middle, nothing at the trailing edge. */
export const Default: Story = { args: { title: "Details" } };

/** A form: "Abbrechen" and the confirming action are drawn into the bar by its `FormBar`; the close control gives way. */
export const WithFormActions: Story = { args: { title: "Messen", actions: true } };

/** The status line of the action stands right under the bar. */
export const WithStatus: Story = {
  args: { title: "Messen", actions: true, status: "Foto wird gespeichert …" },
};

/** A title that does not fit between the controls takes a row of its own and breaks a long word there. */
export const LongTitle: Story = {
  args: { title: "Kennzeichen der Pflanze Philodendron erubescens ändern", actions: true },
};

/** The variants of the title: drawn (`false`), or read to assistive technology only (`true`) in a window too short for it. */
export const AllVariants: Story = {
  args: { title: "Messen" },
  render: () => (
    <div className="flex flex-col gap-4">
      <Bar title="Messen" actions readOnlyTitle={false} label="Messung mit sichtbarem Titel" />
      <Bar title="Messen" actions readOnlyTitle label="Messung mit gelesenem Titel" />
    </div>
  ),
};
