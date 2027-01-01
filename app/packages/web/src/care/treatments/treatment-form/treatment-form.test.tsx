// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LayerGuardContext,
  type UnsavedGuard,
} from "@/shared/patterns/responsive/layer-sheet/use-layer.unsaved";
import { TreatmentForm } from "./treatment-form";

afterEach(cleanup);

const guard = () => ({
  setDirty: vi.fn<UnsavedGuard["setDirty"]>(),
  leave: vi.fn<UnsavedGuard["leave"]>(),
  setStepBack: vi.fn<UnsavedGuard["setStepBack"]>(),
});

describe("US-QS-34 SG-FORM-06 the treatment form says when it holds typed input", () => {
  it("US-QS-34 is clean as it opens for a chosen plant, and dirty once a reason is typed", async () => {
    const told = guard();
    render(
      <LayerGuardContext.Provider value={told}>
        <TreatmentForm
          specimens={[{ id: "e1", name: "Aloe" }]}
          chosen={["e1"]}
          running={false}
          onSend={async () => true}
        />
      </LayerGuardContext.Provider>,
    );
    expect(told.setDirty).toHaveBeenLastCalledWith(false);
    await userEvent.type(screen.getByLabelText("Grund"), "Läuse");
    expect(told.setDirty).toHaveBeenLastCalledWith(true);
  });
});
