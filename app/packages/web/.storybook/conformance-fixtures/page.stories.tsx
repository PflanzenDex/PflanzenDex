import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect, useState } from "react";
import { Skeleton, SkeletonGroup } from "@/shared/ui/skeleton";

/** Longer than the quiet time of the check (250 ms) at the first sizes, so a check that does not wait takes the placeholders. */
const LATE_MS = 1500;

type Args = {
  padding: number;
  /** `late`: placeholders, then the content. `stuck`: placeholders for ever. `shown`: a state that shows them on purpose. */
  loading: "none" | "late" | "stuck" | "shown";
};

function Page({ padding, loading }: Args) {
  const [pending, setPending] = useState(loading !== "none");
  useEffect(() => {
    if (loading !== "late") return;
    const id = window.setTimeout(() => setPending(false), LATE_MS);
    return () => window.clearTimeout(id);
  }, [loading]);
  if (pending)
    return (
      <main className="m-4" {...(loading === "shown" ? { "data-shows-loading": "" } : {})}>
        <SkeletonGroup label="Lädt …">
          <Skeleton className="h-20 w-full" />
        </SkeletonGroup>
      </main>
    );
  return (
    <main className="m-4 grid gap-4 md:grid-cols-3">
      {["Heute", "Sammlung", "Freunde"].map((name) => (
        <section key={name} className="border bg-muted" style={{ padding }}>
          <h2 className="text-base">{name}</h2>
          <p>Das Layout dieser Karte folgt der Breite des Fensters.</p>
        </section>
      ))}
    </main>
  );
}

// Fixture for the QG-U5 / FR-QG-27 page snapshot self-test (never part of the catalog): a page-like layout whose
// columns and text depend on the viewport width, with the same padding arg as the ui fixture. The arg `loading` shows
// placeholders in its place (US-QG-02, issue 3411).
const meta = {
  title: "ds-snapshot-fixture/Page",
  component: Page,
  args: { padding: 12, loading: "none" },
  argTypes: {
    padding: { control: "number" },
    loading: { control: "select", options: ["none", "late", "stuck", "shown"] },
  },
} satisfies Meta<Args>;

export default meta;
export const Default: StoryObj<typeof meta> = {};
