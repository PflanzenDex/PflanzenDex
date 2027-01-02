// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createQueryClient } from "../../../../shared/data";
import { PlanLayer } from "./plan-layer";

vi.mock("@/shared/patterns/responsive/layer-sheet/layer-sheet", () => ({
  useLayer: () => ({ open: true, closeLayer: () => {} }),
  LayerSheet: (props: { children: ReactNode }) => <>{props.children}</>,
}));
// The plants never arrive, so the layer stays in its loading shape.
vi.mock("../../../shared/api/treatments-api", async (original) => ({
  ...(await original<typeof import("../../../shared/api/treatments-api")>()),
  loadTreatableSpecimens: () => new Promise(() => {}),
  loadOpenTreatments: () => new Promise(() => {}),
  loadDoneTreatments: () => new Promise(() => {}),
}));

const open = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <PlanLayer api="http://api" token={async () => "tok"} />
      </MemoryRouter>
    </QueryClientProvider>,
  );

afterEach(cleanup);

describe("US-QS-14 PlanLayer: the loading shape of the plan layer", () => {
  it("US-QS-14 shows at once, with the bar and the save disabled", () => {
    open();
    expect(screen.getByRole("status").textContent).toContain("Pflanzen werden geladen");
    const save = screen.getByRole<HTMLButtonElement>("button", { name: "Behandlung sichern" });
    expect(save.disabled).toBe(true);
  });

  it("US-QS-14 draws rows that a sheet trims like the rows of the plants", () => {
    const { container } = open();
    // A row is a label like the `CheckRow` it stands for: the sheet ends before or after a label, never inside it.
    expect(container.querySelectorAll("ul[aria-hidden] > li > label")).toHaveLength(8);
    // The boxes of the fields, of the search and of the location filter count as controls too, so the edge falls where the
    // real one falls.
    expect(container.querySelectorAll("label > .h-11")).toHaveLength(5);
  });

  it("US-QS-14 · US-BEH-01 has the shape of the one form: no bar of segments (Q-61)", () => {
    const { container } = open();
    expect(container.querySelector(".h-13")).toBeNull();
  });
});
